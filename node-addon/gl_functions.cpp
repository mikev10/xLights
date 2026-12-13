// OpenGL entry points ShaderEffect.cpp / OpenGLShaders.cpp declare extern. The wx UI normally defines and loads them
// (src-ui-wx/graphics/opengl/xlOGL3GraphicsContext.cpp); here they are defined and loaded through wglGetProcAddress the first time
// a pooled shader context is current (GLContextManager::EnsureGLFunctions). Keep the list in sync with GLFunctionPointers.cpp.
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <GL/gl.h>
#include <GL/glext.h>
#include "graphics/GLContextManager.h"

PFNGLACTIVETEXTUREPROC glActiveTexture;
PFNGLGENBUFFERSPROC glGenBuffers;
PFNGLBINDBUFFERPROC glBindBuffer;
PFNGLBUFFERDATAPROC glBufferData;
PFNGLGETPROGRAMIVPROC glGetProgramiv;
PFNGLGETACTIVEUNIFORMPROC glGetActiveUniform;
PFNGLGETATTRIBLOCATIONPROC glGetAttribLocation;
PFNGLENABLEVERTEXATTRIBARRAYPROC glEnableVertexAttribArray;
PFNGLDISABLEVERTEXATTRIBARRAYPROC glDisableVertexAttribArray;
PFNGLVERTEXATTRIBPOINTERPROC glVertexAttribPointer;
PFNGLDELETEBUFFERSPROC glDeleteBuffers;
PFNGLDELETEPROGRAMPROC glDeleteProgram;
PFNGLUSEPROGRAMPROC glUseProgram;
PFNGLISPROGRAMPROC glIsProgram;
PFNGLGETUNIFORMLOCATIONPROC glGetUniformLocation;
PFNGLUNIFORMMATRIX2FVPROC glUniformMatrix4fv;
PFNGLGENFRAMEBUFFERSPROC glGenFramebuffers;
PFNGLBINDFRAMEBUFFERPROC glBindFramebuffer;
PFNGLDELETEFRAMEBUFFERSPROC glDeleteFramebuffers;
PFNGLGENRENDERBUFFERSPROC glGenRenderbuffers;
PFNGLBINDRENDERBUFFERPROC glBindRenderbuffer;
PFNGLRENDERBUFFERSTORAGEPROC glRenderbufferStorage;
PFNGLFRAMEBUFFERRENDERBUFFERPROC glFramebufferRenderbuffer;
PFNGLDELETERENDERBUFFERSPROC glDeleteRenderbuffers;
PFNGLBINDVERTEXARRAYPROC glBindVertexArray;
PFNGLGENVERTEXARRAYSPROC glGenVertexArrays;
PFNGLDELETEVERTEXARRAYSPROC glDeleteVertexArrays;
PFNGLUNIFORM1IPROC glUniform1i;
PFNGLUNIFORM1FPROC glUniform1f;
PFNGLUNIFORM2FPROC glUniform2f;
PFNGLUNIFORM4FPROC glUniform4f;
PFNGLCREATESHADERPROC glCreateShader;
PFNGLSHADERSOURCEPROC glShaderSource;
PFNGLCOMPILESHADERPROC glCompileShader;
PFNGLGETSHADERIVPROC glGetShaderiv;
PFNGLGETSHADERINFOLOGPROC glGetShaderInfoLog;
PFNGLCREATEPROGRAMPROC glCreateProgram;
PFNGLATTACHSHADERPROC glAttachShader;
PFNGLLINKPROGRAMPROC glLinkProgram;
PFNGLDETACHSHADERPROC glDetachShader;
PFNGLDELETESHADERPROC glDeleteShader;
PFNGLGETPROGRAMINFOLOGPROC glGetProgramInfoLog;

