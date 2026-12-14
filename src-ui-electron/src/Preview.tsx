import { useEffect, useRef } from 'react'
import { usePreview3d } from './layout/preview3d'
import type { PreviewNodes } from './shared/types'
import type { Player } from './playback'
import { useHousePicture } from './layout/housePicture'
import { UiIcon } from './effects/icon'

const HALO = 2.2 // drawn sprite = light x HALO; the extra is the glow
const VS = `#version 300 es
in vec3 aPos; in vec4 aCol; in float aSize;
uniform mat4 uMVP;  // layout units -> clip space for the fitted view (flat, or the 3D camera)
uniform vec3 uZP;   // the user's zoom, then pan in clip units
uniform vec2 uDot;  // device pixels per layout unit at distance 1, smallest light in device pixels
out vec4 vCol; out float vCore;
// The light itself is as wide as classic xLights draws it: the model's Pixel Size in layout units, never under one
// screen pixel. The soft glow is drawn outside that, so it does not change the size of the light.
void main(){
  vec4 p = uMVP*vec4(aPos,1.);
  p.xy = p.xy*uZP.x + uZP.yz*p.w;
  gl_Position = p;
  float core = max(uDot.y, aSize*uDot.x*uZP.x/max(p.w,1e-4)); // in 3D, lights further away are smaller
  gl_PointSize = core*HALO; vCol = aCol; vCore = core;
}`.replace('HALO', HALO.toFixed(1))
const FS = `#version 300 es
precision mediump float;
in vec4 vCol; in float vCore; out vec4 o;
void main(){
  float r = length(gl_PointCoord*2.-1.)*HALO; // 1.0 = edge of the light itself
  if(r>HALO) discard;
  float edge = 1.5/max(vCore,1.);                       // about one screen pixel of smoothing
  float body = 1.-smoothstep(1.-edge, 1.+edge, r);
  float g = clamp((HALO-r)/(HALO-1.),0.,1.); float glow = g*g*0.38*(1.-body);
  vec3 c = max(vCol.rgb*(body+glow), vec3(0.16)*body); // unlit lights are one even neutral grey so the layout stays readable
  float a = body+glow;
  o = vec4(c, a);
}`.replaceAll('HALO', HALO.toFixed(1))

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
  return s
}

