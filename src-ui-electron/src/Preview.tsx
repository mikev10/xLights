import { useEffect, useRef } from 'react'
import type { PreviewNodes } from './shared/types'
import type { Player } from './playback'

const VS = `#version 300 es
in vec2 aPos; in vec4 aCol;
uniform vec4 uView; // scaleX, scaleY, offX, offY (clip space)
uniform float uSize;
out vec4 vCol;
void main(){ gl_Position = vec4(aPos*uView.xy+uView.zw,0.,1.); gl_PointSize = uSize; vCol = aCol; }`
const FS = `#version 300 es
precision mediump float;
in vec4 vCol; out vec4 o;
void main(){
  vec2 d = gl_PointCoord*2.-1.; float r = dot(d,d); if(r>1.) discard;
  float a = smoothstep(1.,0.1,r);
  vec3 c = vCol.rgb + vec3(0.07,0.075,0.095); // faint ambient so unlit nodes show the layout
  o = vec4(c*a, a);
}`

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
  return s
}

export function Preview({ player, nodes }: { player: Player; nodes: PreviewNodes }) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = canvas.current!, host = wrap.current!
    const gl = cv.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true })
    if (!gl) { host.textContent = 'WebGL2 unavailable'; return }
    const prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link')
    gl.useProgram(prog)
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao)
    const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb)
    gl.bufferData(gl.ARRAY_BUFFER, nodes.positions, gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb)
    const colors = new Uint8Array(nodes.count * 4)
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.DYNAMIC_DRAW)
    const aCol = gl.getAttribLocation(prog, 'aCol'); gl.enableVertexAttribArray(aCol); gl.vertexAttribPointer(aCol, 4, gl.UNSIGNED_BYTE, true, 0, 0)
    const uView = gl.getUniformLocation(prog, 'uView'), uSize = gl.getUniformLocation(prog, 'uSize')
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    gl.clearColor(0.039, 0.039, 0.039, 1)

    const { minX, minY, maxX, maxY } = nodes.bounds
    const bw = Math.max(1e-6, maxX - minX), bh = Math.max(1e-6, maxY - minY)
    const PAD = 28
    let w = 1, h = 1, dirty = true, lastFrame = -2, lastLoaded = -1

    const layout = () => {
      const dpr = window.devicePixelRatio || 1
      const cw = host.clientWidth, ch = host.clientHeight
      w = Math.max(1, Math.round(cw * dpr)); h = Math.max(1, Math.round(ch * dpr))
      cv.width = w; cv.height = h
      gl.viewport(0, 0, w, h)
      const aw = Math.max(1, w - 2 * PAD * dpr), ah = Math.max(1, h - 2 * PAD * dpr)
      const s = Math.min(aw / bw, ah / bh) // pixels per world unit
      const sx = (2 * s) / w, sy = (2 * s) / h
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
      gl.uniform4f(uView, sx, sy, -cx * sx, -cy * sy)
      const spacing = Math.sqrt((bw * bh) / Math.max(1, nodes.count)) * s
      gl.uniform1f(uSize, Math.min(7 * dpr, Math.max(2 * dpr, spacing * 0.85)))
      dirty = true
    }
    const ro = new ResizeObserver(layout); ro.observe(host); layout()

    const { count, channels: chan, channelsPerNode: cpn, rgbOffsets } = nodes
    const fill = (f: Uint8Array) => {
      const n = f.length
      for (let i = 0, o = 0; i < count; i++, o += 4) {
        const b = chan[i]
        if (cpn[i] >= 3) {
          const k = i * 3
          const r = rgbOffsets ? rgbOffsets[k] : 0, g = rgbOffsets ? rgbOffsets[k + 1] : 1, bl = rgbOffsets ? rgbOffsets[k + 2] : 2
          // offset 255 = node lacks that colour
          colors[o] = r !== 255 && b + r < n ? f[b + r] : 0; colors[o + 1] = g !== 255 && b + g < n ? f[b + g] : 0; colors[o + 2] = bl !== 255 && b + bl < n ? f[b + bl] : 0
        } else {
          const v = b < n ? f[b] : 0
          colors[o] = v; colors[o + 1] = v; colors[o + 2] = v
        }
        colors[o + 3] = 255
      }
    }

    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const fr = player.frame
      if (!dirty && fr === lastFrame && player.loadedChunks === lastLoaded) return
      const f = player.frameView(fr)
      if (f) fill(f); else colors.fill(0)
      lastFrame = fr; lastLoaded = player.loadedChunks; dirty = false
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.bindBuffer(gl.ARRAY_BUFFER, cb)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, colors)
      gl.drawArrays(gl.POINTS, 0, count)
    }
    raf = requestAnimationFrame(draw)
    const unsub = player.subscribe(() => { /* time read each rAF */ })
    ;(window as any).__xlPreview = { readPixels: () => { // test hook: count non-background pixels
      const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
      let lit = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 60 || px[i + 1] > 60 || px[i + 2] > 60) lit++
      return { w, h, lit, frame: lastFrame }
    }, forceDraw: () => { dirty = true } }
    return () => { cancelAnimationFrame(raf); ro.disconnect(); unsub(); gl.deleteBuffer(pb); gl.deleteBuffer(cb); gl.deleteVertexArray(vao); gl.deleteProgram(prog) }
  }, [player, nodes])

  return (
    <div className="preview" ref={wrap}>
      <canvas ref={canvas} />
      {nodes.placeholder && <div className="badge">Placeholder layout - model geometry not available from addon</div>}
    </div>
  )
}
