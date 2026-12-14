// Minimal proof-of-concept Node addon: drives xLights' wx-free core
// (HeadlessRenderContext) from JavaScript. Not a real bridge API.
#include <node_api.h>

#ifdef _WIN32
// Resolve the napi_* imports ("node.exe") against whatever host exe loaded us
// (node.exe, electron.exe, ...) - same trick as node-gyp's win_delay_load_hook.
#include <windows.h>
#include <delayimp.h>
static FARPROC WINAPI NodeHostHook(unsigned notify, PDelayLoadInfo info) {
    if (notify == dliNotePreLoadLibrary && _stricmp(info->szDll, "node.exe") == 0) {
        return (FARPROC)GetModuleHandleA(nullptr);
    }
    return nullptr;
}
extern "C" const PfnDliHook __pfnDliNotifyHook2 = NodeHostHook;
#endif

#include <atomic>
#include <cmath>
#include <filesystem>
#include <cstring>
#include <memory>
#include <string>
#include <vector>
#include <limits>
#include <optional>

#include <spdlog/sinks/null_sink.h>
#include <spdlog/spdlog.h>
#include <pugixml.hpp>
#include "utils/FileUtils.h"

#include "render/HeadlessRenderContext.h"
#include "render/SequenceData.h"
#include "models/Model.h"
#include "models/ModelManager.h"
#include "models/Node.h"
#include "models/ModelScreenLocation.h"
#include "render/SequenceElements.h"
#include "render/Element.h"
#include "render/EffectLayer.h"
#include "render/Effect.h"
#include "render/SequenceFile.h"
#include "render/CommandExecutor.h"
#include "render/ValueCurve.h"
#include "effects/RenderableEffect.h"
#include "graphics/GLContextManager.h"
#include "effects/EffectMetadataKeys.h"
#include <nlohmann/json.hpp>
#include <fstream>
#include <map>
#include "effects/EffectManager.h"

