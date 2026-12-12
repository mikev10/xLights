// Canvas drawing for effect blocks, timing blocks and the preview strip.
import type { EffectPreview } from '../shared/types'
import { iconUrl } from '../effects/icon'
import { familyHue } from '../effects/family'
import { uiIcon, type UiIconName } from '../icons'

export const SANS = '11px Geist, "Segoe UI", sans-serif'
const imgs = new Map<string, HTMLImageElement>()
export function effectImg(name: string, onLoad: () => void): HTMLImageElement | null {
  let i = imgs.get(name)
  if (!i) { i = new Image(); i.onload = onLoad; i.src = iconUrl(name); imgs.set(name, i) }
  return i.complete && i.naturalWidth ? i : null
}
const uiImgs = new Map<string, HTMLImageElement>()
export function uiImg(name: UiIconName, onLoad: () => void): HTMLImageElement | null {
  let i = uiImgs.get(name)
  if (!i) { i = new Image(); i.onload = onLoad; i.src = uiIcon(name); uiImgs.set(name, i) }
  return i.complete && i.naturalWidth ? i : null
}
export function rgba(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}
const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r) }

export interface BlockFx {
  name: string; startMs: number; endMs: number
  fadeInMs?: number; fadeOutMs?: number; locked?: boolean; renderDisabled?: boolean
  inTransition?: string; outTransition?: string; preview?: EffectPreview
}
export interface BlockOpts {
  /** pixel position of the block's left and right edge (may be off screen), top and height */
  xs: number; ex: number; y: number; bh: number
  /** visible horizontal range */
  vx0: number; vx1: number
  pps: number
  alpha?: number
  selected?: boolean      // part of a multi-selection: white outline
  focused?: boolean       // the single edited effect: green outline (handles are drawn by the caller)
  red?: boolean
  singleColor?: string
  redraw: () => void
}

function grad(ctx: CanvasRenderingContext2D, x0: number, x1: number, colors: string[], hard = false): string | CanvasGradient {
  if (colors.length === 1 || x1 - x0 < 1) return colors[0] ?? '#888'
  const g = ctx.createLinearGradient(x0, 0, x1, 0), n = colors.length
  colors.forEach((c, i) => {
    if (hard) { g.addColorStop(i / n, c); g.addColorStop(Math.min(1, (i + 1) / n - 1e-4), c) }
    else g.addColorStop(i / (n - 1), c)
  })
  return g
}

export function drawPreviewStrip(ctx: CanvasRenderingContext2D, p: EffectPreview, name: string, x0: number, x1: number, y0: number, h: number, single?: string) {
  const w = x1 - x0; if (w < 4) return
  ctx.save(); rr(ctx, x0, y0, w, h, 2); ctx.clip()
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x0, y0, w, h)
  const pct = (v: number) => (v > 1 ? v / 100 : v)
  if (p.kind === 'ramp') {
    const c = single ?? p.color, a0 = pct(p.startPct), a1 = pct(p.endPct)
    if (name === 'Twinkle') {
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x0, y0 + h); ctx.lineTo(x1, y0 + h); ctx.lineTo(x1, y0 + h * (1 - Math.max(0.25, a1 >= a0 ? 1 : a1 / Math.max(a0, 0.01)))); ctx.closePath(); ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1
    } else {
      const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, rgba(c, a0)); g.addColorStop(1, rgba(c, a1)); ctx.fillStyle = g; ctx.fillRect(x0, y0, w, h)
    }
    if (p.shimmer) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; for (let x = x0 + 1; x < x1; x += 3) ctx.fillRect(x, y0 + ((x | 0) % 2 ? 0 : 3), 1, h / 2) }
  } else if (p.kind === 'gradient') {
    ctx.fillStyle = grad(ctx, x0, x1, single ? [single] : p.colors); ctx.fillRect(x0, y0, w, h)
  } else if (p.kind === 'headTail') {
    const hw = Math.max(2, w * pct(p.headPct)), hard = name === 'Fan'
    ctx.fillStyle = grad(ctx, x0, x0 + hw, p.headColors, hard); ctx.fillRect(x0, y0, hw, h)
    ctx.fillStyle = grad(ctx, x0 + hw, x1, p.tailColors, hard); ctx.fillRect(x0 + hw, y0 + 3, w - hw, h - 6)
  } else if (p.kind === 'bands') {
    for (const [t0, t1] of p.spans) { const a = x0 + t0 * w, b = x0 + t1 * w; ctx.fillStyle = grad(ctx, a, b, p.colors); ctx.fillRect(a, y0, b - a, h) }
  } else if (p.kind === 'line') {
    ctx.strokeStyle = p.color; ctx.lineWidth = 1.5; ctx.beginPath()
    p.points.forEach(([t, v], i) => { const px = x0 + t * w, py = y0 + h - 1 - v * (h - 2); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py) })
    ctx.stroke()
  }
  ctx.restore()
}