export function Preview({ player, nodes }: { player: Player; nodes: PreviewNodes }) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const bg = useRef<HTMLImageElement>(null)
  const [showPic] = useHousePicture()
  const zoomLabel = useRef<HTMLSpanElement>(null)
  const viewApi = useRef({ zoomIn: () => {}, zoomOut: () => {}, fit: () => {} })
  const picUrl = showPic && nodes.backgroundUrl ? nodes.backgroundUrl : ''
  const [three, setThree] = usePreview3d() // 3D unless switched off; shared with the View menu and the other window
  const flip = () => setThree(!three)

  useEffect(() => {
    const cv = canvas.current!, host = wrap.current!
    const gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
    if (!gl) { host.textContent = 'WebGL2 unavailable'; return }
    const prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link')
    gl.useProgram(prog)
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao)
    const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb)
    const pos3 = new Float32Array(nodes.count * 3); let minZ = 0, maxZ = 0
    for (let i = 0; i < nodes.count; i++) { const z = nodes.depths?.[i] ?? 0; pos3[i * 3] = nodes.positions[i * 2]; pos3[i * 3 + 1] = nodes.positions[i * 2 + 1]; pos3[i * 3 + 2] = z; if (i === 0) minZ = maxZ = z; else { if (z < minZ) minZ = z; if (z > maxZ) maxZ = z } }
    gl.bufferData(gl.ARRAY_BUFFER, pos3, gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0)
    const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb)
    const colors = new Uint8Array(nodes.count * 4)
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.DYNAMIC_DRAW)
    const aCol = gl.getAttribLocation(prog, 'aCol'); gl.enableVertexAttribArray(aCol); gl.vertexAttribPointer(aCol, 4, gl.UNSIGNED_BYTE, true, 0, 0)
    const sizes = new Float32Array(nodes.count)
    for (let i = 0; i < nodes.count; i++) sizes[i] = nodes.pixelSizes?.[nodes.modelIndex[i]] || 2 // classic default Pixel Size is 2
    const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, sizes, gl.STATIC_DRAW)
    const aSize = gl.getAttribLocation(prog, 'aSize'); gl.enableVertexAttribArray(aSize); gl.vertexAttribPointer(aSize, 1, gl.FLOAT, false, 0, 0)
    const uMVP = gl.getUniformLocation(prog, 'uMVP'), uZP = gl.getUniformLocation(prog, 'uZP'), uDot = gl.getUniformLocation(prog, 'uDot')
    let pxPerUnit = 1
    // MAX, not add: where lights overlap (dense props, the mega tree) they keep their own colour and brightness instead of piling up,
    // so an idle layout is one even grey and lit colours do not wash out to white
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE)
    gl.clearColor(0, 0, 0, 0) // transparent: the house picture (if any) shows through; the panel background is the same dark grey

    const img = bg.current
    const pw = nodes.previewWidth ?? 0, ph = nodes.previewHeight ?? 0
    // with a picture the view fits the picture and the nodes together; the picture spans 0..previewWidth x 0..previewHeight (y up) like the nodes
    const pic = () => !three && !!picUrl && !!img && !!img.naturalWidth && pw > 0 && ph > 0 // the house picture is flat, so it only shows in 2D
    const ext = () => {
      const b = nodes.bounds
      return pic() ? { minX: Math.min(b.minX, 0), minY: Math.min(b.minY, 0), maxX: Math.max(b.maxX, pw), maxY: Math.max(b.maxY, ph) } : b
    }
    const PAD = 28
    let w = 1, h = 1, dirty = true, lastFrame = -2, lastLoaded = -1
    // the view: fit scale and centre from layout(), then the user's zoom and pan (pan in device pixels, y down)
    let s0 = 1, cx = 0, cy = 0, zoom = 1, panX = 0, panY = 0
    // 3D camera: it circles the middle of the layout. yaw = around, pitch = how far above.
    const YAW0 = 0, PITCH0 = 0.14, TAN = Math.tan((38 * Math.PI) / 360)
    let yaw = YAW0, pitch = PITCH0, dist = 1, focal = 1
    const mvp = new Float32Array(16)
    const camera = () => {
      const cz = (minZ + maxZ) / 2, cp = Math.cos(pitch), sp = Math.sin(pitch), cyw = Math.cos(yaw), syw = Math.sin(yaw)
      const f = [-syw * cp, -sp, -cyw * cp], r = [cyw, 0, -syw], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
      const e = [cx - f[0] * dist, cy - f[1] * dist, cz - f[2] * dist]
      const near = Math.max(1, dist / 50), far = dist * 20, a = 1 / TAN, px = a / (w / h), A = (far + near) / (near - far), B = (2 * far * near) / (near - far)
      const dot = (v: number[]) => -(v[0] * e[0] + v[1] * e[1] + v[2] * e[2])
      const tr = dot(r), tu = dot(u), tf = -dot(f) // view-space translation; view z = -f
      // clip = P * V * p, written out column by column
      for (let c = 0; c < 3; c++) { mvp[c * 4] = px * r[c]; mvp[c * 4 + 1] = a * u[c]; mvp[c * 4 + 2] = -A * f[c]; mvp[c * 4 + 3] = f[c] }
      mvp[12] = px * tr; mvp[13] = a * tu; mvp[14] = A * tf + B; mvp[15] = -tf
    }
    const apply = () => {
      const dpr = window.devicePixelRatio || 1, s = s0 * zoom
      if (three) camera()
      else { mvp.fill(0); mvp[0] = (2 * s0) / w; mvp[5] = (2 * s0) / h; mvp[12] = -cx * mvp[0]; mvp[13] = -cy * mvp[5]; mvp[15] = 1 }
      gl.uniformMatrix4fv(uMVP, false, mvp); gl.uniform3f(uZP, zoom, (2 * panX) / w, (-2 * panY) / h)
      if (img) {
        if (pic()) {
          const iw = nodes.scaleBackgroundImage === false ? img.naturalWidth : pw, ih = nodes.scaleBackgroundImage === false ? img.naturalHeight : ph
          img.style.display = 'block'
          img.style.left = ((0 - cx) * s + w / 2 + panX) / dpr + 'px'; img.style.top = (h / 2 - (ih - cy) * s + panY) / dpr + 'px'
          img.style.width = (iw * s) / dpr + 'px'; img.style.height = (ih * s) / dpr + 'px'
          img.style.opacity = String((nodes.backgroundAlpha ?? 100) / 100); img.style.filter = `brightness(${(nodes.backgroundBrightness ?? 100) / 100})`
        } else img.style.display = 'none'
      }
      pxPerUnit = s; gl.uniform2f(uDot, three ? focal : s0, 1.6 * dpr) // under about 1.6 px a light lands on a different number of screen pixels depending on where it falls, and looks uneven
      if (zoomLabel.current) zoomLabel.current.textContent = Math.round(zoom * 100) + '%'
      host.classList.toggle('moved', zoom !== 1 || panX !== 0 || panY !== 0 || yaw !== YAW0 || pitch !== PITCH0)
      dirty = true
    }
    /** Zoom by `f` keeping the point at (mx, my) device pixels from the canvas corner where it is. */
    const zoomAt = (f: number, mx = w / 2, my = h / 2) => {
      const z = Math.max(0.25, Math.min(40, zoom * f)), k = z / zoom, dx = mx - w / 2, dy = my - h / 2
      panX = dx - (dx - panX) * k; panY = dy - (dy - panY) * k; zoom = z; apply()
    }
    const fit = () => { zoom = 1; panX = 0; panY = 0; yaw = YAW0; pitch = PITCH0; apply() }

    const layout = () => {
      const dpr = window.devicePixelRatio || 1
      const cw = host.clientWidth, ch = host.clientHeight
      w = Math.max(1, Math.round(cw * dpr)); h = Math.max(1, Math.round(ch * dpr))
      cv.width = w; cv.height = h
      gl.viewport(0, 0, w, h)
      const { minX, minY, maxX, maxY } = ext()
      const bw = Math.max(1e-6, maxX - minX), bh = Math.max(1e-6, maxY - minY)
      const aw = Math.max(1, w - 2 * PAD * dpr), ah = Math.max(1, h - 2 * PAD * dpr)
      s0 = Math.min(aw / bw, ah / bh) // device pixels per layout unit when the whole layout fits
      cx = (minX + maxX) / 2; cy = (minY + maxY) / 2
      focal = h / 2 / TAN // device pixels per layout unit at distance 1
      dist = Math.max(bh / 2 / TAN * (h / ah), bw / 2 / (TAN * (w / h)) * (w / aw)) + (maxZ - minZ) / 2 // far enough back that the whole layout fits
      apply()
    }
    const ro = new ResizeObserver(layout); ro.observe(host); layout()
    const onImg = () => layout(); img?.addEventListener('load', onImg)

    // moving and zooming, as in classic xLights: wheel zooms at the pointer, drag moves, double-click fits. No React state: only the view numbers change.
    const dprNow = () => window.devicePixelRatio || 1
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = cv.getBoundingClientRect(), d = dprNow()
      zoomAt(Math.exp(-e.deltaY * 0.0015), (e.clientX - r.left) * d, (e.clientY - r.top) * d)
    }
    const onDown = (e: PointerEvent) => {
      if (e.button > 2) return
      if ((e.target as HTMLElement).closest('.pvtools')) return
      e.preventDefault()
      const x0 = e.clientX, y0 = e.clientY, p0x = panX, p0y = panY, yaw0 = yaw, pitch0 = pitch, d = dprNow()
      const turn = three && e.button === 0 && !e.shiftKey // 3D: left drag turns the view; middle, right or Shift+drag moves it (as in classic)
      host.classList.add('panning')
      const move = (ev: PointerEvent) => {
        if (turn) { yaw = yaw0 - (ev.clientX - x0) * 0.006; pitch = Math.max(-1.45, Math.min(1.45, pitch0 + (ev.clientY - y0) * 0.006)) }
        else { panX = p0x + (ev.clientX - x0) * d; panY = p0y + (ev.clientY - y0) * d }
        apply()
      }
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); host.classList.remove('panning') }
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
    }
    const onDbl = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.pvtools')) fit() }
    const onMenu = (e: Event) => e.preventDefault()
    // keyboard, while the pointer is over the preview (always, in the preview's own window): + and - zoom, 0 fits,
    // arrows move the view; in 3D the arrows turn it and Shift+arrows move it, the same split as drag and Shift+drag
    let over = false
    const onEnter = () => { over = true }, onLeave = () => { over = false }
    const onKey = (e: KeyboardEvent) => {
      if (!over && document.querySelector('.tlpanel')) return
      const t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement) return
      const ax = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, ay = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      if (e.key === '+' || e.key === '=') zoomAt(1.25)
      else if (e.key === '-' || e.key === '_') zoomAt(0.8)
      else if (e.key === '0') fit()
      else if (ax || ay) {
        if (three && !e.shiftKey) { yaw -= ax * 0.08; pitch = Math.max(-1.45, Math.min(1.45, pitch + ay * 0.08)) }
        else { const d = 60 * dprNow(); panX -= ax * d; panY -= ay * d } // the view moves the way the arrow points
        apply()
      } else return
      e.preventDefault(); e.stopPropagation()
    }
    host.addEventListener('pointerenter', onEnter); host.addEventListener('pointerleave', onLeave); window.addEventListener('keydown', onKey, true)
    host.addEventListener('wheel', onWheel, { passive: false }); host.addEventListener('pointerdown', onDown); host.addEventListener('dblclick', onDbl); host.addEventListener('contextmenu', onMenu)
    viewApi.current = { zoomIn: () => zoomAt(1.25), zoomOut: () => zoomAt(0.8), fit }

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
    }, view: () => ({ zoom, panX, panY, yaw, pitch, three, depth: maxZ - minZ }), dot: () => ({ pxPerUnit, dpr: window.devicePixelRatio || 1, sizes: [...new Set(sizes)] }), forceDraw: () => { dirty = true } }
    return () => { cancelAnimationFrame(raf); host.removeEventListener('wheel', onWheel); host.removeEventListener('pointerdown', onDown); host.removeEventListener('dblclick', onDbl); host.removeEventListener('contextmenu', onMenu); host.removeEventListener('pointerenter', onEnter); host.removeEventListener('pointerleave', onLeave); window.removeEventListener('keydown', onKey, true); img?.removeEventListener('load', onImg); ro.disconnect(); unsub(); gl.deleteBuffer(pb); gl.deleteBuffer(cb); gl.deleteBuffer(sb); gl.deleteVertexArray(vao); gl.deleteProgram(prog) }
  }, [player, nodes, picUrl, three])

  return (
    <div className="preview" ref={wrap}>
      {picUrl && <img ref={bg} className="pvbg" src={picUrl} alt="" draggable={false} data-testid="house-picture" />}
      <canvas ref={canvas} />
      <div className="pvtools" data-testid="preview-tools">
        <button className={'pvmode' + (three ? ' on' : '')} data-testid="preview-3d" aria-pressed={three} title={three ? '3D view: drag to turn, Shift+drag or right-drag to move. Click for the flat view.' : 'Flat view: drag to move. Click for the 3D view.'} onClick={flip}>{three ? '3D' : '2D'}</button>
        <button className="iconbtn" title="Zoom out (- key, or roll the mouse wheel)" aria-label="Zoom out" onClick={() => viewApi.current.zoomOut()}><UiIcon name="Zoom out" size={15} /></button>
        <span ref={zoomLabel} className="pvzoom" title="Zoom level">100%</span>
        <button className="iconbtn" title="Zoom in (+ key, or roll the mouse wheel)" aria-label="Zoom in" onClick={() => viewApi.current.zoomIn()}><UiIcon name="Zoom in" size={15} /></button>
        <button className="iconbtn" title="Show the whole house (0 key, or double-click the preview)" aria-label="Show the whole house" onClick={() => viewApi.current.fit()}><UiIcon name="Zoom to fit" size={15} /></button>
      </div>
      {nodes.placeholder && <div className="badge">Placeholder layout - model geometry not available from addon</div>}
    </div>
  )
}