namespace {

std::unique_ptr<HeadlessRenderContext> g_ctx;
static void JsonToNapi_anchor() {}

struct PreviewInfo {
    std::string name, backgroundImage;
    int brightness = 100, alpha = 100;
    bool scaleImage = false;
};
std::vector<PreviewInfo> g_previews; // [0] is always "Default"

void LoadPreviewInfo(const std::string& dir) {
    g_previews.clear();
    g_previews.push_back({ "Default", "", 100, 100, false });
    pugi::xml_document doc;
    if (!doc.load_file((dir + "/xlights_rgbeffects.xml").c_str())) return;
    auto root = doc.child("xrgb");
    if (!root) root = doc.child("xlights");
    auto fix = [&](const std::string& p) -> std::string {
        if (p.empty()) return std::string();
        std::string f = FileUtils::FixFile(dir, p);
        std::error_code ec; return std::filesystem::exists(f, ec) ? f : std::string();
    };
    for (auto st = root.child("settings").first_child(); st; st = st.next_sibling()) {
        std::string n = st.name();
        const char* v = st.attribute("value").as_string();
        if (n == "backgroundImage") g_previews[0].backgroundImage = fix(v);
        else if (n == "backgroundBrightness") g_previews[0].brightness = atoi(v);
        else if (n == "backgroundAlpha") g_previews[0].alpha = atoi(v);
        else if (n == "scaleImage") g_previews[0].scaleImage = atoi(v) > 0;
    }
    for (auto lg : root.child("layoutGroups").children("layoutGroup")) {
        PreviewInfo p;
        p.name = lg.attribute("name").as_string("");
        if (p.name.empty() || p.name == "Default") continue;
        p.backgroundImage = fix(lg.attribute("backgroundImage").as_string(""));
        p.brightness = lg.attribute("backgroundBrightness").as_int(100);
        p.alpha = lg.attribute("backgroundAlpha").as_int(100);
        p.scaleImage = lg.attribute("scaleImage").as_int(0) > 0;
        g_previews.push_back(std::move(p));
    }
}

void EnsureLoggers() {
    for (const char* n : { "render", "job", "work", "curl", "opengl" }) {
        if (!spdlog::get(n)) {
            spdlog::register_logger(std::make_shared<spdlog::logger>(n, std::make_shared<spdlog::sinks::null_sink_mt>()));
        }
    }
}

std::string ArgString(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value argv[1];
    napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
    if (argc < 1) return "";
    size_t len = 0;
    napi_get_value_string_utf8(env, argv[0], nullptr, 0, &len);
    std::string s(len, '\0');
    napi_get_value_string_utf8(env, argv[0], s.data(), len + 1, &len);
    return s;
}

int ArgInt(napi_env env, napi_callback_info info, int def) {
    size_t argc = 1;
    napi_value argv[1];
    napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
    int32_t v = def;
    if (argc >= 1) napi_get_value_int32(env, argv[0], &v);
    return v;
}

napi_value Bool(napi_env env, bool b) {
    napi_value v;
    napi_get_boolean(env, b, &v);
    return v;
}

// loadShow(dir) -> array of model names, or null on failure
napi_value LoadShow(napi_env env, napi_callback_info info) {
    EnsureLoggers();
    std::string dir = ArgString(env, info);
    {   // effect metadata lives in <resources>/effectmetadata; XL_RESOURCES overrides, else look beside/above the addon
        std::vector<std::filesystem::path> cands;
        if (const char* e = getenv("XL_RESOURCES")) cands.emplace_back(e);
        HMODULE self = nullptr;
        if (GetModuleHandleExA(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT, (LPCSTR)&JsonToNapi_anchor, &self)) {
            char buf[MAX_PATH]; DWORD n = GetModuleFileNameA(self, buf, MAX_PATH);
            if (n > 0 && n < MAX_PATH) {
                std::filesystem::path p = std::filesystem::path(buf).parent_path();
                for (int i = 0; i < 6 && !p.empty(); ++i, p = p.parent_path()) { cands.push_back(p / "resources"); }
            }
        }
        std::error_code ec;
        for (const auto& c : cands)
            if (std::filesystem::is_directory(c / "effectmetadata", ec)) { { std::string r = std::filesystem::weakly_canonical(c, ec).string(); if (r.rfind("\\\\?\\", 0) == 0) r = r.substr(4); FileUtils::SetResourcesDir(r); }; break; }
    }
    // ShaderEffect has no CPU path: it needs the offscreen GL context manager (a hidden-window WGL context on its own worker thread).
    if (!getenv("XL_NO_GL")) { GLContextManager::InitParams glp; GLContextManager::Instance().Initialize(glp); }
    g_ctx = std::make_unique<HeadlessRenderContext>();
    napi_value result;
    if (!g_ctx->LoadShowFolder(dir)) {
        g_ctx.reset();
        napi_get_null(env, &result);
        return result;
    }
    LoadPreviewInfo(dir);
    napi_create_array(env, &result);
    uint32_t i = 0;
    for (auto it = g_ctx->AllModels.begin(); it != g_ctx->AllModels.end(); ++it) {
        napi_value s;
        napi_create_string_utf8(env, it->first.c_str(), it->first.size(), &s);
        napi_set_element(env, result, i++, s);
    }
    return result;
}

napi_value Null(napi_env env) {
    napi_value v;
    napi_get_null(env, &v);
    return v;
}

napi_value Str(napi_env env, const std::string& s) {
    napi_value v;
    napi_create_string_utf8(env, s.c_str(), s.size(), &v);
    return v;
}

void SetNum(napi_env env, napi_value o, const char* name, double d) {
    napi_value v;
    napi_create_double(env, d, &v);
    napi_set_named_property(env, o, name, v);
}

// Fades are stored as seconds in the effect settings (T_TEXTCTRL_Fadein / T_TEXTCTRL_Fadeout);
// the core renders them as a linear ramp over that many frames (PixelBuffer.cpp).
const char* kFadeIn = "T_TEXTCTRL_Fadein";
const char* kFadeOut = "T_TEXTCTRL_Fadeout";

int ReadFadeMs(Effect* ef, const char* key) {
    const std::string v = ef->GetSetting(key);
    if (v.empty()) return 0;
    double sec = atof(v.c_str());
    return sec > 0 ? (int)std::llround(sec * 1000.0) : 0;
}

std::atomic<bool> g_rendering{ false };
bool g_dirty = false;

// openSequence(path) -> { durationMs, frameMs, frames, channels, mediaFile } | null
napi_value OpenSequence(napi_env env, napi_callback_info info) {
    std::string path = ArgString(env, info);
    if (!g_ctx || g_rendering || !g_ctx->OpenSequence(path)) return Null(env);
    g_dirty = false;
    auto& sd = g_ctx->GetSeqData();
    napi_value o;
    napi_create_object(env, &o);
    SequenceFile* sf = g_ctx->GetOpenSequenceFile();
    SetNum(env, o, "durationMs", sf ? sf->GetSequenceDurationMS() : 0);
    SetNum(env, o, "frameMs", sd.FrameTime());
    SetNum(env, o, "frames", sd.NumFrames());
    SetNum(env, o, "channels", sd.NumChannels());
    napi_set_named_property(env, o, "mediaFile", Str(env, sf ? sf->GetMediaFile() : std::string()));
    return o;
}

// render(timeoutMs) -> bool. Blocks the calling thread (fine for a proof).
napi_value Render(napi_env env, napi_callback_info info) {
    int timeout = ArgInt(env, info, 0);
    return Bool(env, g_ctx && g_ctx->RenderAndWait(timeout));
}

// info() -> { channels, frames, frameMs }
napi_value Info(napi_env env, napi_callback_info) {
    napi_value o;
    napi_create_object(env, &o);
    if (!g_ctx) return o;
    auto& sd = g_ctx->GetSeqData();
    napi_value v;
    napi_create_uint32(env, sd.NumChannels(), &v);
    napi_set_named_property(env, o, "channels", v);
    napi_create_uint32(env, sd.NumFrames(), &v);
    napi_set_named_property(env, o, "frames", v);
    napi_create_uint32(env, sd.FrameTime(), &v);
    napi_set_named_property(env, o, "frameMs", v);
    return o;
}

// getFrame(n) -> ArrayBuffer holding that frame's channel bytes
napi_value GetFrame(napi_env env, napi_callback_info info) {
    int n = ArgInt(env, info, 0);
    napi_value result;
    if (!g_ctx) {
        napi_get_null(env, &result);
        return result;
    }
    auto& sd = g_ctx->GetSeqData();
    if (n < 0 || (unsigned)n >= sd.NumFrames()) {
        napi_get_null(env, &result);
        return result;
    }
    unsigned ch = sd.NumChannels();
    void* data = nullptr;
    napi_create_arraybuffer(env, ch, &data, &result);
    auto& frame = sd[n];
    unsigned char* out = static_cast<unsigned char*>(data);
    for (unsigned c = 0; c < ch; ++c) out[c] = frame[c];
    return result;
}

struct RenderJob {
    napi_deferred deferred = nullptr;
    napi_async_work work = nullptr;
    bool ok = false;
};

// renderAsync() -> Promise<boolean>
napi_value RenderAsync(napi_env env, napi_callback_info) {
    napi_value promise;
    RenderJob* job = new RenderJob();
    napi_create_promise(env, &job->deferred, &promise);
    bool expected = false;
    if (!g_ctx || !g_ctx->IsSequenceLoaded() || !g_rendering.compare_exchange_strong(expected, true)) {
        napi_resolve_deferred(env, job->deferred, Bool(env, false));
        delete job;
        return promise;
    }
    napi_value name;
    napi_create_string_utf8(env, "xlights.render", NAPI_AUTO_LENGTH, &name);
    napi_create_async_work(env, nullptr, name,
        [](napi_env, void* data) {
            if (!g_ctx) return;
            // Edits can leave stale pixels where an effect used to be; start from black.
            auto& sd = g_ctx->GetSeqData();
            for (unsigned f = 0; f < sd.NumFrames(); ++f) sd[f].Zero();
            static_cast<RenderJob*>(data)->ok = g_ctx->RenderAndWait(0);
        },
        [](napi_env env, napi_status, void* data) {
            RenderJob* j = static_cast<RenderJob*>(data);
            g_rendering = false;
            napi_resolve_deferred(env, j->deferred, Bool(env, j->ok));
            napi_delete_async_work(env, j->work);
            delete j;
        },
        job, &job->work);
    napi_queue_async_work(env, job->work);
    return promise;
}

template <typename T>
napi_value MakeTyped(napi_env env, napi_typedarray_type type, size_t count, T*& out) {
    napi_value ab, ta;
    void* data = nullptr;
    napi_create_arraybuffer(env, count * sizeof(T), &data, &ab);
    napi_create_typedarray(env, type, count, ab, 0, &ta);
    out = static_cast<T*>(data);
    return ta;
}

// Offsets of R,G,B inside a node, found by probing a copy with a known colour.
void ProbeOffsets(NodeBaseClass* node, uint8_t* off) {
    off[0] = off[1] = off[2] = 255;
    std::unique_ptr<NodeBaseClass> c(node->clone());
    c->SetColor(xlColor(11, 22, 33));
    unsigned char buf[16] = {};
    const unsigned n = std::min<unsigned>(c->GetChanCount(), 16);
    c->GetForChannels(buf);
    for (unsigned i = 0; i < n; ++i) {
        if (buf[i] == 11 && off[0] == 255) off[0] = i;
        else if (buf[i] == 22 && off[1] == 255) off[1] = i;
        else if (buf[i] == 33 && off[2] == 255) off[2] = i;
    }
}

// getPreviewNodes() -> see contract in the Electron bridge notes
napi_value GetPreviews(napi_env env, napi_callback_info) {
    napi_value arr;
    napi_create_array(env, &arr);
    for (uint32_t i = 0; i < g_previews.size(); ++i) napi_set_element(env, arr, i, Str(env, g_previews[i].name));
    return arr;
}

napi_value GetPreviewNodes(napi_env env, napi_callback_info cbinfo) {
    if (!g_ctx) return Null(env);
    std::string previewName = "Default";
    {
        size_t argc = 1;
        napi_value argv[1];
        napi_get_cb_info(env, cbinfo, &argc, argv, nullptr, nullptr);
        if (argc >= 1) {
            size_t len = 0;
            if (napi_get_value_string_utf8(env, argv[0], nullptr, 0, &len) == napi_ok && len > 0) {
                previewName.assign(len, '\0');
                napi_get_value_string_utf8(env, argv[0], previewName.data(), len + 1, &len);
            }
        }
    }
    const PreviewInfo* pinfo = nullptr;
    for (auto& p : g_previews) if (p.name == previewName) pinfo = &p;
    if (!pinfo) return Null(env);
    struct Entry { float x, y; uint32_t ch; uint8_t cpn; uint32_t model; uint8_t off[3]; float z; };
    std::vector<Entry> entries;
    std::vector<std::string> models;
    std::vector<int> pixelSizes; // the model's "Pixel Size" from the layout, one per entry of models
    for (auto it = g_ctx->AllModels.begin(); it != g_ctx->AllModels.end(); ++it) {
        Model* m = it->second;
        if (!m || m->GetDisplayAs() == DisplayAsType::ModelGroup) continue;
        const std::string& lg = m->GetLayoutGroup();
        if (!m->IsActive() || (lg != previewName && lg != "All Previews")) continue;
        ModelScreenLocation& loc = m->GetModelScreenLocation();
        loc.PrepareToDraw(false, false);
        const uint32_t mi = (uint32_t)models.size();
        bool any = false;
        for (uint32_t n = 0; n < m->GetNodeCount(); ++n) {
            NodeBaseClass* node = m->GetNode(n);
            if (!node) continue;
            uint8_t off[3];
            ProbeOffsets(node, off);
            for (auto& c : node->Coords) {
                float x = c.screenX, y = c.screenY, z = c.screenZ;
                loc.TranslatePoint(x, y, z);
                if (!std::isfinite(x) || !std::isfinite(y)) continue;
                entries.push_back({ x, y, node->ActChan, (uint8_t)node->GetChanCount(), mi, { off[0], off[1], off[2] }, std::isfinite(z) ? z : 0.0f });
                any = true;
            }
        }
        if (any) { models.push_back(it->first); pixelSizes.push_back(m->GetPixelSize()); }
    }
    const size_t count = entries.size();
    napi_value o;
    napi_create_object(env, &o);
    SetNum(env, o, "count", (double)count);
    float* pos; uint32_t* ch; uint8_t* cpn; uint8_t* rgb; uint32_t* mi; float* dep;
    napi_set_named_property(env, o, "depths", MakeTyped(env, napi_float32_array, count, dep)); // z per node, for the 3D view
    napi_set_named_property(env, o, "positions", MakeTyped(env, napi_float32_array, count * 2, pos));
    napi_set_named_property(env, o, "channels", MakeTyped(env, napi_uint32_array, count, ch));
    napi_set_named_property(env, o, "channelsPerNode", MakeTyped(env, napi_uint8_array, count, cpn));
    napi_set_named_property(env, o, "rgbOffsets", MakeTyped(env, napi_uint8_array, count * 3, rgb));
    napi_set_named_property(env, o, "modelIndex", MakeTyped(env, napi_uint32_array, count, mi));
    float minX = std::numeric_limits<float>::max(), minY = minX, maxX = -minX, maxY = -minX;
    for (size_t i = 0; i < count; ++i) {
        const Entry& e = entries[i];
        pos[i * 2] = e.x; pos[i * 2 + 1] = e.y;
        ch[i] = e.ch; cpn[i] = e.cpn; mi[i] = e.model; dep[i] = e.z;
        rgb[i * 3] = e.off[0]; rgb[i * 3 + 1] = e.off[1]; rgb[i * 3 + 2] = e.off[2];
        minX = std::min(minX, e.x); maxX = std::max(maxX, e.x);
        minY = std::min(minY, e.y); maxY = std::max(maxY, e.y);
    }
    if (count == 0) minX = minY = maxX = maxY = 0;
    napi_value arr;
    napi_create_array(env, &arr);
    for (uint32_t i = 0; i < models.size(); ++i) napi_set_element(env, arr, i, Str(env, models[i]));
    napi_set_named_property(env, o, "models", arr);
    napi_value ps;
    napi_create_array(env, &ps);
    for (uint32_t i = 0; i < pixelSizes.size(); ++i) { napi_value v; napi_create_double(env, (double)pixelSizes[i], &v); napi_set_element(env, ps, i, v); }
    napi_set_named_property(env, o, "pixelSizes", ps);
    napi_value b;
    napi_create_object(env, &b);
    SetNum(env, b, "minX", minX); SetNum(env, b, "minY", minY);
    SetNum(env, b, "maxX", maxX); SetNum(env, b, "maxY", maxY);
    napi_set_named_property(env, o, "bounds", b);
    napi_set_named_property(env, o, "preview", Str(env, pinfo->name));
    napi_set_named_property(env, o, "backgroundImage", Str(env, pinfo->backgroundImage));
    SetNum(env, o, "backgroundBrightness", pinfo->brightness);
    SetNum(env, o, "backgroundAlpha", pinfo->alpha);
    napi_value sc;
    napi_get_boolean(env, pinfo->scaleImage, &sc);
    napi_set_named_property(env, o, "scaleBackgroundImage", sc);
    SetNum(env, o, "previewWidth", g_ctx->AllModels.GetPreviewWidth());
    SetNum(env, o, "previewHeight", g_ctx->AllModels.GetPreviewHeight());
    return o;
}

// ---------------- per-effect state and timeline preview descriptors ----------------
std::string Hex(const xlColor& c) {
    char b[8];
    snprintf(b, sizeof b, "#%02x%02x%02x", c.red, c.green, c.blue);
    return b;
}

napi_value ColorArray(napi_env env, const std::vector<xlColor>& cs, size_t from = 0, bool dupLast = false) {
    napi_value arr;
    napi_create_array(env, &arr);
    uint32_t k = 0;
    for (size_t i = from; i < cs.size(); ++i) napi_set_element(env, arr, k++, Str(env, Hex(cs[i])));
    if (dupLast && !cs.empty()) napi_set_element(env, arr, k++, Str(env, Hex(cs.back())));
    return arr;
}

void SetStr(napi_env env, napi_value o, const char* name, const std::string& s) {
    napi_set_named_property(env, o, name, Str(env, s));
}

// Mirrors each effect's DrawEffectBackground (src-core/effects/*Effect.cpp) from settings + palette, with
// no render needed. Returns nullptr (omit) when the effect has no background or needs a palette it lacks.
napi_value PreviewFor(napi_env env, Effect* ef) {
    const std::string& n = ef->GetEffectName();
    const SettingsMap& st = ef->GetSettings();
    const auto& pal = ef->GetPalette();
    const size_t ps = pal.size();
    napi_value o;
    auto mk = [&](const char* kind) { napi_create_object(env, &o); SetStr(env, o, "kind", kind); };
    if (n == "Servo") { // line: value 0..1 over time; palette not needed
        if (st.GetBool("E_CHECKBOX_Timing_Track")) return nullptr; // driven by a timing track: only known after render
        std::unique_ptr<ValueCurve> vc;
        const std::string vcs = st.Get("E_VALUECURVE_Servo", "");
        if (!vcs.empty()) {
            vc = std::make_unique<ValueCurve>(vcs);
            if (vc->IsActive()) { vc->SetLimits(0, 1000); vc->SetDivisor(10); } else vc.reset();
        }
        const double a = st.Get("E_SLIDER_Servo", "").empty() ? st.GetDouble("E_TEXTCTRL_Servo", 0.0) : st.GetDouble("E_SLIDER_Servo", 0.0);
        const double b = st.GetDouble("E_TEXTCTRL_EndValue", 0.0);
        mk("line");
        napi_value pts;
        napi_create_array(env, &pts);
        const int steps = vc ? 64 : 1;
        for (int i = 0; i <= steps; ++i) {
            const double t = (double)i / steps;
            double v = vc ? vc->GetOutputValueAtDivided((float)t, ef->GetStartTimeMS(), ef->GetEndTimeMS()) : a + (b - a) * t;
            v = std::min(1.0, std::max(0.0, v / 100.0));
            napi_value p, x, y;
            napi_create_array(env, &p);
            napi_create_double(env, t, &x); napi_create_double(env, v, &y);
            napi_set_element(env, p, 0, x); napi_set_element(env, p, 1, y);
            napi_set_element(env, pts, (uint32_t)i, p);
        }
        napi_set_named_property(env, o, "points", pts);
        SetStr(env, o, "color", "#ffff00");
        return o;
    }
    if (ps == 0) return nullptr;
    if (n == "On") {
        mk("ramp");
        SetStr(env, o, "color", Hex(pal[0]));
        SetNum(env, o, "startPct", st.GetInt("E_TEXTCTRL_Eff_On_Start", 100));
        SetNum(env, o, "endPct", st.GetInt("E_TEXTCTRL_Eff_On_End", 100));
        napi_value sh; napi_get_boolean(env, st.GetInt("E_CHECKBOX_On_Shimmer", 0) > 0, &sh);
        napi_set_named_property(env, o, "shimmer", sh);
        return o;
    }
    if (n == "Twinkle") {
        const SettingsMap& pm = ef->GetPaletteMap();
        float a, b;
        const std::string vcs = pm.Get("C_VALUECURVE_Brightness", "");
        if (vcs.empty()) { a = b = (float)std::min(100, pm.GetInt("C_SLIDER_Brightness", 100)); }
        else {
            ValueCurve vc(vcs);
            a = std::min(100.0f, vc.GetOutputValueAt(0.0f, ef->GetStartTimeMS(), ef->GetEndTimeMS()));
            b = std::min(100.0f, vc.GetOutputValueAt(1.0f, ef->GetStartTimeMS(), ef->GetEndTimeMS()));
        }
        mk("ramp");
        SetStr(env, o, "color", Hex(pal[0]));
        SetNum(env, o, "startPct", a);
        SetNum(env, o, "endPct", b);
        return o;
    }
    if (n == "Color Wash") {
        mk("gradient");
        std::vector<xlColor> cs(pal.begin(), pal.end());
        if (st.GetBool("E_CHECKBOX_ColorWash_CircularPalette")) cs.push_back(cs[0]);
        napi_set_named_property(env, o, "colors", ColorArray(env, cs));
        return o;
    }
    if (n == "Morph") {
        int hs = 0, he = 1, ts = 2, te = 3;
        switch (ps) {
        case 1: hs = he = ts = te = 0; break;
        case 2: hs = he = 0; ts = te = 1; break;
        case 3: hs = he = 0; ts = 1; te = 2; break;
        default: break;
        }
        if (st.GetInt("E_CHECKBOX_MorphUseHeadStartColor", 0) > 0) ts = hs;
        if (st.GetInt("E_CHECKBOX_MorphUseHeadEndColor", 0) > 0) te = he;
        mk("headTail");
        SetNum(env, o, "headPct", st.GetInt("E_SLIDER_MorphDuration", 20));
        napi_set_named_property(env, o, "headColors", ColorArray(env, { pal[hs], pal[he] }));
        std::vector<xlColor> tail;
        if (ps <= 4) tail = { pal[ts], pal[te] }; else tail.assign(pal.begin() + 2, pal.end());
        napi_set_named_property(env, o, "tailColors", ColorArray(env, tail));
        return o;
    }
    if (n == "Fan") { // head and tail both blend through the whole palette
        std::vector<xlColor> cs(pal.begin(), pal.end());
        mk("headTail");
        SetNum(env, o, "headPct", st.GetInt("E_SLIDER_Fan_Duration", 80));
        napi_set_named_property(env, o, "headColors", ColorArray(env, cs));
        napi_set_named_property(env, o, "tailColors", ColorArray(env, cs));
        return o;
    }
    if (n == "Galaxy") { // solid head in the first colour, tail blends through the palette (last colour held)
        std::vector<xlColor> cs(pal.begin(), pal.end());
        mk("headTail");
        SetNum(env, o, "headPct", st.GetInt("E_SLIDER_Galaxy_Duration", 20));
        napi_set_named_property(env, o, "headColors", ColorArray(env, { pal[0] }));
        napi_set_named_property(env, o, "tailColors", ColorArray(env, cs, 0, true));
        return o;
    }
    if (n == "Shockwave" || n == "Ripple") { // palette gradient repeated per cycle, or once per timing mark
        const bool shock = n == "Shockwave";
        std::vector<std::pair<double, double>> spans;
        const std::string track = st.Get(shock ? "E_CHOICE_Shockwave_TimingTrack" : "E_CHOICE_Ripple_TimingTrack", "");
        const int len = ef->GetEndTimeMS() - ef->GetStartTimeMS();
        if (!track.empty() && len > 0 && g_ctx) {
            Element* te = g_ctx->GetSequenceElements().GetElement(track);
            EffectLayer* tl = (te && te->GetType() == ElementType::ELEMENT_TYPE_TIMING) ? te->GetEffectLayer(0) : nullptr;
            if (tl) {
                for (int j = 0; j < tl->GetEffectCount(); ++j) {
                    Effect* m = tl->GetEffect(j);
                    if (m->GetStartTimeMS() < ef->GetStartTimeMS()) continue;
                    if (m->GetStartTimeMS() > ef->GetEndTimeMS()) break;
                    spans.push_back({ (double)(m->GetStartTimeMS() - ef->GetStartTimeMS()) / len,
                                      (double)(std::min(m->GetEndTimeMS(), ef->GetEndTimeMS()) - ef->GetStartTimeMS()) / len });
                }
            }
        }
        if (spans.empty()) {
            if (!shock) return nullptr; // Ripple draws nothing without marks
            const int cycles = std::max(1, st.GetInt("E_SLIDER_Shockwave_Cycles", 1));
            for (int i = 0; i < cycles; ++i) spans.push_back({ (double)i / cycles, (double)(i + 1) / cycles });
        }
        mk("bands");
        std::vector<xlColor> cs(pal.begin(), pal.end());
        napi_set_named_property(env, o, "colors", ColorArray(env, cs));
        napi_value arr;
        napi_create_array(env, &arr);
        for (uint32_t i = 0; i < spans.size(); ++i) {
            napi_value p, x, y;
            napi_create_array(env, &p);
            napi_create_double(env, spans[i].first, &x); napi_create_double(env, spans[i].second, &y);
            napi_set_element(env, p, 0, x); napi_set_element(env, p, 1, y);
            napi_set_element(env, arr, i, p);
        }
        napi_set_named_property(env, o, "spans", arr);
        return o;
    }
    return nullptr;
}

// Adds locked, renderDisabled, inTransition/outTransition (omitted when Fade) and preview to an effect object.
void AddEffectState(napi_env env, napi_value fo, Effect* ef) {
    napi_value b;
    napi_get_boolean(env, ef->IsLocked(), &b);
    napi_set_named_property(env, fo, "locked", b);
    napi_get_boolean(env, ef->IsEffectRenderDisabled(), &b);
    napi_set_named_property(env, fo, "renderDisabled", b);
    for (const char* dir : { "In", "Out" }) {
        const std::string t = ef->GetSetting(std::string("T_CHOICE_") + dir + "_Transition_Type");
        if (!t.empty() && t != "Fade") SetStr(env, fo, dir[0] == 'I' ? "inTransition" : "outTransition", t);
    }
    if (napi_value p = PreviewFor(env, ef)) napi_set_named_property(env, fo, "preview", p);
}

// getSequenceElements() -> [{ name, type, layers: [[{name,startMs,endMs}]] }]
napi_value GetSequenceElements(napi_env env, napi_callback_info) {
    napi_value result;
    napi_create_array(env, &result);
    if (!g_ctx || !g_ctx->IsSequenceLoaded()) return result;
    SequenceElements& se = g_ctx->GetSequenceElements();
    uint32_t row = 0;
    for (size_t i = 0; i < se.GetElementCount(); ++i) {
        Element* e = se.GetElement(i);
        if (!e || !e->GetVisible()) continue;
        const char* type = "model";
        switch (e->GetType()) {
        case ElementType::ELEMENT_TYPE_TIMING: type = "timing"; break;
        case ElementType::ELEMENT_TYPE_SUBMODEL: type = "submodel"; break;
        case ElementType::ELEMENT_TYPE_STRAND: type = "strand"; break;
        default: break;
        }
        napi_value eo, layers;
        napi_create_object(env, &eo);
        SetNum(env, eo, "index", row);
        {
            // Single-colour strings and channel blocks mask effect colours (EffectsGrid::DrawEffectBackground).
            Model* m = g_ctx->AllModels[e->GetModelName()];
            if (m && e->GetType() != ElementType::ELEMENT_TYPE_TIMING) {
                xlColor mask = xlColor::NilColor();
                if (m->GetDisplayAs() == DisplayAsType::ChannelBlock) {
                    auto* se = dynamic_cast<StrandElement*>(e);
                    mask = se ? m->GetNodeMaskColor(se->GetStrand()) : xlWHITE;
                } else if (m->GetStringType().rfind("Single Color", 0) == 0 || m->GetStringType() == "Node Single Color") {
                    mask = m->GetNodeMaskColor(0);
                }
                if (!mask.IsNilColor() && mask != xlWHITE) SetStr(env, eo, "singleColor", Hex(mask));
            }
        }
        napi_set_named_property(env, eo, "name", Str(env, e->GetName()));
        napi_set_named_property(env, eo, "type", Str(env, type));
        napi_create_array(env, &layers);
        for (size_t l = 0; l < e->GetEffectLayerCount(); ++l) {
            EffectLayer* layer = e->GetEffectLayer((int)l);
            napi_value la;
            napi_create_array(env, &la);
            if (layer) {
                for (int k = 0; k < layer->GetEffectCount(); ++k) {
                    Effect* ef = layer->GetEffect(k);
                    if (!ef) continue;
                    napi_value fo;
                    napi_create_object(env, &fo);
                    SetNum(env, fo, "id", (double)ef->GetUid());
                    napi_set_named_property(env, fo, "name", Str(env, ef->GetEffectName()));
                    SetNum(env, fo, "startMs", ef->GetStartTimeMS());
                    SetNum(env, fo, "endMs", ef->GetEndTimeMS());
                    SetNum(env, fo, "fadeInMs", ReadFadeMs(ef, kFadeIn));
                    SetNum(env, fo, "fadeOutMs", ReadFadeMs(ef, kFadeOut));
                    AddEffectState(env, fo, ef);
                    napi_set_element(env, la, k, fo);
                }
            }
            napi_set_element(env, layers, (uint32_t)l, la);
        }
        napi_set_named_property(env, eo, "layers", layers);
        napi_set_element(env, result, row++, eo);
    }
    return result;
}

// ---------------- editing ----------------

struct Args {
    napi_env env; napi_value v[6]; size_t argc = 6;
    Args(napi_env e, napi_callback_info info) : env(e) { napi_get_cb_info(e, info, &argc, v, nullptr, nullptr); }
    std::string str(size_t i) const {
        if (i >= argc) return "";
        size_t len = 0;
        if (napi_get_value_string_utf8(env, v[i], nullptr, 0, &len) != napi_ok) return "";
        std::string s(len, '\0');
        napi_get_value_string_utf8(env, v[i], s.data(), len + 1, &len);
        return s;
    }
    double num(size_t i, double def = -1) const {
        double d = def;
        if (i < argc && napi_get_value_double(env, v[i], &d) != napi_ok) d = def;
        return d;
    }
};

bool CanEdit() { return g_ctx && g_ctx->IsSequenceLoaded() && !g_rendering; }

int Snap(double ms) {
    int f = g_ctx->GetSeqData().FrameTime();
    if (f <= 0) f = 50;
    return (int)(std::llround(ms / f) * f);
}

EffectLayer* FindLayer(const std::string& element, int layer) {
    Element* e = g_ctx->GetSequenceElements().GetElement(element);
    if (!e || layer < 0 || (size_t)layer >= e->GetEffectLayerCount()) return nullptr;
    return e->GetEffectLayer(layer);
}

Effect* FindEffect(double id, EffectLayer** layerOut = nullptr) {
    SequenceElements& se = g_ctx->GetSequenceElements();
    const SeqObjectId uid = (SeqObjectId)id;
    for (size_t i = 0; i < se.GetElementCount(); ++i) {
        Element* e = se.GetElement(i);
        if (!e) continue;
        for (size_t l = 0; l < e->GetEffectLayerCount(); ++l) {
            EffectLayer* layer = e->GetEffectLayer((int)l);
            if (!layer) continue;
            if (Effect* ef = layer->GetEffectFromUid(uid)) {
                if (layerOut) *layerOut = layer;
                return ef;
            }
        }
    }
    return nullptr;
}

bool Overlaps(EffectLayer* layer, int s, int e, const Effect* ignore) {
    for (int i = 0; i < layer->GetEffectCount(); ++i) {
        Effect* o = layer->GetEffect(i);
        if (!o || o == ignore) continue;
        if (s < o->GetEndTimeMS() && e > o->GetStartTimeMS()) return true;
    }
    return false;
}

std::string FadeStr(int ms) {
    char b[32];
    snprintf(b, sizeof b, "%.3f", ms / 1000.0);
    std::string s = b;
    while (!s.empty() && s.back() == '0') s.pop_back();
    if (!s.empty() && s.back() == '.') s.pop_back();
    return s;
}

// Clamp (in,out) to >= 0, frame multiples, in + out <= effect length. Writes only if different.
bool ApplyFades(Effect* ef, int in, int out) {
    int f = g_ctx->GetSeqData().FrameTime();
    if (f <= 0) f = 50;
    const int len = ef->GetEndTimeMS() - ef->GetStartTimeMS();
    in = std::max(0, (int)(std::llround((double)in / f) * f));
    out = std::max(0, (int)(std::llround((double)out / f) * f));
    in = std::min(in, len);
    out = std::min(out, len - in);
    if (in == ReadFadeMs(ef, kFadeIn) && out == ReadFadeMs(ef, kFadeOut)) return true;
    SettingsChange sc;
    sc.keys[kFadeIn] = in > 0 ? std::optional<std::string>(FadeStr(in)) : std::nullopt;
    sc.keys[kFadeOut] = out > 0 ? std::optional<std::string>(FadeStr(out)) : std::nullopt;
    return g_ctx->GetSequenceElements().GetCommandExecutor().ModifyEffect(ef, std::nullopt, sc, SettingsChange{}, false);
}

napi_value EffectObj(napi_env env, Effect* ef) {
    napi_value fo;
    napi_create_object(env, &fo);
    SetNum(env, fo, "id", (double)ef->GetUid());
    napi_set_named_property(env, fo, "name", Str(env, ef->GetEffectName()));
    SetNum(env, fo, "startMs", ef->GetStartTimeMS());
    SetNum(env, fo, "endMs", ef->GetEndTimeMS());
    SetNum(env, fo, "fadeInMs", ReadFadeMs(ef, kFadeIn));
    SetNum(env, fo, "fadeOutMs", ReadFadeMs(ef, kFadeOut));
    AddEffectState(env, fo, ef);
    return fo;
}

// What the desktop colour panel gives a newly created effect: ColorPanel::SetDefaultPalette colours with
// slots 1 and 2 ticked (white, red), serialised like ColorPanel::GetColorString.
const char* kDefaultPalette =
    "C_BUTTON_Palette1=#FFFFFF,C_CHECKBOX_Palette1=1,C_BUTTON_Palette2=#FF0000,C_CHECKBOX_Palette2=1,"
    "C_BUTTON_Palette3=#00FF00,C_BUTTON_Palette4=#0000FF,C_BUTTON_Palette5=#FFFF00,"
    "C_BUTTON_Palette6=#000000,C_BUTTON_Palette7=#00FFFF,C_BUTTON_Palette8=#FF00FF";

napi_value GetEffectNames(napi_env env, napi_callback_info) {
    napi_value arr;
    napi_create_array(env, &arr);
    if (!g_ctx) return arr;
    auto& em = g_ctx->GetEffectManager();
    uint32_t k = 0;
    for (size_t i = 0; i < em.size(); ++i) {
        const std::string& n = em.GetEffectName((int)i);
        if (!n.empty()) napi_set_element(env, arr, k++, Str(env, n));
    }
    return arr;
}

// addEffect(elementName, layerIndex, effectName, startMs, endMs)
napi_value AddEffect(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!CanEdit() || a.argc < 5) return Null(env);
    EffectLayer* layer = FindLayer(a.str(0), (int)a.num(1));
    const std::string name = a.str(2);
    if (!layer || !g_ctx->GetEffectManager().GetEffect(name)) return Null(env);
    int s = Snap(a.num(3)), e = Snap(a.num(4));
    if (s < 0 || e <= s || Overlaps(layer, s, e, nullptr)) return Null(env);
    Effect* ef = g_ctx->GetSequenceElements().GetCommandExecutor().AddEffect(layer, name, "", kDefaultPalette, s, e, 0, false, false);
    if (!ef) return Null(env);
    g_dirty = true;
    return EffectObj(env, ef);
}