/** Pixel size of the content row for a block: what is drawn inside the block by width. */
export function drawEffectBlock(ctx: CanvasRenderingContext2D, f: BlockFx, o: BlockOpts) {
  const { xs, ex, y, bh } = o, bw = ex - xs
  if (ex < o.vx0 || xs > o.vx1 || bw < 0.5) return
  const hu = familyHue(f.name), fi = Math.min(bw, ((f.fadeInMs ?? 0) / 1000) * o.pps), fo = Math.min(bw - fi, ((f.fadeOutMs ?? 0) / 1000) * o.pps)
  const dis = !!f.renderDisabled
  ctx.save()
  ctx.globalAlpha = (o.alpha ?? 1) * (dis ? 0.6 : 1)
  const L = o.selected || o.focused ? 27 : 21
  const col = (s: number, l: number, a: number) => `hsla(${hu}, ${s}%, ${l}%, ${a})`
  const stops = (mk: (a: number) => string, a0: number): string | CanvasGradient => {
    if (!fi && !fo) return mk(1)
    const g = ctx.createLinearGradient(xs, 0, ex, 0)
    g.addColorStop(0, mk(fi ? a0 : 1)); if (fi) g.addColorStop(Math.min(1, fi / bw), mk(1))
    if (fo) g.addColorStop(Math.max(0, 1 - fo / bw), mk(1)); g.addColorStop(1, mk(fo ? a0 : 1))
    return g
  }
  let fill: string | CanvasGradient = o.red ? '#4a1d24' : dis ? '#161616' : stops(a => col(24, L, a), 0.12)
  let edge: string | CanvasGradient = o.red ? '#ff6b78' : dis ? '#3a3a3a' : stops(a => col(28, 36, a), 0.18)
  const w1 = Math.max(1.5, bw - 1)
  ctx.fillStyle = fill; rr(ctx, xs, y, w1, bh, 3); ctx.fill()
  if (f.locked) {
    ctx.save(); rr(ctx, xs, y, w1, bh, 3); ctx.clip()
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 2; ctx.beginPath()
    const a = Math.max(xs, o.vx0 - bh), b = Math.min(ex, o.vx1 + bh)
    for (let x = Math.floor(a / 8) * 8; x < b + bh; x += 8) { ctx.moveTo(x, y + bh); ctx.lineTo(x + bh, y) }
    ctx.stroke(); ctx.restore()
  }
  ctx.lineWidth = 1; ctx.strokeStyle = edge; if (dis) ctx.setLineDash([3, 3])
  rr(ctx, xs + .5, y + .5, Math.max(1, bw - 2), bh - 1, 3); ctx.stroke(); ctx.setLineDash([])
  if (o.focused) { ctx.strokeStyle = '#3ecf8e'; ctx.lineWidth = 2; rr(ctx, xs + 1, y + 1, Math.max(1, bw - 3), bh - 2, 3); ctx.stroke() }
  else if (o.selected) { ctx.strokeStyle = '#ededed'; ctx.lineWidth = 1.5; rr(ctx, xs + .75, y + .75, Math.max(1, bw - 2.5), bh - 1.5, 3); ctx.stroke() }

  // content
  const prev = f.preview && bw >= 30 && !dis ? f.preview : null
  const strip = prev ? 13 : 0
  if (prev) drawPreviewStrip(ctx, prev, f.name, xs + 4, ex - 4 - 1, y + bh - 4 - 9, 9, o.singleColor)
  if (bw >= 30) {
    const avail = bh - strip, size = Math.max(10, Math.min(bw >= 90 ? 20 : 18, avail - 2))
    ctx.font = SANS; ctx.textBaseline = 'middle'
    const solid0 = xs + fi, solid1 = ex - fo
    const v0 = Math.max(xs, o.vx0), v1 = Math.min(ex, o.vx1)
    const tw = bw >= 90 ? ctx.measureText(f.name).width : 0
    const full = size + (tw ? 6 + tw : 0)
    let r0 = Math.max(solid0, v0), r1 = Math.min(solid1, v1)
    if (r1 - r0 < full + 8) { r0 = v0; r1 = v1 }
    let showText = tw > 0, name = f.name, w2 = full
    const room = r1 - r0 - 10
    if (showText && room < full) { const tr = room - size - 6; if (tr < 24) { showText = false; w2 = size } else { let n = name; while (n.length > 1 && ctx.measureText(n + '…').width > tr) n = n.slice(0, -1); name = n + '…'; w2 = size + 6 + ctx.measureText(name).width } }
    const cx = (r0 + r1) / 2, sx = Math.max(r0 + 2, cx - w2 / 2), cy = y + avail / 2
    const img = effectImg(f.name, o.redraw)
    if (img) { ctx.globalAlpha *= dis ? 0.5 : 1; ctx.drawImage(img, sx, cy - size / 2, size, size); ctx.globalAlpha = (o.alpha ?? 1) * (dis ? 0.6 : 1) }
    if (showText) {
      ctx.fillStyle = dis ? '#8a8a8a' : '#ededed'; const tx = sx + size + 6; ctx.fillText(name, tx, cy + 0.5)
      if (dis) { const w3 = ctx.measureText(name).width; ctx.fillStyle = '#8a8a8a'; ctx.fillRect(tx, cy + 0.5, w3, 1) }
    }
  }
  if ((f.locked || dis) && bw >= 30) {
    const im = uiImg(f.locked ? 'Lock' : 'Show or hide', o.redraw), ix = Math.min(ex, o.vx1) - 18
    if (im && ix > Math.max(xs, o.vx0)) { ctx.globalAlpha = 0.8; ctx.drawImage(im, ix, y + 3, 14, 14) }
  }
  ctx.restore()
}

