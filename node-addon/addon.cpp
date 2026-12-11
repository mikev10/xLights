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

namespace {

std::unique_ptr<HeadlessRenderContext> g_ctx;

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

std::atomic<bool> g_rendering{ false };

// openSequence(path) -> { durationMs, frameMs, frames, channels, mediaFile } | null
napi_value OpenSequence(napi_env env, napi_callback_info info) {
    std::string path = ArgString(env, info);
    if (!g_ctx || g_rendering || !g_ctx->OpenSequence(path)) return Null(env);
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
            static_cast<RenderJob*>(data)->ok = g_ctx && g_ctx->RenderAndWait(0);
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
    struct Entry { float x, y; uint32_t ch; uint8_t cpn; uint32_t model; uint8_t off[3]; };
    std::vector<Entry> entries;
    std::vector<std::string> models;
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
                entries.push_back({ x, y, node->ActChan, (uint8_t)node->GetChanCount(), mi, { off[0], off[1], off[2] } });
                any = true;
            }
        }
        if (any) models.push_back(it->first);
    }
    const size_t count = entries.size();
    napi_value o;
    napi_create_object(env, &o);
    SetNum(env, o, "count", (double)count);
    float* pos; uint32_t* ch; uint8_t* cpn; uint8_t* rgb; uint32_t* mi;
    napi_set_named_property(env, o, "positions", MakeTyped(env, napi_float32_array, count * 2, pos));
    napi_set_named_property(env, o, "channels", MakeTyped(env, napi_uint32_array, count, ch));
    napi_set_named_property(env, o, "channelsPerNode", MakeTyped(env, napi_uint8_array, count, cpn));
    napi_set_named_property(env, o, "rgbOffsets", MakeTyped(env, napi_uint8_array, count * 3, rgb));
    napi_set_named_property(env, o, "modelIndex", MakeTyped(env, napi_uint32_array, count, mi));
    float minX = std::numeric_limits<float>::max(), minY = minX, maxX = -minX, maxY = -minX;
    for (size_t i = 0; i < count; ++i) {
        const Entry& e = entries[i];
        pos[i * 2] = e.x; pos[i * 2 + 1] = e.y;
        ch[i] = e.ch; cpn[i] = e.cpn; mi[i] = e.model;
        rgb[i * 3] = e.off[0]; rgb[i * 3 + 1] = e.off[1]; rgb[i * 3 + 2] = e.off[2];
        minX = std::min(minX, e.x); maxX = std::max(maxX, e.x);
        minY = std::min(minY, e.y); maxY = std::max(maxY, e.y);
    }
    if (count == 0) minX = minY = maxX = maxY = 0;
    napi_value arr;
    napi_create_array(env, &arr);
    for (uint32_t i = 0; i < models.size(); ++i) napi_set_element(env, arr, i, Str(env, models[i]));
    napi_set_named_property(env, o, "models", arr);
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
                    napi_set_named_property(env, fo, "name", Str(env, ef->GetEffectName()));
                    SetNum(env, fo, "startMs", ef->GetStartTimeMS());
                    SetNum(env, fo, "endMs", ef->GetEndTimeMS());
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

napi_value Close(napi_env env, napi_callback_info) {
    if (g_rendering) return Bool(env, false);
    g_ctx.reset();
    return Bool(env, true);
}

napi_value Init(napi_env env, napi_value exports) {
    napi_property_descriptor props[] = {
        { "loadShow", nullptr, LoadShow, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "openSequence", nullptr, OpenSequence, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "renderAsync", nullptr, RenderAsync, nullptr, nullptr, nullptr, napi_default, nullptr },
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