// moveEffect(id, elementName, layerIndex, startMs, endMs)
napi_value MoveEffect(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!CanEdit() || a.argc < 5) return Bool(env, false);
    EffectLayer* srcLayer = nullptr;
    Effect* ef = FindEffect(a.num(0), &srcLayer);
    EffectLayer* dst = FindLayer(a.str(1), (int)a.num(2));
    if (!ef || !dst) return Bool(env, false);
    int s = Snap(a.num(3)), e = Snap(a.num(4));
    if (s < 0 || e <= s || Overlaps(dst, s, e, ef) || ef->IsLocked()) return Bool(env, false);
    auto& exec = g_ctx->GetSequenceElements().GetCommandExecutor();
    if (dst == srcLayer) {
        if (!exec.MoveEffect(ef, s, e, false)) return Bool(env, false);
        ApplyFades(ef, ReadFadeMs(ef, kFadeIn), ReadFadeMs(ef, kFadeOut)); // keep fades within the new length
    } else {
        // Different row: re-create on the target layer keeping settings, palette and id.
        const std::string name = ef->GetEffectName(), set = ef->GetSettingsAsString(), pal = ef->GetPaletteAsString();
        const SeqObjectId uid = ef->GetUid();
        if (!exec.DeleteEffect(ef, false)) return Bool(env, false);
        Effect* n = exec.AddEffect(dst, name, set, pal, s, e, 0, false, false);
        if (!n) return Bool(env, false);
        n->SetUid(uid);
        ApplyFades(n, ReadFadeMs(n, kFadeIn), ReadFadeMs(n, kFadeOut));
    }
    g_dirty = true;
    return Bool(env, true);
}