export function drawTimingBlock(ctx: CanvasRenderingContext2D, name: string, xs: number, ex: number, y: number, bh: number, colour: string, strength: number, alpha: number, small = false) {
  const bw = ex - xs
  ctx.save(); ctx.globalAlpha = alpha
  if (!name) {
    // unlabelled marks: thin bars, no empty text box
    ctx.fillStyle = rgba(colour, 0.22 * strength); rr(ctx, xs, y + 2, Math.max(1.5, bw - 1), bh - 4, 2); ctx.fill()
    ctx.fillStyle = rgba(colour, 0.8 * strength); ctx.fillRect(xs, y + 1, 1.5, bh - 2)
    ctx.restore(); return
  }
  ctx.fillStyle = rgba(colour, 0.14 * strength); rr(ctx, xs, y, Math.max(1.5, bw - 1), bh, 3); ctx.fill()
  ctx.lineWidth = 1; ctx.strokeStyle = rgba(colour, 0.55 * strength); rr(ctx, xs + .5, y + .5, Math.max(1, bw - 2), bh - 1, 3); ctx.stroke()
  if (bw > 30 && name) {
    ctx.font = small ? '10px Geist, "Segoe UI", sans-serif' : SANS; ctx.fillStyle = '#e5e5e5'; ctx.textBaseline = 'middle'
    ctx.save(); rr(ctx, xs + 2, y, bw - 4, bh, 0); ctx.clip(); ctx.fillText(name, xs + 5, y + bh / 2 + 0.5); ctx.restore()
  }
  ctx.restore()
}