static bool LoadGLFunctions() {
    bool ok = true;
    glActiveTexture = (PFNGLACTIVETEXTUREPROC)wglGetProcAddress("glActiveTexture"); ok &= glActiveTexture != nullptr;
    glGenBuffers = (PFNGLGENBUFFERSPROC)wglGetProcAddress("glGenBuffers"); ok &= glGenBuffers != nullptr;
    glBindBuffer = (PFNGLBINDBUFFERPROC)wglGetProcAddress("glBindBuffer"); ok &= glBindBuffer != nullptr;
    glBufferData = (PFNGLBUFFERDATAPROC)wglGetProcAddress("glBufferData"); ok &= glBufferData != nullptr;
    glGetProgramiv = (PFNGLGETPROGRAMIVPROC)wglGetProcAddress("glGetProgramiv"); ok &= glGetProgramiv != nullptr;
    glGetActiveUniform = (PFNGLGETACTIVEUNIFORMPROC)wglGetProcAddress("glGetActiveUniform"); ok &= glGetActiveUniform != nullptr;
    glGetAttribLocation = (PFNGLGETATTRIBLOCATIONPROC)wglGetProcAddress("glGetAttribLocation"); ok &= glGetAttribLocation != nullptr;
    glEnableVertexAttribArray = (PFNGLENABLEVERTEXATTRIBARRAYPROC)wglGetProcAddress("glEnableVertexAttribArray"); ok &= glEnableVertexAttribArray != nullptr;
    glDisableVertexAttribArray = (PFNGLDISABLEVERTEXATTRIBARRAYPROC)wglGetProcAddress("glDisableVertexAttribArray"); ok &= glDisableVertexAttribArray != nullptr;
    glVertexAttribPointer = (PFNGLVERTEXATTRIBPOINTERPROC)wglGetProcAddress("glVertexAttribPointer"); ok &= glVertexAttribPointer != nullptr;
    glDeleteBuffers = (PFNGLDELETEBUFFERSPROC)wglGetProcAddress("glDeleteBuffers"); ok &= glDeleteBuffers != nullptr;
    glDeleteProgram = (PFNGLDELETEPROGRAMPROC)wglGetProcAddress("glDeleteProgram"); ok &= glDeleteProgram != nullptr;
    glUseProgram = (PFNGLUSEPROGRAMPROC)wglGetProcAddress("glUseProgram"); ok &= glUseProgram != nullptr;
    glIsProgram = (PFNGLISPROGRAMPROC)wglGetProcAddress("glIsProgram"); ok &= glIsProgram != nullptr;
    glGetUniformLocation = (PFNGLGETUNIFORMLOCATIONPROC)wglGetProcAddress("glGetUniformLocation"); ok &= glGetUniformLocation != nullptr;
    glUniformMatrix4fv = (PFNGLUNIFORMMATRIX2FVPROC)wglGetProcAddress("glUniformMatrix4fv"); ok &= glUniformMatrix4fv != nullptr;
    glGenFramebuffers = (PFNGLGENFRAMEBUFFERSPROC)wglGetProcAddress("glGenFramebuffers"); ok &= glGenFramebuffers != nullptr;
    glBindFramebuffer = (PFNGLBINDFRAMEBUFFERPROC)wglGetProcAddress("glBindFramebuffer"); ok &= glBindFramebuffer != nullptr;
    glDeleteFramebuffers = (PFNGLDELETEFRAMEBUFFERSPROC)wglGetProcAddress("glDeleteFramebuffers"); ok &= glDeleteFramebuffers != nullptr;
    glGenRenderbuffers = (PFNGLGENRENDERBUFFERSPROC)wglGetProcAddress("glGenRenderbuffers"); ok &= glGenRenderbuffers != nullptr;
    glBindRenderbuffer = (PFNGLBINDRENDERBUFFERPROC)wglGetProcAddress("glBindRenderbuffer"); ok &= glBindRenderbuffer != nullptr;
    glRenderbufferStorage = (PFNGLRENDERBUFFERSTORAGEPROC)wglGetProcAddress("glRenderbufferStorage"); ok &= glRenderbufferStorage != nullptr;
    glFramebufferRenderbuffer = (PFNGLFRAMEBUFFERRENDERBUFFERPROC)wglGetProcAddress("glFramebufferRenderbuffer"); ok &= glFramebufferRenderbuffer != nullptr;
    glDeleteRenderbuffers = (PFNGLDELETERENDERBUFFERSPROC)wglGetProcAddress("glDeleteRenderbuffers"); ok &= glDeleteRenderbuffers != nullptr;
    glBindVertexArray = (PFNGLBINDVERTEXARRAYPROC)wglGetProcAddress("glBindVertexArray"); ok &= glBindVertexArray != nullptr;
    glGenVertexArrays = (PFNGLGENVERTEXARRAYSPROC)wglGetProcAddress("glGenVertexArrays"); ok &= glGenVertexArrays != nullptr;
    glDeleteVertexArrays = (PFNGLDELETEVERTEXARRAYSPROC)wglGetProcAddress("glDeleteVertexArrays"); ok &= glDeleteVertexArrays != nullptr;
    glUniform1i = (PFNGLUNIFORM1IPROC)wglGetProcAddress("glUniform1i"); ok &= glUniform1i != nullptr;
    glUniform1f = (PFNGLUNIFORM1FPROC)wglGetProcAddress("glUniform1f"); ok &= glUniform1f != nullptr;
    glUniform2f = (PFNGLUNIFORM2FPROC)wglGetProcAddress("glUniform2f"); ok &= glUniform2f != nullptr;
    glUniform4f = (PFNGLUNIFORM4FPROC)wglGetProcAddress("glUniform4f"); ok &= glUniform4f != nullptr;
    glCreateShader = (PFNGLCREATESHADERPROC)wglGetProcAddress("glCreateShader"); ok &= glCreateShader != nullptr;
    glShaderSource = (PFNGLSHADERSOURCEPROC)wglGetProcAddress("glShaderSource"); ok &= glShaderSource != nullptr;
    glCompileShader = (PFNGLCOMPILESHADERPROC)wglGetProcAddress("glCompileShader"); ok &= glCompileShader != nullptr;
    glGetShaderiv = (PFNGLGETSHADERIVPROC)wglGetProcAddress("glGetShaderiv"); ok &= glGetShaderiv != nullptr;
    glGetShaderInfoLog = (PFNGLGETSHADERINFOLOGPROC)wglGetProcAddress("glGetShaderInfoLog"); ok &= glGetShaderInfoLog != nullptr;
    glCreateProgram = (PFNGLCREATEPROGRAMPROC)wglGetProcAddress("glCreateProgram"); ok &= glCreateProgram != nullptr;
    glAttachShader = (PFNGLATTACHSHADERPROC)wglGetProcAddress("glAttachShader"); ok &= glAttachShader != nullptr;
    glLinkProgram = (PFNGLLINKPROGRAMPROC)wglGetProcAddress("glLinkProgram"); ok &= glLinkProgram != nullptr;
    glDetachShader = (PFNGLDETACHSHADERPROC)wglGetProcAddress("glDetachShader"); ok &= glDetachShader != nullptr;
    glDeleteShader = (PFNGLDELETESHADERPROC)wglGetProcAddress("glDeleteShader"); ok &= glDeleteShader != nullptr;
    glGetProgramInfoLog = (PFNGLGETPROGRAMINFOLOGPROC)wglGetProcAddress("glGetProgramInfoLog"); ok &= glGetProgramInfoLog != nullptr;
    return ok;
}

static const bool s_registered = []() { GLContextManager::SetGLFunctionLoader(&LoadGLFunctions); return true; }();