napi_value DeleteEffect(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!CanEdit() || a.argc < 1) return Bool(env, false);
    Effect* ef = FindEffect(a.num(0));
    if (!ef || ef->IsLocked()) return Bool(env, false);
    if (!g_ctx->GetSequenceElements().GetCommandExecutor().DeleteEffect(ef, false)) return Bool(env, false);
    g_dirty = true;
    return Bool(env, true);
}

// copyEffect(id, elementName, layerIndex, startMs) -> {id,name,startMs,endMs} | null
napi_value CopyEffect(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!CanEdit() || a.argc < 4) return Null(env);
    Effect* src = FindEffect(a.num(0));
    EffectLayer* dst = FindLayer(a.str(1), (int)a.num(2));
    if (!src || !dst) return Null(env);
    const int len = src->GetEndTimeMS() - src->GetStartTimeMS();
    const int s = Snap(a.num(3)), e = s + len;
    if (s < 0 || len <= 0 || Overlaps(dst, s, e, nullptr)) return Null(env);
    Effect* ef = g_ctx->GetSequenceElements().GetCommandExecutor().AddEffect(
        dst, src->GetEffectName(), src->GetSettingsAsString(), src->GetPaletteAsString(), s, e, 0, false, false);
    if (!ef) return Null(env);
    g_dirty = true;
    return EffectObj(env, ef);
}

