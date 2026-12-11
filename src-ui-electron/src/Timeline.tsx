import { useEffect, useRef, useState } from 'react'
import type { TimelineElement } from './shared/types'
import type { Player } from './playback'

const LABEL_W = 170, HEAD_H = 24, LAYER_H = 18

function hue(name: string) { let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0; return h % 360 }

export function Timeline({ player, elements }: { player: Player; elements: TimelineElement[] | null }) {
  const wrap = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const view = useRef({ pps: 40, scrollX: 0, scrollY: 0 }) // pixels per second
  const [, force] = useState(0)

  useEffect(() => {
    const canvas = cv.current!, host = wrap.current!
    if (!elements) return
    const ctx = canvas.getContext('2d')!
    const rowY: number[] = []; let total = 0
    for (const e of elements) { rowY.push(total); total += Math.max(1, e.layers.length) * LAYER_H }
    const dur = player.durationMs / 1000
    let w = 1, h = 1, raf = 0, dirty = true, lastKey = ''

    const clamp = () => {
      const v = view.current
      v.scrollX = Math.max(0, Math.min(v.scrollX, Math.max(0, dur * v.pps - (w - LABEL_W))))
      v.scrollY = Math.max(0, Math.min(v.scrollY, Math.max(0, total - (h - HEAD_H))))
    }
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      w = host.clientWidth; h = host.clientHeight
      canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); dirty = true
    }
    const ro = new ResizeObserver(resize); ro.observe(host); resize()
    view.current.pps = Math.max(8, (w - LABEL_W) / Math.max(1, dur)) // fit whole sequence initially

    const draw = () => {
      raf = requestAnimationFrame(draw)
      const v = view.current, t = player.timeMs / 1000
      // follow playhead while playing
      if (player.playing) {
        const px = t * v.pps - v.scrollX
        if (px > w - LABEL_W - 40 || px < 0) v.scrollX = Math.max(0, t * v.pps - 80)
      }
      clamp()
      const key = `${v.pps}|${v.scrollX}|${v.scrollY}|${t.toFixed(3)}|${w}|${h}`
      if (!dirty && key === lastKey) return
      lastKey = key; dirty = false
      ctx.fillStyle = '#12151b'; ctx.fillRect(0, 0, w, h)
      const x0 = (s: number) => LABEL_W + s * v.pps - v.scrollX
      // rows
      ctx.save(); ctx.beginPath(); ctx.rect(0, HEAD_H, w, h - HEAD_H); ctx.clip()
      ctx.font = '11px Inter, Segoe UI, sans-serif'; ctx.textBaseline = 'middle'
      const tMin = v.scrollX / v.pps, tMax = (v.scrollX + w - LABEL_W) / v.pps
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i], rh = Math.max(1, e.layers.length) * LAYER_H
        const y = HEAD_H + rowY[i] - v.scrollY
        if (y + rh < HEAD_H || y > h) continue
        if (i % 2) { ctx.fillStyle = '#14181f'; ctx.fillRect(LABEL_W, y, w - LABEL_W, rh) }
        e.layers.forEach((layer, li) => {
          const ly = y + li * LAYER_H
          for (const fx of layer) {
            const s = fx.startMs / 1000, en = fx.endMs / 1000
            if (en < tMin || s > tMax) continue
            const bx = Math.max(LABEL_W, x0(s)), ex = x0(en), bw = ex - bx
            if (bw < 0.5) continue
            const hh = hue(fx.name)
            ctx.fillStyle = e.type === 'timing' ? '#3a4558' : `hsl(${hh} 45% 38%)`
            ctx.fillRect(bx, ly + 1, Math.max(1, bw - 1), LAYER_H - 2)
            if (bw > 36) {
              ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.save()
              ctx.beginPath(); ctx.rect(bx, ly, bw, LAYER_H); ctx.clip()
              ctx.fillText(fx.name || '', bx + 4, ly + LAYER_H / 2 + 0.5); ctx.restore()
            }
          }
        })
        ctx.fillStyle = '#1f242d'; ctx.fillRect(LABEL_W, y + rh - 1, w - LABEL_W, 1)
      }
      // labels column
      ctx.fillStyle = '#0f1217'; ctx.fillRect(0, HEAD_H, LABEL_W, h - HEAD_H)
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i], rh = Math.max(1, e.layers.length) * LAYER_H
        const y = HEAD_H + rowY[i] - v.scrollY
        if (y + rh < HEAD_H || y > h) continue
        ctx.fillStyle = e.type === 'timing' ? '#8fa3c4' : e.type === 'model' ? '#c3c9d4' : '#9099a8'
        ctx.save(); ctx.beginPath(); ctx.rect(0, y, LABEL_W - 6, rh); ctx.clip()
        ctx.fillText(e.name || '(unnamed)', e.type === 'submodel' || e.type === 'strand' ? 20 : 10, y + LAYER_H / 2 + 0.5); ctx.restore()
        ctx.fillStyle = '#1f242d'; ctx.fillRect(0, y + rh - 1, LABEL_W, 1)
      }
      ctx.restore()
      // header ruler
      ctx.fillStyle = '#0f1217'; ctx.fillRect(0, 0, w, HEAD_H)
      ctx.strokeStyle = '#242a35'; ctx.beginPath(); ctx.moveTo(0, HEAD_H - .5); ctx.lineTo(w, HEAD_H - .5); ctx.stroke()
      const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]
      const step = steps.find(s => s * v.pps >= 70) ?? 600
      ctx.fillStyle = '#7d8696'; ctx.textBaseline = 'middle'
      for (let s = Math.floor(tMin / step) * step; s <= tMax; s += step) {
        const x = x0(s); if (x < LABEL_W) continue
        ctx.fillStyle = '#2b323e'; ctx.fillRect(x, HEAD_H - 6, 1, 6)
        ctx.fillStyle = '#7d8696'; ctx.fillText(`${Math.floor(s / 60)}:${(s % 60).toFixed(step < 1 ? 1 : 0).padStart(step < 1 ? 4 : 2, '0')}`, x + 4, HEAD_H / 2)
      }
      // playhead
      const px = x0(t)
      if (px >= LABEL_W) { ctx.fillStyle = '#ff5a5f'; ctx.fillRect(px - 0.5, 0, 1.5, h) }
    }
    raf = requestAnimationFrame(draw)

    const timeAt = (clientX: number) => {
      const r = canvas.getBoundingClientRect()
      return (clientX - r.left - LABEL_W + view.current.scrollX) / view.current.pps
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); const v = view.current
      if (e.ctrlKey || e.metaKey) {
        const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left - LABEL_W
        const tAt = (mx + v.scrollX) / v.pps
        v.pps = Math.min(2000, Math.max(2, v.pps * Math.exp(-e.deltaY * 0.0015)))
        v.scrollX = tAt * v.pps - mx
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) v.scrollX += e.shiftKey ? e.deltaY : e.deltaX
      else v.scrollY += e.deltaY
    }
    let dragging = false
    const seekTo = (x: number) => player.seek(Math.max(0, Math.min(dur, timeAt(x))) * 1000)
    const onDown = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      if (e.clientX - r.left < LABEL_W) return
      dragging = true; canvas.setPointerCapture(e.pointerId); seekTo(e.clientX)
    }
    const onMove = (e: PointerEvent) => { if (dragging) seekTo(e.clientX) }
    const onUp = () => { dragging = false }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp)
    ;(window as any).__xlTimeline = { setZoom: (pps: number) => { view.current.pps = pps; force(n => n + 1) } }
    return () => { cancelAnimationFrame(raf); ro.disconnect(); canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp) }
  }, [player, elements])

  return (
    <div className="timeline" ref={wrap}>
      <canvas ref={cv} />
      {!elements && <div className="empty">Timeline unavailable - the native addon does not expose getSequenceElements() yet.</div>}
    </div>
  )
}
