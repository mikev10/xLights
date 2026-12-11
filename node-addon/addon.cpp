// Minimal proof-of-concept Node addon: drives xLights' wx-free core
// (HeadlessRenderContext) from JavaScript. Not a real bridge API.
#include <node_api.h>

#include <cstring>
#include <memory>
#include <string>

#include <spdlog/sinks/null_sink.h>
#include <spdlog/spdlog.h>

#include "render/HeadlessRenderContext.h"
#include "render/SequenceData.h"
#include "models/Model.h"
#include "models/ModelManager.h"

namespace {

std::unique_ptr<HeadlessRenderContext> g_ctx;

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
    napi_create_array(env, &result);
    uint32_t i = 0;
    for (auto it = g_ctx->AllModels.begin(); it != g_ctx->AllModels.end(); ++it) {
        napi_value s;
        napi_create_string_utf8(env, it->first.c_str(), it->first.size(), &s);
        napi_set_element(env, result, i++, s);
    }
    return result;
}

napi_value OpenSequence(napi_env env, napi_callback_info info) {
    std::string path = ArgString(env, info);
    return Bool(env, g_ctx && g_ctx->OpenSequence(path));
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

napi_value Close(napi_env env, napi_callback_info) {
    g_ctx.reset();
    return Bool(env, true);
}

napi_value Init(napi_env env, napi_value exports) {
    napi_property_descriptor props[] = {
        { "loadShow", nullptr, LoadShow, nullptr, nullptr, nullptr, napi_default, nullptr },
        { "openSequence", nullptr, OpenSequence, nullptr, nullptr, nullptr, napi_default, nullptr },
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