// getEffectSettings(id) -> { settings, palette } | null  (raw core strings; display/diagnostics)
napi_value GetEffectSettings(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!g_ctx || !g_ctx->IsSequenceLoaded() || a.argc < 1) return Null(env);
    Effect* ef = FindEffect(a.num(0));
    if (!ef) return Null(env);
    napi_value o;
    napi_create_object(env, &o);
    napi_set_named_property(env, o, "settings", Str(env, ef->GetSettingsAsString()));
    napi_set_named_property(env, o, "palette", Str(env, ef->GetPaletteAsString()));
    return o;
}

// setEffectFades(id, fadeInMs, fadeOutMs) -> { fadeInMs, fadeOutMs } | null
napi_value SetEffectFades(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!CanEdit() || a.argc < 3) return Null(env);
    Effect* ef = FindEffect(a.num(0));
    if (!ef || ef->IsLocked()) return Null(env);
    if (!ApplyFades(ef, (int)a.num(1, 0), (int)a.num(2, 0))) return Null(env);
    g_dirty = true;
    napi_value o;
    napi_create_object(env, &o);
    SetNum(env, o, "fadeInMs", ReadFadeMs(ef, kFadeIn));
    SetNum(env, o, "fadeOutMs", ReadFadeMs(ef, kFadeOut));
    return o;
}


// ---------------- effect controls and setting edits ----------------
using json = nlohmann::json;

napi_value JsonToNapi(napi_env env, const json& j) {
    napi_value v;
    switch (j.type()) {
    case json::value_t::object:
        napi_create_object(env, &v);
        for (auto it = j.begin(); it != j.end(); ++it) napi_set_named_property(env, v, it.key().c_str(), JsonToNapi(env, it.value()));
        return v;
    case json::value_t::array: {
        napi_create_array(env, &v);
        uint32_t i = 0;
        for (const auto& e : j) napi_set_element(env, v, i++, JsonToNapi(env, e));
        return v;
    }
    case json::value_t::string: return Str(env, j.get<std::string>());
    case json::value_t::boolean: napi_get_boolean(env, j.get<bool>(), &v); return v;
    case json::value_t::number_integer:
    case json::value_t::number_unsigned:
    case json::value_t::number_float: napi_create_double(env, j.get<double>(), &v); return v;
    default: napi_get_null(env, &v); return v;
    }
}

double JNum(const json& v, double def) {
    if (v.is_number()) return v.get<double>();
    if (v.is_boolean()) return v.get<bool>() ? 1 : 0;
    if (v.is_string()) { char* e = nullptr; const std::string s = v.get<std::string>(); double d = strtod(s.c_str(), &e); if (e != s.c_str()) return d; }
    return def;
}

std::vector<std::string> TimingTrackNames(bool lyricOnly) {
    std::vector<std::string> out;
    if (!g_ctx || !g_ctx->IsSequenceLoaded()) return out;
    SequenceElements& se = g_ctx->GetSequenceElements();
    for (size_t i = 0; i < se.GetElementCount(); ++i) {
        Element* e = se.GetElement(i);
        if (!e || e->GetType() != ElementType::ELEMENT_TYPE_TIMING) continue;
        const int layers = (int)e->GetEffectLayerCount();
        if (lyricOnly ? layers != 3 : layers > 1) continue;
        out.push_back(e->GetName());
    }
    return out;
}

// One metadata property -> zero or more controls. Control shape:
//   { key, label, kind: 'slider'|'check'|'choice'|'text', min?, max?, divisor?, decimal?, default, choices?, freeText?,
//     dynamic?, valueCurveKey?, description?, group? }
// Value rules (same as the core's describeEffect): a slider with `decimal` is stored as a decimal string of the shown value
// (min/max are shown values); a slider with `divisor` is stored as the raw integer (shown value = raw / divisor);
// a check is "0"/"1"; a choice is one of `choices` (any text when freeText); text is free text.
void AddControl(std::vector<json>& out, const std::string& filePrefix, const json& prop, RenderableEffect* eff, const std::string& group) {
    const std::string control = prop.value("controlType", std::string("slider"));
    const std::string id = prop.value("id", std::string());
    const int divisor = EffectMetadataKeys::Divisor(prop);
    const std::string ctPrefix = EffectMetadataKeys::ControlTypePrefix(prop);
    std::string label = prop.value("label", std::string());
    if (label.empty()) label = prop.value("checkboxLabel", id);
    auto finish = [&](json s) {
        if (!group.empty()) s["group"] = group;
        if (prop.contains("description") && prop["description"].is_string()) s["description"] = prop["description"];
        out.push_back(std::move(s));
    };
    if (control == "point2d") {
        for (const char* axis : { "X", "Y" }) {
            const std::string a(axis);
            json s = { { "key", filePrefix + "SLIDER_" + id + a }, { "label", label + " " + a }, { "kind", "slider" } };
            const double mn = JNum(prop.value("min" + a, prop.value("min", json(0))), 0), mx = JNum(prop.value("max" + a, prop.value("max", json(100))), 100);
            const double df = JNum(prop.value("default" + a, prop.value("default", json(0))), 0);
            s["min"] = std::round(mn * divisor); s["max"] = std::round(mx * divisor); s["default"] = std::round(df * divisor);
            if (divisor > 1) s["divisor"] = divisor;
            if (prop.value("valueCurve", false)) s["valueCurveKey"] = EffectMetadataKeys::ValueCurveKey(filePrefix, id + a);
            finish(s);
        }
        return;
    }
    json s = { { "key", EffectMetadataKeys::SettingKey(filePrefix, prop) }, { "label", label } };
    const json def = prop.contains("default") ? prop["default"] : json();
    if (control == "slider") {
        s["kind"] = "slider";
        const double mn = JNum(prop.value("min", json(0)), 0), mx = JNum(prop.value("max", json(100)), 100);
        if (divisor > 1 && ctPrefix != "SLIDER") { s["min"] = mn / divisor; s["max"] = mx / divisor; s["default"] = JNum(def, 0); s["decimal"] = true; }
        else if (divisor > 1) { s["min"] = mn; s["max"] = mx; s["default"] = std::round(JNum(def, 0) * divisor); s["divisor"] = divisor; }
        else { s["min"] = mn; s["max"] = mx; s["default"] = JNum(def, 0); }
        if (prop.value("valueCurve", false)) s["valueCurveKey"] = EffectMetadataKeys::ValueCurveKey(filePrefix, id);
    } else if (control == "checkbox" || control == "togglebutton") {
        s["kind"] = "check"; s["default"] = JNum(def, 0) != 0 ? 1 : 0;
        if (def.is_string()) { const std::string d = def.get<std::string>(); s["default"] = (d == "1" || d == "true" || d == "True") ? 1 : 0; }
    } else if (control == "spin") {
        s["kind"] = "slider"; s["min"] = JNum(prop.value("min", json(0)), 0); s["max"] = JNum(prop.value("max", json(100)), 100); s["default"] = JNum(def, 0);
    } else if (control == "choice" || control == "combobox") {
        s["kind"] = "choice"; if (!def.is_null()) s["default"] = def;
        if (control == "combobox") s["freeText"] = true;
        json opts = prop.contains("options") && prop["options"].is_array() ? prop["options"] : json::array();
        const std::string src = prop.value("dynamicOptions", prop.value("optionsSource", std::string()));
        if (!src.empty()) {
            std::optional<std::vector<std::string>> live;
            if (src == "effect" && eff) live = eff->GetSettingOptions(id);
            else if (src == "timingTracks") live = TimingTrackNames(false);
            else if (src == "lyricTimingTracks") live = TimingTrackNames(true);
            if (live && (!live->empty() || opts.empty())) opts = *live;
            else if (!live) s["dynamic"] = src; // needs a model (faces, states, buffer styles...): choices unknown here
        }
        s["choices"] = opts;
    } else { // text, filepicker, fontpicker, colourpicker, anything else: free text
        s["kind"] = "text";
        if (!def.is_null() && !(def.is_string() && def.get<std::string>().empty())) s["default"] = def;
        if (prop.contains("options") && prop["options"].is_array()) s["choices"] = prop["options"];
    }
    finish(s);
}

// A compound ('custom') row lists the settings it saves in serializedSettings, already in key/label/control form.
void AddCompound(std::vector<json>& out, const json& entry, const std::string& group) {
    const std::string control = entry.value("control", std::string("text"));
    const std::string type = entry.value("type", std::string());
    json s = { { "key", entry.value("key", std::string()) }, { "label", entry.value("label", std::string()) } };
    const json def = entry.contains("default") ? entry["default"] : json();
    if (control == "slider" || control == "spin") {
        s["kind"] = "slider"; s["min"] = JNum(entry.value("min", json(0)), 0); s["max"] = JNum(entry.value("max", json(100)), 100); s["default"] = JNum(def, 0);
    } else if (control == "checkbox" || control == "togglebutton") {
        s["kind"] = "check"; s["default"] = JNum(def, 0) != 0 ? 1 : 0;
    } else if (control == "choice" || control == "combobox") {
        s["kind"] = "choice"; if (!def.is_null()) s["default"] = def;
        s["choices"] = entry.contains("options") && entry["options"].is_array() ? entry["options"] : json::array();
    } else {
        s["kind"] = "text"; if (!def.is_null()) s["default"] = def;
        if (type == "float") { s["numeric"] = true; if (entry.contains("min")) s["min"] = JNum(entry["min"], 0); }
    }
    if (entry.contains("description") && entry["description"].is_string()) s["description"] = entry["description"];
    if (!group.empty()) s["group"] = group;
    out.push_back(std::move(s));
}

std::vector<json> ControlsFromMetadata(const json& md, RenderableEffect* eff) {
    std::vector<json> out;
    if (!md.is_object() || !md.contains("properties") || !md["properties"].is_array()) return out;
    const std::string fp = EffectMetadataKeys::FilePrefix(md);
    for (const auto& p : md["properties"]) {
        if (p.value("platform", std::string()) == "ipad") continue;
        const std::string control = p.value("controlType", std::string("slider"));
        if (control == "custom") {
            if (p.contains("serializedSettings") && p["serializedSettings"].is_array())
                for (const auto& e : p["serializedSettings"]) AddCompound(out, e, "");
            continue;
        }
        AddControl(out, fp, p, eff, "");
    }
    return out;
}

const json& SharedPanel(const std::string& name) { // 'Blending' | 'Buffer' | 'Color'
    static std::map<std::string, json> cache;
    static const json empty;
    auto it = cache.find(name);
    if (it != cache.end()) return it->second;
    if (!g_ctx) return empty;
    std::ifstream f(g_ctx->GetEffectManager().GetMetadataDir() + "/shared/" + name + ".json");
    json md = f.is_open() ? json::parse(f, nullptr, false) : json();
    if (md.is_discarded()) md = json();
    return cache.emplace(name, std::move(md)).first->second;
}

// Controls for an effect type, or for the shared panels 'Blending' (layer: T_ keys), 'Buffer' (B_), 'Color' (C_ palette-map keys).
std::vector<json> ControlsFor(const std::string& name) {
    if (!g_ctx) return {};
    for (const char* p : { "Blending", "Buffer", "Color" })
        if (name == p) return ControlsFromMetadata(SharedPanel(p), nullptr);
    RenderableEffect* eff = g_ctx->GetEffectManager().GetEffect(name);
    if (!eff || !eff->HasMetadata()) return {};
    return ControlsFromMetadata(eff->GetMetadata(), eff);
}

napi_value GetEffectControls(napi_env env, napi_callback_info info) {
    Args a(env, info);
    napi_value arr;
    napi_create_array(env, &arr);
    uint32_t k = 0;
    for (const auto& c : ControlsFor(a.str(0))) napi_set_element(env, arr, k++, JsonToNapi(env, c));
    return arr;
}

// getEffectValues(id) -> { settings: {key: value}, palette: {key: value} }  (raw strings as stored)
napi_value GetEffectValues(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!g_ctx || !g_ctx->IsSequenceLoaded()) return Null(env);
    Effect* ef = FindEffect(a.num(0));
    if (!ef) return Null(env);
    json o = { { "settings", json::object() }, { "palette", json::object() } };
    for (auto it = ef->GetSettings().begin(); it != ef->GetSettings().end(); ++it) o["settings"][it->first] = ef->GetSetting(it->first);
    for (auto it = ef->GetPaletteMap().begin(); it != ef->GetPaletteMap().end(); ++it) o["palette"][it->first] = ef->GetPaletteMap().Get(it->first, "");
    return JsonToNapi(env, o);
}

// Validate and apply one setting. Unknown keys and out-of-range values are refused.
bool CheckValue(const json& c, const std::string& v) {
    if (v.find('\n') != std::string::npos || v.find('\r') != std::string::npos) return false;
    const std::string kind = c.value("kind", std::string());
    if (kind == "check") return v == "0" || v == "1";
    if (kind == "slider") {
        if (v.empty()) return false;
        char* e = nullptr;
        const double d = strtod(v.c_str(), &e);
        if (*e != '\0' || !std::isfinite(d)) return false;
        if (!c.value("decimal", false) && d != std::floor(d)) return false;
        return d >= c.value("min", -1e300) && d <= c.value("max", 1e300);
    }
    if (kind == "choice") {
        if (c.value("freeText", false) || c.contains("dynamic")) return true;
        if (c.contains("choices") && c["choices"].is_array() && !c["choices"].empty()) {
            for (const auto& o : c["choices"]) if (o.is_string() && o.get<std::string>() == v) return true;
            return false;
        }
        return true;
    }
    if (c.value("numeric", false)) { char* e = nullptr; const double d = strtod(v.c_str(), &e); return !v.empty() && *e == '\0' && d >= c.value("min", 0.0); }
    return true;
}

napi_value SetEffectSetting(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!CanEdit() || a.argc < 3) return Bool(env, false);
    Effect* ef = FindEffect(a.num(0));
    if (!ef || ef->IsLocked()) return Bool(env, false);
    const std::string key = a.str(1), val = a.str(2);
    json found;
    for (const std::string& n : { ef->GetEffectName(), std::string("Blending"), std::string("Buffer"), std::string("Color") })
        for (const auto& c : ControlsFor(n)) if (c.value("key", std::string()) == key) { found = c; break; }
    if (found.is_null() || !CheckValue(found, val)) return Bool(env, false);
    SettingsChange sc;
    sc.keys[key] = val;
    auto& exec = g_ctx->GetSequenceElements().GetCommandExecutor();
    const bool palette = key.rfind("C_", 0) == 0;
    if (!exec.ModifyEffect(ef, std::nullopt, palette ? SettingsChange{} : sc, palette ? sc : SettingsChange{}, false)) return Bool(env, false);
    g_dirty = true;
    return Bool(env, true);
}

// setEffectPalette(id, slot 1-8, { color?: '#RRGGBB', enabled?: boolean })
napi_value SetEffectPalette(napi_env env, napi_callback_info info) {
    Args a(env, info);
    if (!CanEdit() || a.argc < 3) return Bool(env, false);
    Effect* ef = FindEffect(a.num(0));
    const int slot = (int)a.num(1);
    if (!ef || ef->IsLocked() || slot < 1 || slot > 8) return Bool(env, false);
    std::string color; int enabled = -1;
    napi_value o = a.v[2], v;
    bool has = false;
    if (napi_has_named_property(env, o, "color", &has) == napi_ok && has) {
        napi_get_named_property(env, o, "color", &v);
        size_t len = 0;
        if (napi_get_value_string_utf8(env, v, nullptr, 0, &len) != napi_ok) return Bool(env, false);
        color.assign(len, '\0'); napi_get_value_string_utf8(env, v, color.data(), len + 1, &len);
        if (color.size() != 7 || color[0] != '#') return Bool(env, false);
        for (size_t i = 1; i < 7; ++i) if (!isxdigit((unsigned char)color[i])) return Bool(env, false);
        for (auto& ch : color) ch = (char)toupper((unsigned char)ch);
    }
    if (napi_has_named_property(env, o, "enabled", &has) == napi_ok && has) {
        napi_get_named_property(env, o, "enabled", &v);
        bool b = false;
        if (napi_get_value_bool(env, v, &b) != napi_ok) return Bool(env, false);
        enabled = b ? 1 : 0;
    }
    if (color.empty() && enabled < 0) return Bool(env, false);
    static const char* defaults[8] = { "#FFFFFF", "#FF0000", "#00FF00", "#0000FF", "#FFFF00", "#000000", "#00FFFF", "#FF00FF" };
    const std::string btn = "C_BUTTON_Palette" + std::to_string(slot), chk = "C_CHECKBOX_Palette" + std::to_string(slot);
    SettingsChange sc;
    if (!color.empty()) sc.keys[btn] = color;
    else if (enabled == 1 && !ef->GetPaletteMap().Contains(btn)) sc.keys[btn] = std::string(defaults[slot - 1]);
    if (enabled == 1) sc.keys[chk] = std::string("1");
    else if (enabled == 0) sc.keys[chk] = std::nullopt;
    if (!g_ctx->GetSequenceElements().GetCommandExecutor().ModifyEffect(ef, std::nullopt, SettingsChange{}, sc, false)) return Bool(env, false);
    g_dirty = true;
    return Bool(env, true);
}

napi_value IsDirty(napi_env env, napi_callback_info) { return Bool(env, g_dirty); }

napi_value SaveSequence(napi_env env, napi_callback_info) {
    if (!CanEdit()) return Bool(env, false);
    SequenceFile* sf = g_ctx->GetOpenSequenceFile();
    if (!sf) return Bool(env, false);
    namespace fs = std::filesystem;
    std::error_code ec;
    fs::path p(sf->GetFullPath());
    fs::path bak = p; bak += ".modernui.bak";
    if (!fs::exists(bak, ec)) {
        fs::copy_file(p, bak, ec);
        if (ec) return Bool(env, false);
    }
    if (!sf->Save(g_ctx->GetSequenceElements())) return Bool(env, false);
    g_dirty = false;
    return Bool(env, true);
}

napi_value Close(napi_env env, napi_callback_info) {
    if (g_rendering) return Bool(env, false);
    g_ctx.reset();
    GLContextManager::Instance().Shutdown(); // join the GL worker thread now; at process exit it would run inside the DLL unload
    return Bool(env, true);
}

napi_value Init(napi_env env, napi_value exports) {
    napi_property_descriptor props[] = {
        { "loadShow", nullptr, LoadShow, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "openSequence", nullptr, OpenSequence, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "renderAsync", nullptr, RenderAsync, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getEffectNames", nullptr, GetEffectNames, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "addEffect", nullptr, AddEffect, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "moveEffect", nullptr, MoveEffect, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "deleteEffect", nullptr, DeleteEffect, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "copyEffect", nullptr, CopyEffect, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getEffectSettings", nullptr, GetEffectSettings, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "setEffectFades", nullptr, SetEffectFades, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getEffectControls", nullptr, GetEffectControls, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getEffectValues", nullptr, GetEffectValues, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "setEffectSetting", nullptr, SetEffectSetting, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "setEffectPalette", nullptr, SetEffectPalette, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "isDirty", nullptr, IsDirty, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "saveSequence", nullptr, SaveSequence, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getPreviews", nullptr, GetPreviews, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getPreviewNodes", nullptr, GetPreviewNodes, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getSequenceElements", nullptr, GetSequenceElements, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "render", nullptr, Render, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "info", nullptr, Info, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "getFrame", nullptr, GetFrame, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "close", nullptr, Close, nullptr, nullptr, nullptr, napi_default, nullptr },
    };
    napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
    return exports;
}

} // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
