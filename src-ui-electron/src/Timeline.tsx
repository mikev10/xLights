import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { EditModel, LAYER_H, type Fx, type MoveItem } from './editing'
import { drawEffectBlock, drawTimingBlock, rgba } from './timeline/blocks'
import { UiIcon } from './effects/icon'
import type { TimelineApi } from './Toolbar'
import type { Player } from './playback'
import type { TimelineUi } from './timeline/state'
import type { Waveform } from './timeline/waveform'
import { ContextMenu, type MenuItem } from './menus/ContextMenu'
import { effectMenu, emptyMenu, modelRowMenu, timingRowMenu, type MenuEnv } from './menus/menuItems'

export const LABEL_W = 190, RULER_H = 26, TIMING_H = 22
const EDGE = 6, SNAP_PX = 8
const MONO = '11px "Cascadia Mono", Consolas, monospace'
const SANS = '11px Geist, "Segoe UI", sans-serif'
const LADDER = [60, 30, 10, 5, 1, 0.5, 0.1, 0.05]
const stepFor = (pps: number) => LADDER.slice().reverse().find(s => s * pps >= 70) ?? 60

export interface DropBus {
  over?: (x: number, y: number, alt: boolean, name: string) => void
  drop?: (x: number, y: number, alt: boolean, name: string) => boolean
  leave?: () => void
}
interface Ghost { row: number; layer: number; s: number; e: number; valid: boolean; name: string; label: string }
type Drag =
  | { mode: 'scrub' }
  | { mode: 'move'; t0: number; x0: number; y0: number; moved: boolean; primary: number; items: MoveItem[]; proposed: MoveItem[]; valid: boolean; collapseTo: number | null }
  | { mode: 'fade'; fx: Fx; which: 'in' | 'out'; inMs: number; outMs: number; startIn: number; startOut: number }
  | { mode: 'resize'; fx: Fx; edge: 'l' | 'r'; lo: number; hi: number; s: number; e: number }
  | { mode: 'create'; row: number; layer: number; anchor: number; lo: number; hi: number; s: number; e: number; x0: number; moved: boolean; name: string }
interface Line { kind: 'audio' | 'fx'; row: number; layer: number; top: number; h: number }
export interface LabelRow { pin: boolean; key: string; kind: 'audio' | 'timing' | 'lyric' | 'sub' | 'model'; row: number; layer: number; top: number; h: number; name: string; indent: number; hasChildren: boolean; collapsed: boolean }
interface Layout { P: number; audioH: number; lines: Line[]; total: number; tops: number[][]; rowTop: number[]; rowBottom: number[]; guideY: number[]; audioTop: number; labels: LabelRow[]; sig: string }

export function fmtMs(ms: number) { const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(3).padStart(6, '0')}` }
const clockLabel = (s: number, step: number) => {
  const m = Math.floor(s / 60), r = s - m * 60
  return step >= 1 ? `${m}:${String(Math.round(r)).padStart(2, '0')}` : step >= 0.1 ? `${m}:${r.toFixed(1).padStart(4, '0')}` : `${m}:${r.toFixed(3).padStart(6, '0')}`
}
const isLyric = (r: { type: string; layers: unknown[] }) => r.type === 'timing' && r.layers.length >= 3
const LYRIC_STYLE = [
  { fill: '#241a38', edge: '#43306b', text: '#c9b8ee', font: SANS },
  { fill: '#14233a', edge: '#24406b', text: '#a9c4ee', font: SANS },
  { fill: '#10231a', edge: '#1f4a35', text: '#6ee7b0', font: '10px Geist, "Segoe UI", sans-serif' },
]
type MenuKind = 'timing' | 'model' | 'effect' | 'empty'
interface MenuData { row: number; layer: number; ms: number; fx?: Fx }

export function Timeline({ player, model, ui, wave, audioName, bus, paletteRef, snapRef, apiRef, onAbout, openList }: {
  player: Player; model: EditModel; ui: TimelineUi; wave: Waveform; audioName: string
  bus: MutableRefObject<DropBus>; paletteRef: MutableRefObject<string | null>
  snapRef: MutableRefObject<boolean>; apiRef: MutableRefObject<TimelineApi>
  onAbout: (name: string) => void; openList: () => void
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const labelInner = useRef<HTMLDivElement>(null)
  const pinInner = useRef<HTMLDivElement>(null)
  const labelCol = useRef<HTMLDivElement>(null)
  const [labels, setLabels] = useState<LabelRow[]>([])
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; label: string } | null>(null)
  const [activeRow, setActiveRowState] = useState(-1)
  const activeRowRef = useRef(-1)
  const [, force] = useState(0)
  const setActiveRow = (r: number) => { activeRowRef.current = r; setActiveRowState(r) }
  const openMenuRef = useRef<(k: MenuKind, x: number, y: number, d: MenuData) => void>(() => {})
  const propsRef = useRef({ onAbout, openList })
  propsRef.current = { onAbout, openList }

  openMenuRef.current = (kind, x, y, d) => {
    const timing = model.rows.filter(r => r.type === 'timing')
    const env: MenuEnv = {
      model, ui, api: apiRef.current, timingNames: timing.map(r => r.name), lyricNames: new Set(timing.filter(isLyric).map(r => r.name)),
      paletteSel: paletteRef.current, about: n => propsRef.current.onAbout(n), openList: () => propsRef.current.openList(),
      seek: (ms, play) => { player.seek(ms); if (play) void player.play() }, ms: d.ms, row: d.row, layer: d.layer,
    }
    let items: MenuItem[], label: string
    if (kind === 'effect' && d.fx) { items = effectMenu(env, d.fx); label = 'Effect menu' }
    else if (kind === 'timing') { items = timingRowMenu(env, model.rows[d.row].name); label = 'Timing track menu' }
    else if (kind === 'model') {
      const rows = model.rows; let kids = false
      for (let i = d.row + 1; i < rows.length && (rows[i].type === 'submodel' || rows[i].type === 'strand'); i++) kids = true
      items = modelRowMenu(env, rows[d.row].name, kids, ui.data.collapsedGroups.includes(rows[d.row].name)); label = 'Row menu'
    } else { items = emptyMenu(env); label = 'Timeline menu' }
    setMenu({ x, y, items, label })
  }

  useEffect(() => {
    const canvas = cv.current!, host = wrap.current!
    const ctx = canvas.getContext('2d')!
    const dur = player.durationMs, frameMs = player.info.frameMs
    const view = { pps: 40, scrollX: 0, scrollY: 0, scrollP: 0 }
    let w = 1, h = 1, raf = 0, dirty = true, lastKey = ''
    let ghost: Ghost | null = null
    let drag: Drag | null = null
    let hover: { x: number; y: number } | null = null
    let lay: Layout | null = null, lv = -1, uv = -1, lh0 = -1
    const pinBounds = () => { const L = lay!; const b = [0]; for (const l of L.lines) if (l.top < L.P) b.push(l.top + l.h); return b }
    // the pinned area is capped by whole rows, never a half row
    const pinH = () => { const L = lay!; if (L.P <= 0) return 0; const cap = Math.floor((h - RULER_H) * 0.55); let best = 0; for (const v of pinBounds()) if (v <= cap && v > best) best = v; return Math.min(L.P, best || pinBounds()[1] || L.P) }
    /** screen y of a layout position: pinned rows scroll on their own, below them the model rows scroll */
    const scr = (top: number) => { const L = lay!; return top < L.P ? RULER_H + top - view.scrollP : RULER_H + pinH() + (top - L.P) - view.scrollY }
    const timingNames = () => model.rows.filter(r => r.type === 'timing').map(r => r.name)

    const buildLayout = (): Layout => {
      const lines: Line[] = [], tops: number[][] = [], rowTop: number[] = [], rowBottom: number[] = [], guideY: number[] = [], labs: LabelRow[] = []
      let top = 0, audioTop = -1
      const d = ui.data
      const audioH = h - RULER_H < 440 ? 72 : 110
      if (!d.audioHidden) {
        audioTop = 0; lines.push({ kind: 'audio', row: -1, layer: 0, top: 0, h: audioH })
        labs.push({ pin: true, key: 'audio', kind: 'audio', row: -1, layer: 0, top: 0, h: audioH, name: '', indent: 0, hasChildren: false, collapsed: false }); top = audioH
      }
      let P = 0
      let lastModel = ''
      const place = (R: typeof model.rows[number], ri: number) => {
        tops[ri] = R.layers.map(() => -1)
        const child = R.type === 'submodel' || R.type === 'strand'
        if (R.type !== 'timing' && !child) lastModel = R.name
        let hidden: boolean
        if (R.type === 'timing') hidden = d.hiddenTracks.includes(R.name)
        else {
          hidden = d.hiddenRows.includes(R.name) || (child && d.collapsedGroups.includes(lastModel))
          if (!hidden && d.onlyWithEffects && R.layers.every(l => l.length === 0)) hidden = true
        }
        if (hidden) { guideY[ri] = top; return }
        const pin = R.type === 'timing'
        const lyric = isLyric(R), collapsed = lyric && d.collapsedLyrics.includes(R.name)
        const lh = R.type === 'timing' ? TIMING_H : LAYER_H
        rowTop[ri] = top
        const first = top
        let kids = false
        for (let i = ri + 1; i < model.rows.length && (model.rows[i].type === 'submodel' || model.rows[i].type === 'strand'); i++) kids = true
        R.layers.forEach((_, li) => {
          if (lyric && li > 0 && collapsed) return
          tops[ri][li] = top; lines.push({ kind: 'fx', row: ri, layer: li, top, h: lh })
          if (lyric) labs.push({ pin, key: `${ri}:${li}`, kind: li === 0 ? 'lyric' : 'sub', row: ri, layer: li, top, h: lh, name: li === 0 ? R.name : li === 1 ? 'Words' : 'Mouth shapes', indent: li === 0 ? 0 : 22, hasChildren: false, collapsed })
          top += lh
        })
        rowBottom[ri] = top; guideY[ri] = top
        if (!lyric) labs.push({ pin, key: String(ri), kind: R.type === 'timing' ? 'timing' : 'model', row: ri, layer: 0, top: first, h: top - first, name: R.name, indent: child ? 14 : 0, hasChildren: kids, collapsed: d.collapsedGroups.includes(R.name) })
      }
      model.rows.forEach((R, ri) => { if (R.type === 'timing') place(R, ri) })
      P = top
      model.rows.forEach((R, ri) => { if (R.type !== 'timing') place(R, ri) })
      const sig = labs.map(l => `${l.key}@${l.top}:${l.collapsed ? 1 : 0}`).join(',') + '|' + d.on?.join(',') + '|' + audioName + '|' + P + '|' + audioH
      return { P, audioH, lines, total: top, tops, rowTop, rowBottom, guideY, audioTop, labels: labs, sig }
    }
    const ensureLayout = () => {
      if (lay && lv === model.version && uv === ui.version && lh0 === h) return lay
      const n = buildLayout()
      if (!lay || lay.sig !== n.sig) setLabels(n.labels)
      lay = n; lv = model.version; uv = ui.version; lh0 = h; dirty = true
      return n
    }
    const lineAt = (py: number): Line | null => {
      const L = ensureLayout(), ph = pinH(), rel = py - RULER_H
      const yy = rel < ph ? rel + view.scrollP : L.P + (rel - ph) + view.scrollY
      if (rel < 0 || yy < 0 || yy >= L.total || !L.lines.length) return null
      let lo = 0, hi = L.lines.length - 1
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L.lines[m].top <= yy) lo = m; else hi = m - 1 }
      return L.lines[lo]
    }

    const tx = (ms: number) => LABEL_W + (ms / 1000) * view.pps - view.scrollX
    const timeAtPx = (px: number) => ((px - LABEL_W + view.scrollX) / view.pps) * 1000
    const clamp = () => {
      const L = ensureLayout()
      view.scrollX = Math.max(0, Math.min(view.scrollX, Math.max(0, (dur / 1000) * view.pps - (w - LABEL_W))))
      view.scrollY = Math.max(0, Math.min(view.scrollY, Math.max(0, L.total - L.P - (h - RULER_H - pinH()))))
      view.scrollP = Math.max(0, Math.min(view.scrollP, Math.max(0, L.P - pinH())))
      { let best = 0; for (const v of pinBounds()) if (v <= view.scrollP + 0.5) best = v; view.scrollP = Math.min(best, Math.max(0, L.P - pinH())) }
    }
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      w = host.clientWidth; h = host.clientHeight
      canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); dirty = true
    }
    const ro = new ResizeObserver(resize); ro.observe(host); resize()
    const fit = () => { view.pps = Math.max(2, (w - LABEL_W) / Math.max(1, dur / 1000)); view.scrollX = 0; dirty = true }
    fit()
    const unsubs: Array<() => void> = [model.subscribe(() => { dirty = true })]
    const prevWave = wave.onChange; wave.onChange = () => { dirty = true; prevWave() }
    const syncGuides = () => model.setGuides(new Set(timingNames().filter(n => ui.isOn(n))))
    ui.initDefault(timingNames()); syncGuides()
    let lastOn = ui.data.on?.join('|')
    unsubs.push(ui.subscribe(() => { dirty = true; force(n => n + 1); const k = ui.data.on?.join('|'); if (k !== lastOn) { lastOn = k; syncGuides() } }))

    const hit = (cx: number, cy: number) => {
      const r = canvas.getBoundingClientRect(), px = cx - r.left, py = cy - r.top
      const t = timeAtPx(px)
      const line = px >= LABEL_W && py >= RULER_H ? lineAt(py) : null
      const row = line && line.kind === 'fx' ? line.row : -1, layer = line && line.kind === 'fx' ? line.layer : -1
      let fx: Fx | null = null, zone: 'l' | 'r' | 'body' | null = null
      if (row >= 0) {
        for (const f of model.rows[row].layers[layer]) {
          const sx = tx(f.startMs), ex = tx(f.endMs)
          if (px >= sx - 2 && px <= ex + 2) { const edge = Math.min(EDGE, (ex - sx) / 3); fx = f; zone = px - sx <= edge ? 'l' : ex - px <= edge ? 'r' : 'body'; break }
        }
      }
      return { px, py, t, line, row, layer, fx, zone }
    }

    const snap = (t: number, row: number, layer: number, exclude: Set<number> | undefined, alt: boolean) => {
      if (alt) return t
      let best = t, bd = (SNAP_PX / view.pps) * 1000
      const consider = (p: number) => { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p } }
      const tp = model.timingPts
      if (tp.length) {
        let lo = 0, hi = tp.length - 1
        while (lo < hi) { const m = (lo + hi) >> 1; if (tp[m] < t) lo = m + 1; else hi = m }
        consider(tp[lo]); if (lo > 0) consider(tp[lo - 1])
      }
      if (row >= 0 && layer >= 0) for (const f of model.rows[row].layers[layer]) if (!exclude?.has(f.uid)) { consider(f.startMs); consider(f.endMs) }
      consider(player.timeMs); consider(0); consider(dur)
      return best
    }
    /** The next step from t: the next (dir 1) or previous (dir -1) mark of the timing tracks that are on; a quarter second where there is none. */
    const stepEdge = (t: number, dir: 1 | -1): number => {
      const tp = model.timingPts, EPS = 1
      if (dir > 0) { for (const p of tp) if (p > t + EPS) return p }
      else for (let i = tp.length - 1; i >= 0; i--) if (tp[i] < t - EPS) return tp[i]
      return tp.length ? t + dir * 250 : Math.round((t + dir * 250) / frameMs) * frameMs
    }
    /** New end for a block s..e moved one step: never past `hi`, and never shorter than its first step. */
    const stepEnd = (s: number, e: number, dir: 1 | -1, hi: number): number => { const n = stepEdge(e, dir); return dir > 0 ? Math.min(hi, n) : n <= s + 1 ? e : n }
    const dropGhost = (t: number, row: number, layer: number, alt: boolean, name: string, steps = 0): Ghost => {
      const mk = (s: number, e: number, valid: boolean): Ghost => ({ row, layer, s, e, valid, name, label: `${fmtMs(s)} - ${fmtMs(e)}  (${((e - s) / 1000).toFixed(2)} s)` })
      if (row < 0 || model.isTiming(row)) return mk(t, t + 1000, false)
      const g = model.gap(row, layer, t)
      if (g.blocked) return mk(t, Math.min(dur, t + 1000), false)
      let s: number, e: number
      if (alt) { s = Math.max(g.lo, t); e = Math.min(g.hi, s + 1000) }
      else {
        const tp = model.timingPts
        let s0 = g.lo, e0 = g.hi, lo = 0, hi = tp.length
        while (lo < hi) { const m = (lo + hi) >> 1; if (tp[m] <= t) lo = m + 1; else hi = m }
        if (lo > 0 && tp[lo - 1] > s0) s0 = tp[lo - 1]
        if (lo < tp.length && tp[lo] < e0) e0 = tp[lo]
        const ph = player.timeMs
        if (ph <= t && ph > s0) s0 = ph
        if (ph > t && ph < e0) e0 = ph
        s = s0; e = e0
        // nothing to stop at (no later effect, no mark, no playhead): one step, not the rest of the song
        if (e >= dur - 1 && g.hi >= dur - 1) { if (s === g.lo && t - s > 1000) s = t; e = Math.min(dur, model.timingPts.length ? stepEdge(s, 1) : s + 1000) }
      }
      // wheel while dragging: longer or shorter, one step at a time, never into the next effect
      for (let i = 0; i < Math.abs(steps); i++) { const n = stepEnd(s, e, steps > 0 ? 1 : -1, g.hi); if (n === e) break; e = n }
      return mk(s, e, e - s >= frameMs - 1e-6 && model.canPlace(row, layer, s, e))
    }

    const rr = (x: number, y: number, ww: number, hh: number, r: number) => { ctx.beginPath(); ctx.roundRect(x, y, ww, hh, r) }
    const yOf = (row: number, layer: number) => { const t = lay!.tops[row]?.[layer]; return t === undefined || t < 0 ? null : scr(t) }
    type DFx = { name: string; startMs: number; endMs: number; fadeInMs?: number; fadeOutMs?: number; locked?: boolean; renderDisabled?: boolean; inTransition?: string; outTransition?: string; preview?: import('./shared/types').EffectPreview }
    const redraw = () => { dirty = true }
    const drawFx = (f: DFx, row: number, layer: number, o: { alpha?: number; selected?: boolean; focused?: boolean; red?: boolean }) => {
      const yy = yOf(row, layer); if (yy === null) return
      const R = model.rows[row], timing = R.type === 'timing'
      const lh = timing ? TIMING_H : LAYER_H
      const xs = tx(f.startMs), ex = tx(f.endMs)
      if (ex < LABEL_W || xs > w || ex - xs < 0.5) return
      const y = yy + 1.5, bh = lh - 3
      if (timing) {
        const lyric = isLyric(R), c = ui.colorOf(R.name), st = lyric ? [1.5, 0.9, 0.6][Math.min(2, layer)] : 1
        drawTimingBlock(ctx, f.name, xs, ex, y, bh, c, st, (o.alpha ?? 1) * (ui.isOn(R.name) ? 1 : 0.5), lyric && layer === 2)
        return
      }
      drawEffectBlock(ctx, f, { xs, ex, y, bh, vx0: LABEL_W, vx1: w, pps: view.pps, alpha: o.alpha, selected: o.selected, focused: o.focused, red: o.red, singleColor: R.singleColor, redraw })
    }
    const pill = (text: string, cx: number, y: number, bg: string, fg: string, border?: string) => {
      ctx.font = MONO
      const tw = ctx.measureText(text).width + 12, lx = cx + tw / 2 > w - 4 ? Math.max(LABEL_W + 2, cx - tw - 3) : Math.max(LABEL_W + 2, cx - tw / 2)
      ctx.fillStyle = bg; rr(lx, y, tw, 16, 4); ctx.fill()
      if (border) { ctx.strokeStyle = border; ctx.lineWidth = 1; rr(lx + .5, y + .5, tw - 1, 15, 4); ctx.stroke() }
      ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.fillText(text, lx + 6, y + 8.5)
    }
    const label = (text: string, x: number, y: number) => {
      ctx.font = SANS
      const tw = ctx.measureText(text).width + 12
      const lx = Math.max(LABEL_W + 2, Math.min(w - tw - 4, x)), ly = Math.max(RULER_H + 2, y - 22)
      ctx.fillStyle = 'rgba(10,10,10,.95)'; rr(lx, ly, tw, 18, 4); ctx.fill()
      ctx.strokeStyle = '#3ecf8e'; ctx.lineWidth = 1; rr(lx + .5, ly + .5, tw - 1, 17, 4); ctx.stroke()
      ctx.fillStyle = '#ededed'; ctx.textBaseline = 'middle'; ctx.fillText(text, lx + 6, ly + 9.5)
    }

    // ---- edited effect + fade handles ----
    const focusFx = (): Fx | null => { if (model.selected.size !== 1) return null; const f = model.get([...model.selected][0]); return f && model.rows[f.row].type !== 'timing' ? f : null }
    const fixFade = (f: { startMs: number; endMs: number; fadeInMs?: number; fadeOutMs?: number }) => { const len = f.endMs - f.startMs; f.fadeInMs = Math.min(f.fadeInMs ?? 0, len); f.fadeOutMs = Math.min(f.fadeOutMs ?? 0, len - f.fadeInMs) }
    const handlePos = (f: { startMs: number; endMs: number; fadeInMs?: number; fadeOutMs?: number; row: number; layer: number }) => {
      const yy = yOf(f.row, f.layer) ?? -999, y = yy + 1.5
      return { in: [tx(f.startMs + (f.fadeInMs ?? 0)), y] as [number, number], out: [tx(f.endMs - (f.fadeOutMs ?? 0)), y] as [number, number] }
    }
    const handleAt = (px: number, py: number): 'in' | 'out' | null => {
      const f = focusFx(); if (!f || f.locked || !model.editable) return null
      const hs = handlePos(f); let best: 'in' | 'out' | null = null, bd = 49
      for (const k of ['in', 'out'] as const) { const d = (hs[k][0] - px) ** 2 + (hs[k][1] - py) ** 2; if (d < bd) { bd = d; best = k } }
      return best
    }
    const draw = () => {
      raf = requestAnimationFrame(draw)
      const t = player.timeMs
      const L = ensureLayout()
      if (player.playing && !drag) {
        const px = (t / 1000) * view.pps - view.scrollX
        if (px > w - LABEL_W - 40 || px < 0) view.scrollX = Math.max(0, (t / 1000) * view.pps - 80)
      }
      clamp()
      const key = `${view.pps}|${view.scrollX}|${view.scrollY}|${view.scrollP}|${t.toFixed(2)}|${w}|${h}|${hover ? hover.x + ',' + hover.y : ''}`
      if (!dirty && key === lastKey) return
      lastKey = key; dirty = false
      if (labelInner.current) labelInner.current.style.transform = `translateY(${-view.scrollY}px)`
      if (pinInner.current) pinInner.current.style.transform = `translateY(${-view.scrollP}px)`
      if (labelCol.current) { labelCol.current.style.setProperty('--pinh', pinH() + 'px'); labelCol.current.style.setProperty('--pinned', String(L.P)) }
      ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, w, h)
      ctx.textBaseline = 'middle'
      const tMin = (view.scrollX / view.pps) * 1000, tMax = ((view.scrollX + w - LABEL_W) / view.pps) * 1000
      const step = stepFor(view.pps)

      ctx.save(); ctx.beginPath(); ctx.rect(LABEL_W, RULER_H, w - LABEL_W, h - RULER_H); ctx.clip()
      const moving = drag?.mode === 'move' && drag.moved ? new Set(drag.items.map(i => i.uid)) : null
      const cutSet = model.clip?.cut ? new Set(model.clip.items.map(i => i.srcUid)) : null
      const pass = (pinned: boolean) => {
        const ph = pinH(), cy0 = pinned ? RULER_H : RULER_H + ph, cy1 = pinned ? RULER_H + ph : h
        ctx.save(); ctx.beginPath(); ctx.rect(LABEL_W, cy0, w - LABEL_W, Math.max(0, cy1 - cy0)); ctx.clip()
        if (pinned) { ctx.fillStyle = '#0a0a0a'; ctx.fillRect(LABEL_W, cy0, w - LABEL_W, cy1 - cy0) }
        for (let i = 0; i < model.rows.length; i++) {
          const rt = L.rowTop[i]; if (rt === undefined || (rt < L.P) !== pinned) continue
          const y0 = scr(rt), y1 = y0 + (L.rowBottom[i] - rt)
          if (y1 < cy0 || y0 > cy1) continue
          if (i % 2) { ctx.fillStyle = '#0e0e0e'; ctx.fillRect(LABEL_W, y0, w - LABEL_W, y1 - y0) }
          ctx.fillStyle = '#1f1f1f'; ctx.fillRect(LABEL_W, y1 - 1, w - LABEL_W, 1)
        }
        if (pinned && L.audioTop >= 0) {
          const y0 = scr(L.audioTop), AH = L.audioH
          ctx.fillStyle = '#050505'; ctx.fillRect(LABEL_W, y0, w - LABEL_W, AH)
          ctx.fillStyle = '#1f1f1f'; ctx.fillRect(LABEL_W, y0 + AH / 2, w - LABEL_W, 1); ctx.fillRect(LABEL_W, y0 + AH - 1, w - LABEL_W, 1)
          if (wave.status === 'ready') wave.draw(ctx, LABEL_W, w, y0, AH, LABEL_W, view.pps, view.scrollX)
          else { ctx.font = SANS; ctx.fillStyle = '#6b6b6b'; ctx.textAlign = 'center'; ctx.fillText(wave.status === 'loading' ? 'Loading waveform\u2026' : 'No audio', LABEL_W + (w - LABEL_W) / 2, y0 + AH / 2 - 12); ctx.textAlign = 'left' }
        }
        ctx.fillStyle = 'rgba(255,255,255,0.035)'
        for (let k = Math.max(0, Math.floor(tMin / 1000 / step)); k * step * 1000 <= tMax; k++) ctx.fillRect(Math.round(tx(k * step * 1000)), cy0, 1, cy1 - cy0)
        for (let i = 0; i < model.rows.length; i++) {
          const rt = L.rowTop[i]; if (rt === undefined || (rt < L.P) !== pinned) continue
          const y0 = scr(rt), y1 = y0 + (L.rowBottom[i] - rt)
          if (y1 < cy0 || y0 > cy1) continue
          model.rows[i].layers.forEach((layer, li) => {
            for (const f of layer) {
              if (f.endMs < tMin || f.startMs > tMax) continue
              if (moving?.has(f.uid)) { drawFx(f, i, li, { alpha: 0.25 }); continue }
              if (drag?.mode === 'resize' && drag.fx === f) { const fe = { ...f, startMs: drag.s, endMs: drag.e }; fixFade(fe); drawFx(fe, i, li, { focused: true }); continue }
              if (drag?.mode === 'fade' && drag.fx === f) { drawFx({ ...f, fadeInMs: drag.inMs, fadeOutMs: drag.outMs }, i, li, { focused: true }); continue }
              const one = model.selected.size === 1 && model.selected.has(f.uid)
              drawFx(f, i, li, { selected: model.selected.has(f.uid) && !one, focused: one, alpha: cutSet?.has(f.uid) ? 0.4 : 1 })
            }
          })
        }
        ctx.restore()
      }
      pass(false); pass(true)
      if (L.P > 0) { ctx.fillStyle = '#2e2e2e'; ctx.fillRect(LABEL_W, RULER_H + pinH() - 1, w - LABEL_W, 1) }
      if (drag?.mode === 'move' && drag.moved) {
        for (const p of drag.proposed) { const f = model.get(p.uid)!; drawFx({ ...f, startMs: p.s, endMs: p.e }, p.row, p.layer, { red: !drag.valid, selected: drag.valid }) }
        const pr = drag.proposed[drag.primary], yy = yOf(pr.row, pr.layer)
        if (yy !== null) label(`${fmtMs(pr.s)} - ${fmtMs(pr.e)}  (${((pr.e - pr.s) / 1000).toFixed(2)} s)`, tx(pr.s), yy)
      }
      if (drag?.mode === 'resize') { const yy = yOf(drag.fx.row, drag.fx.layer); if (yy !== null) label(`${fmtMs(drag.s)} - ${fmtMs(drag.e)}  (${((drag.e - drag.s) / 1000).toFixed(2)} s)`, tx(drag.s), yy) }
      let gh: Ghost | null = ghost
      if (drag?.mode === 'create' && drag.moved) gh = { row: drag.row, layer: drag.layer, s: drag.s, e: drag.e, valid: drag.e - drag.s >= frameMs, name: drag.name, label: `${fmtMs(drag.s)} - ${fmtMs(drag.e)}  (${((drag.e - drag.s) / 1000).toFixed(2)} s)` }
      if (gh) {
        const yy = yOf(gh.row, gh.layer)
        if (yy !== null) {
          const x = Math.max(LABEL_W, tx(gh.s)), gw = Math.max(2, tx(gh.e) - x - 1)
          ctx.fillStyle = gh.valid ? 'rgba(62,207,142,0.10)' : 'rgba(248,113,113,0.10)'; rr(x, yy + 1.5, gw, LAYER_H - 3, 3); ctx.fill()
          ctx.strokeStyle = gh.valid ? '#3ecf8e' : '#f87171'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5
          rr(x, yy + 1.5, gw, LAYER_H - 3, 3); ctx.stroke(); ctx.setLineDash([])
          label(gh.label, tx(gh.s), yy + 1)
        }
      }
      // timing guide lines: from the track's own row downwards, over the effect blocks
      {
        const used = new Set<number>(); let first = true
        model.rows.forEach((R, ri) => {
          if (R.type !== 'timing' || !ui.isOn(R.name)) return
          const gy = L.guideY[ri]; if (gy === undefined) return
          const y0 = Math.max(RULER_H, scr(gy)); if (y0 >= h) { first = false; return }
          const marks = R.layers[0]; if (!marks.length) { first = false; return }
          let lo = 0, hi = marks.length
          while (lo < hi) { const m = (lo + hi) >> 1; if (marks[m].startMs < tMin) lo = m + 1; else hi = m }
          let n = 0; for (let i = lo; i < marks.length && marks[i].startMs <= tMax; i++) n++
          if (n < (w - LABEL_W) / 5) { // denser than one mark per 5 px reads as noise (and moire), so draw no lines then; snapping still works
            ctx.fillStyle = rgba(ui.colorOf(R.name), first ? 0.85 : 0.45)
            for (let i = lo; i < lo + n; i++) { const x = Math.round(tx(marks[i].startMs)); if (x < LABEL_W || used.has(x)) continue; used.add(x); ctx.fillRect(x, y0, 1, h - y0) }
          }
          first = false
        })
      }
      // fade handles, resize grips and the transition tags of the edited effect
      {
        const f = focusFx()
        if (f) {
          const yy = yOf(f.row, f.layer)
          if (yy !== null) {
            const fe = drag?.mode === 'fade' && drag.fx === f ? { ...f, fadeInMs: drag.inMs, fadeOutMs: drag.outMs } : f
            const y = yy + 1.5, xs = tx(f.startMs), ex = tx(f.endMs)
            ctx.fillStyle = 'rgba(237,237,237,0.85)'
            if (!f.locked && model.editable) { ctx.fillRect(xs + 1, y + 9, 2, LAYER_H - 21); ctx.fillRect(ex - 4, y + 9, 2, LAYER_H - 21) }
            const hs = handlePos(fe)
            if (!f.locked && model.editable) for (const k of ['in', 'out'] as const) {
              const [hx, hy] = hs[k]
              if (hx < LABEL_W - 5 || hx > w + 5) continue
              ctx.beginPath(); ctx.arc(hx, hy, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#0a0a0a'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#ededed'; ctx.stroke()
            }
            if (drag?.mode === 'fade') { const [hx, hy] = hs[drag.which]; pill((drag.which === 'in' ? drag.inMs : drag.outMs) / 1000 > 0 ? ((drag.which === 'in' ? drag.inMs : drag.outMs) / 1000).toFixed(2) + 's' : '0.00s', hx, hy - 22, '#141414', '#ededed', '#3ecf8e') }
            if (ex - xs >= 120) for (const [tag, atEnd] of [[f.inTransition, false], [f.outTransition, true]] as const) {
              if (!tag) continue
              const text = tag + (atEnd ? ' out' : ' in')
              ctx.font = '10px Geist, "Segoe UI", sans-serif'; const tw = ctx.measureText(text).width + 12, px0 = atEnd ? ex - tw - 2 : xs + 2
              ctx.fillStyle = '#1f1f1f'; rr(px0, y + LAYER_H - 3 + 1, tw, 14, 7); ctx.fill(); ctx.strokeStyle = '#2e2e2e'; ctx.lineWidth = 1; rr(px0 + .5, y + LAYER_H - 3 + 1.5, tw - 1, 13, 7); ctx.stroke()
              ctx.fillStyle = '#a1a1a1'; ctx.textBaseline = 'middle'; ctx.fillText(text, px0 + 6, y + LAYER_H - 3 + 8.5)
            }
          }
        }
      }
      if (hover && hover.x >= LABEL_W) { ctx.fillStyle = 'rgba(237,237,237,0.35)'; ctx.fillRect(Math.round(hover.x), RULER_H, 1, h - RULER_H) }
      const px = tx(t)
      if (px >= LABEL_W) { ctx.fillStyle = '#ededed'; ctx.fillRect(Math.round(px) - 0.5, RULER_H, 1.5, h - RULER_H) }
      ctx.restore()

      // ruler: fixed above the rows
      ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, w, RULER_H)
      ctx.fillStyle = '#262626'; ctx.fillRect(0, RULER_H - 1, w, 1)
      const div = step === 60 || step === 30 ? 6 : 5
      ctx.font = MONO; ctx.textBaseline = 'middle'
      for (let k = Math.max(0, Math.floor(tMin / 1000 / step) - 1); k * step * 1000 <= tMax + step * 1000; k++) {
        for (let j = 0; j < div; j++) {
          const sec = k * step + (j * step) / div, x = Math.round(tx(sec * 1000))
          if (x < LABEL_W || x > w) continue
          ctx.fillStyle = j === 0 ? '#5c5c5c' : '#333'; ctx.fillRect(x, RULER_H - (j === 0 ? 9 : 4), 1, j === 0 ? 9 : 4)
          if (j === 0) { ctx.fillStyle = '#a1a1a1'; ctx.fillText(clockLabel(sec, step), x + 4, 9) }
        }
      }
      ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, 0, LABEL_W, RULER_H); ctx.fillStyle = '#262626'; ctx.fillRect(0, RULER_H - 1, LABEL_W, 1)
      if (hover && hover.x >= LABEL_W) pill(fmtMs(timeAtPx(hover.x)), hover.x, 5, '#1f1f1f', '#ededed', '#3a3a3a')
      if (px >= LABEL_W - 20) pill(fmtMs(t), px, hover && Math.abs(hover.x - px) < 60 ? 8 : 5, '#3ecf8e', '#04130b')
    }
    raf = requestAnimationFrame(draw)

    const seekPx = (cx: number) => { const r = canvas.getBoundingClientRect(); player.seek(Math.max(0, Math.min(dur, timeAtPx(cx - r.left)))) }
    const noSnap = (e: { altKey: boolean }) => e.altKey || !snapRef.current
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const H = hit(e.clientX, e.clientY)
      if (H.px < LABEL_W) return
      canvas.setPointerCapture(e.pointerId)
      if (H.row >= 0) setActiveRow(H.row)
      if (H.py < RULER_H) { drag = { mode: 'scrub' }; seekPx(e.clientX); return }
      const hd = handleAt(H.px, H.py)
      if (hd) { const f = focusFx()!; drag = { mode: 'fade', fx: f, which: hd, inMs: f.fadeInMs, outMs: f.fadeOutMs, startIn: f.fadeInMs, startOut: f.fadeOutMs }; return }
      if (H.row >= 0 && model.editable && !model.isTiming(H.row)) {
        if (H.fx && H.zone) {
          const f = H.fx
          if (e.shiftKey || e.ctrlKey || e.metaKey) model.select(f.uid, 'toggle')
          else if (!model.selected.has(f.uid)) model.select(f.uid)
          if (!model.selected.has(f.uid)) return
          if (f.locked) { model.refuseLocked([f.uid]); dirty = true; return }
          if (H.zone !== 'body' && model.selected.size === 1) {
            const ex = new Set([f.uid])
            drag = { mode: 'resize', fx: f, edge: H.zone, lo: model.gap(f.row, f.layer, f.startMs, ex).lo, hi: model.gap(f.row, f.layer, f.endMs, ex).hi, s: f.startMs, e: f.endMs }
          } else {
            const items = [...model.selected].map(u => model.get(u)!).map(x => ({ uid: x.uid, row: x.row, layer: x.layer, s: x.startMs, e: x.endMs }))
            drag = { mode: 'move', t0: H.t, x0: e.clientX, y0: e.clientY, moved: false, primary: Math.max(0, items.findIndex(i => i.uid === f.uid)), items, proposed: items, valid: true,
              collapseTo: !(e.shiftKey || e.ctrlKey || e.metaKey) && model.selected.size > 1 ? f.uid : null }
          }
          dirty = true; return
        }
        if (!H.fx && paletteRef.current) {
          const a = snap(H.t, H.row, H.layer, undefined, noSnap(e)), g = model.gap(H.row, H.layer, a)
          if (!g.blocked) { drag = { mode: 'create', row: H.row, layer: H.layer, anchor: a, lo: g.lo, hi: g.hi, s: a, e: a, x0: e.clientX, moved: false, name: paletteRef.current }; return }
        }
      }
      model.select(null); drag = { mode: 'scrub' }; seekPx(e.clientX)
    }
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      hover = { x: e.clientX - r.left, y: e.clientY - r.top }; dirty = true
      const H = hit(e.clientX, e.clientY)
      if (!drag) {
        canvas.title = H.fx ? [H.fx.name, fmtMs(H.fx.startMs) + ' - ' + fmtMs(H.fx.endMs), H.fx.fadeInMs ? 'Fade in ' + (H.fx.fadeInMs / 1000).toFixed(2) + ' s' : '', H.fx.fadeOutMs ? 'Fade out ' + (H.fx.fadeOutMs / 1000).toFixed(2) + ' s' : '', H.fx.inTransition ? H.fx.inTransition + ' in' : '', H.fx.outTransition ? H.fx.outTransition + ' out' : '', H.fx.locked ? 'Locked' : '', H.fx.renderDisabled ? 'Render switched off' : ''].filter(Boolean).join('\n') : ''
        canvas.style.cursor = handleAt(H.px, H.py) ? 'pointer' : H.py < RULER_H ? 'col-resize' : H.fx && H.zone && model.editable ? (H.zone === 'body' ? 'grab' : 'ew-resize') : (paletteRef.current && H.row >= 0 && model.editable ? 'crosshair' : 'default')
        return
      }
      if (drag.mode === 'scrub') { seekPx(e.clientX); return }
      if (drag.mode === 'fade') {
        const f = drag.fx, q = (v: number) => Math.round(v / frameMs) * frameMs, len = f.endMs - f.startMs
        if (drag.which === 'in') drag.inMs = Math.max(0, Math.min(len - drag.outMs, q(H.t - f.startMs)))
        else drag.outMs = Math.max(0, Math.min(len - drag.inMs, q(f.endMs - H.t)))
        return
      }
      if (drag.mode === 'create') {
        if (Math.abs(e.clientX - drag.x0) > 3) drag.moved = true
        const b = Math.max(drag.lo, Math.min(drag.hi, snap(H.t, drag.row, drag.layer, undefined, noSnap(e))))
        drag.s = Math.min(drag.anchor, b); drag.e = Math.max(drag.anchor, b); return
      }
      if (drag.mode === 'resize') {
        const f = drag.fx, ex = new Set([f.uid])
        if (drag.edge === 'l') drag.s = Math.max(drag.lo, Math.min(f.endMs - frameMs, snap(H.t, f.row, f.layer, ex, noSnap(e))))
        else drag.e = Math.min(drag.hi, Math.max(f.startMs + frameMs, snap(H.t, f.row, f.layer, ex, noSnap(e))))
        return
      }
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return
      drag.moved = true
      const ex = new Set(drag.items.map(i => i.uid)), single = drag.items.length === 1
      const p = drag.items[drag.primary]
      const tr = single && H.row >= 0 && !model.isTiming(H.row) ? { row: H.row, layer: H.layer } : { row: p.row, layer: p.layer }
      let dt = H.t - drag.t0
      if (!noSnap(e)) {
        const a = snap(p.s + dt, tr.row, tr.layer, ex, false) - (p.s + dt), b = snap(p.e + dt, tr.row, tr.layer, ex, false) - (p.e + dt)
        if (a !== 0 && (b === 0 || Math.abs(a) <= Math.abs(b))) dt += a; else if (b !== 0) dt += b
      }
      const minS = Math.min(...drag.items.map(i => i.s)), maxE = Math.max(...drag.items.map(i => i.e))
      dt = Math.max(-minS, Math.min(dur - maxE, dt))
      drag.proposed = drag.items.map(i => ({ uid: i.uid, row: single ? tr.row : i.row, layer: single ? tr.layer : i.layer, s: i.s + dt, e: i.e + dt }))
      drag.valid = drag.proposed.every(m => model.canPlace(m.row, m.layer, m.s, m.e, ex))
    }
    const onUp = (e: PointerEvent) => {
      const d = drag; drag = null; dirty = true
      try { canvas.releasePointerCapture(e.pointerId) } catch { /* not captured */ }
      if (!d) return
      if (d.mode === 'fade') { if (d.inMs !== d.startIn || d.outMs !== d.startOut) model.setFades(d.fx.uid, d.inMs, d.outMs) }
      else if (d.mode === 'move') { if (d.moved && d.valid) model.moveMany(d.proposed); else if (!d.moved && d.collapseTo !== null) model.select(d.collapseTo) }
      else if (d.mode === 'resize') { if (d.s !== d.fx.startMs || d.e !== d.fx.endMs) model.moveMany([{ uid: d.fx.uid, row: d.fx.row, layer: d.fx.layer, s: d.s, e: d.e }]) }
      else if (d.mode === 'create') { if (d.moved && d.e - d.s >= frameMs) model.add(d.row, d.layer, d.name, d.s, d.e); else if (!d.moved) { model.select(null); seekPx(e.clientX) } }
    }
    const onLeave = () => { hover = null; dirty = true }
    let dropSteps = 0, lastOver: { x: number; y: number; alt: boolean; name: string } | null = null
    const reGhost = () => {
      const o = lastOver; if (!o) return
      const H = hit(o.x, o.y); ghost = H.row >= 0 ? dropGhost(H.t, H.row, H.layer, o.alt || !snapRef.current, o.name, dropSteps) : null; dirty = true
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (ghost && lastOver) { // an effect is being dragged in: the wheel changes its length
        const before = ghost.e; dropSteps += e.deltaY < 0 ? 1 : -1; reGhost()
        if (ghost && ghost.e === before) dropSteps -= e.deltaY < 0 ? 1 : -1 // at a limit: do not bank steps
        return
      }
      if (e.ctrlKey || e.metaKey) {
        const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left - LABEL_W, tAt = (mx + view.scrollX) / view.pps
        view.pps = Math.min(2000, Math.max(2, view.pps * Math.exp(-e.deltaY * 0.0015))); view.scrollX = tAt * view.pps - mx
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) view.scrollX += e.shiftKey ? e.deltaY : e.deltaX
      else { const r = canvas.getBoundingClientRect(); if (e.clientY - r.top - RULER_H < pinH()) view.scrollP += e.deltaY; else view.scrollY += e.deltaY }
      dirty = true
    }
    const ctxMenu = (e: MouseEvent) => {
      e.preventDefault()
      const H = hit(e.clientX, e.clientY)
      if (H.px < LABEL_W) return
      if (H.fx && H.row >= 0 && !model.isTiming(H.row)) {
        if (!model.selected.has(H.fx.uid)) model.select(H.fx.uid)
        openMenuRef.current('effect', e.clientX, e.clientY, { row: H.row, layer: H.layer, ms: H.t, fx: H.fx }); return
      }
      openMenuRef.current('empty', e.clientX, e.clientY, { row: H.row, layer: H.layer, ms: Math.max(0, Math.min(dur, H.t)) })
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && drag) { drag = null; dirty = true } }
    const lc = labelCol.current
    canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointerleave', onLeave); canvas.addEventListener('contextmenu', ctxMenu)
    lc?.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', onKey)

    const inCanvas = (x: number, y: number) => { const r = canvas.getBoundingClientRect(); return x >= r.left + LABEL_W && x <= r.right && y >= r.top + RULER_H && y <= r.bottom }
    bus.current = {
      over: (x, y, alt0, name) => {
        if (!inCanvas(x, y) || !model.editable) { lastOver = null; if (ghost) { ghost = null; dirty = true } return }
        lastOver = { x, y, alt: alt0, name }; reGhost()
      },
      drop: (x, y, _a, name) => { const g = ghost; ghost = null; lastOver = null; dropSteps = 0; dirty = true; if (!g || !g.valid || !inCanvas(x, y)) return false; return !!model.add(g.row, g.layer, name, g.s, g.e) },
      leave: () => { ghost = null; lastOver = null; dropSteps = 0; dirty = true },
    }

    const msg = (m: string) => model.onMessage?.(m)
    const sel = () => [...model.selected].map(u => model.get(u)).filter((f): f is Fx => !!f)
    const clipOf = (cut: boolean) => {
      const fs = sel(); if (!fs.length) { msg('Select an effect first.'); return }
      model.clip = { cut, items: fs.map(f => ({ srcUid: f.uid, name: f.name, row: f.row, layer: f.layer, startMs: f.startMs, endMs: f.endMs })) }
      dirty = true; force(n => n + 1)
    }
    apiRef.current = {
      zoomBy: f => { const mid = (w - LABEL_W) / 2, tAt = (mid + view.scrollX) / view.pps; view.pps = Math.min(2000, Math.max(2, view.pps * f)); view.scrollX = tAt * view.pps - mid; dirty = true },
      fit,
      zoomTo: (s, e) => { view.pps = Math.min(2000, Math.max(2, ((w - LABEL_W) * 0.8) / Math.max(0.05, (e - s) / 1000))); view.scrollX = ((s + e) / 2000) * view.pps - (w - LABEL_W) / 2; dirty = true },
      copy: () => clipOf(false),
      cut: () => { if (model.editable) clipOf(true) },
      paste: at => {
        const clip = model.clip; if (!clip) { msg('Nothing to paste yet. Copy or cut an effect first.'); return }
        if (!model.editable) return
        const t0 = Math.min(...clip.items.map(i => i.startMs)), base = at ? at.ms : player.timeMs, one = clip.items.length === 1
        const place = clip.items.map(i => ({ srcUid: i.srcUid, row: at && one ? at.row : i.row, layer: at && one ? at.layer : i.layer, s: Math.max(0, base + (i.startMs - t0)), len: i.endMs - i.startMs }))
        if (clip.cut) {
          const ex = new Set(place.map(p => p.srcUid))
          if (!place.every(p => model.get(p.srcUid) && model.canPlace(p.row, p.layer, p.s, p.s + p.len, ex))) { msg("Can't paste there: it would overlap another effect on that row."); return }
          model.moveMany(place.map(p => ({ uid: p.srcUid, row: p.row, layer: p.layer, s: p.s, e: p.s + p.len }))); model.clip = null
        } else { const err = model.copyItems(place); if (err) msg(err) }
        dirty = true
      },
      duplicate: () => {
        const fs = sel(); if (!fs.length || !model.editable) return
        const err = model.copyItems(fs.map(f => ({ srcUid: f.uid, row: f.row, layer: f.layer, s: f.endMs }))); if (err) msg(err)
      },
      selectAllInRow: row => { model.selected.clear(); model.rows[row].layers.flat().forEach(f => model.selected.add(f.uid)); dirty = true; force(n => n + 1) },
      deleteRowEffects: row => model.remove_(model.rows[row].layers.flat().map(f => f.uid)),
      snapEdge: which => {
        const f = sel()[0]; if (!f || sel().length !== 1) return
        const m = model.nearestMark(which === 'start' ? f.startMs : f.endMs); if (m === null) { msg('Turn on a timing track first.'); return }
        const s = which === 'start' ? m : f.startMs, e = which === 'end' ? m : f.endMs
        if (e - s < frameMs - 1e-6 || !model.canPlace(f.row, f.layer, s, e, new Set([f.uid]))) { msg("Can't snap there: it would overlap a neighbour or become too short."); return }
        model.moveMany([{ uid: f.uid, row: f.row, layer: f.layer, s, e }])
      },
      nudgeEnd: dir => {
        if (!model.editable) return
        const items = sel().filter(f => !model.isTiming(f.row) && !f.locked).map(f => {
          const hi = model.gap(f.row, f.layer, f.endMs, new Set([f.uid])).hi
          return { uid: f.uid, row: f.row, layer: f.layer, s: f.startMs, e: stepEnd(f.startMs, f.endMs, dir, hi), was: f.endMs }
        }).filter(i => i.e !== i.was)
        if (!items.length) { if (sel().length) msg(dir > 0 ? "Can't make it longer: the next effect or the end of the song is in the way." : "Can't make it any shorter."); return }
        model.moveMany(items.map(({ was: _w, ...i }) => i))
      },
      stretchToGap: () => {
        const f = sel()[0]; if (!f || sel().length !== 1) return
        const ex = new Set([f.uid]), lo = model.gap(f.row, f.layer, f.startMs, ex).lo, hi = model.gap(f.row, f.layer, f.endMs, ex).hi
        model.moveMany([{ uid: f.uid, row: f.row, layer: f.layer, s: lo, e: hi }])
      },
      addSelectedHere: (row, layer, ms) => {
        const name = paletteRef.current; if (!name) return
        const g = dropGhost(ms, row, layer, !snapRef.current, name)
        if (g.valid) model.add(g.row, g.layer, name, g.s, g.e); else msg("Can't add it there: that spot is taken.")
      },
      activeRow: () => activeRowRef.current,
      hideActiveRow: () => { const r = activeRowRef.current; if (r < 0) return; const R = model.rows[r]; if (R.type === 'timing') ui.toggleTrackHidden(R.name, true); else ui.toggleRowHidden(R.name, true) },
      openMenuAtCursor: () => {
        const r = canvas.getBoundingClientRect(), hv = hover ?? { x: LABEL_W + 40, y: RULER_H + 40 }, H = hit(hv.x + r.left, hv.y + r.top)
        const f = sel()[0]
        if (f) { const yy = yOf(f.row, f.layer); if (yy !== null) { openMenuRef.current('effect', tx(f.startMs) + r.left + 10, yy + r.top + 20, { row: f.row, layer: f.layer, ms: f.startMs, fx: f }); return } }
        openMenuRef.current('empty', hv.x + r.left, hv.y + r.top, { row: H.row, layer: H.layer, ms: H.t })
      },
    }

    ;(window as unknown as Record<string, unknown>).__xlTimeline = {
      pos: (row: number, layer: number, ms: number) => {
        ensureLayout(); const r = canvas.getBoundingClientRect(), t = lay!.tops[row]?.[layer]
        // test hook: scroll the row into view first so the returned point can be clicked
        if (t !== undefined && t >= lay!.P) {
          const y = scr(t), top = RULER_H + pinH()
          const hh = Math.min(h, r.height); if (y < top || y + LAYER_H > hh) { view.scrollY = Math.max(0, Math.min(t - lay!.P - 8, Math.max(0, lay!.total - lay!.P - (hh - top)))); dirty = true }
        }
        const yy = scr(t ?? 0) + (model.rows[row].type === 'timing' ? TIMING_H : LAYER_H) / 2
        return { x: r.left + tx(ms), y: r.top + yy }
      },
      ensureVisible: (row: number) => { ensureLayout(); const t = lay!.rowTop[row] ?? 0; if (t < lay!.P) view.scrollP = Math.max(0, t - 20); else view.scrollY = Math.max(0, t - lay!.P - 40); dirty = true },
      setZoom: (pps: number, scrollMs = 0) => { view.pps = pps; view.scrollX = (scrollMs / 1000) * pps; dirty = true },
      view: () => ({ pps: view.pps, scrollX: view.scrollX, scrollY: view.scrollY, labelW: LABEL_W, rulerH: RULER_H, w, h }),
      hover: () => hover ? { x: hover.x, ms: timeAtPx(hover.x), text: fmtMs(timeAtPx(hover.x)) } : null,
      ghost: () => ghost,
      rulerStep: () => stepFor(view.pps),
      audioRect: () => { ensureLayout(); return lay!.audioTop < 0 ? null : { x: LABEL_W, y: scr(lay!.audioTop), w: w - LABEL_W, h: lay!.audioH } },
      layout: () => { ensureLayout(); return { lines: lay!.lines.length, total: lay!.total } },
      handlePos: (uid: number, which: 'in' | 'out') => { const f = model.get(uid)!; ensureLayout(); const r = canvas.getBoundingClientRect(), p = handlePos(f)[which]; return { x: r.left + p[0], y: r.top + p[1] } },
      timeToX: (ms: number) => canvas.getBoundingClientRect().left + tx(ms),
    }
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); unsubs.forEach(u => u()); wave.onChange = prevWave
      canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointerleave', onLeave); canvas.removeEventListener('contextmenu', ctxMenu)
      lc?.removeEventListener('wheel', wheel); window.removeEventListener('keydown', onKey); bus.current = {}
    }
  }, [player, model, ui, wave, audioName, bus, paletteRef, snapRef, apiRef])

  const openRowMenu = (e: React.MouseEvent, l: LabelRow) => {
    e.preventDefault(); setActiveRow(l.row)
    openMenuRef.current(model.rows[l.row].type === 'timing' ? 'timing' : 'model', e.clientX, e.clientY, { row: l.row, layer: l.layer, ms: 0 })
  }
  const P = labels.filter(l => l.pin).reduce((m, l) => Math.max(m, l.top + l.h), 0)
  const renderLabel = (l: LabelRow) => {
            if (l.kind === 'audio') return (
              <div key={l.key} className="lrow audio" style={{ top: l.top - (l.pin ? 0 : P), height: l.h }}>
                <UiIcon name="Audio" size={16} /><span className="nm" title={audioName}>{audioName || 'Audio'}</span>
                <button className="eye" title="Hide the audio row" aria-label="Hide the audio row" onClick={() => ui.setAudioHidden(true)}><UiIcon name="Show or hide" size={14} /></button>
              </div>)
            const R = model.rows[l.row]
            if (!R) return null
            if (l.kind === 'sub') return <div key={l.key} className={'lrow sub' + (ui.isOn(R.name) ? '' : ' dim')} style={{ top: l.top - (l.pin ? 0 : P), height: l.h, paddingLeft: 10 + l.indent }}><span className="nm">{l.name}</span></div>
            if (R.type === 'timing') {
              const on = ui.isOn(R.name)
              return (
                <div key={l.key} className={'lrow timing' + (on ? ' on' : ' dim') + (activeRow === l.row ? ' active' : '')} style={{ top: l.top - (l.pin ? 0 : P), height: l.h, ['--tc' as string]: ui.colorOf(R.name) }} onContextMenu={e => openRowMenu(e, l)} data-track={R.name}>
                  <label className="tname" htmlFor={'tc-' + l.row} title="Turn this track on or off (guide lines and snapping)"><UiIcon name="Timing track" size={14} /><span className="nm">{R.name || '(unnamed)'}</span></label>
                  {l.kind === 'lyric' && <button className="chev" title="Show or hide words and mouth shapes" aria-label="Show or hide words and mouth shapes" onClick={() => ui.toggleLyricCollapsed(R.name)}>{l.collapsed ? '▸' : '▾'}</button>}
                  <button className="eye" title="Hide this row" aria-label={`Hide ${R.name}`} onClick={() => ui.toggleTrackHidden(R.name, true)}><UiIcon name="Show or hide" size={14} /></button>
                  <span className="tcheck"><input id={'tc-' + l.row} type="checkbox" checked={on} onChange={() => ui.toggleOn(R.name)} aria-label={`${R.name}: guide lines and snapping`} /><label htmlFor={'tc-' + l.row} className="box" aria-hidden /></span>
                </div>)
            }
            const ic = R.type === 'submodel' ? 'Submodel' : R.type === 'strand' ? 'Strand' : R.type === 'group' ? 'Group' : 'Model'
            return (
              <div key={l.key} className={'lrow model' + (activeRow === l.row ? ' active' : '')} style={{ top: l.top - (l.pin ? 0 : P), height: l.h, paddingLeft: 10 + l.indent }} onContextMenu={e => openRowMenu(e, l)}
                onPointerDown={() => setActiveRow(l.row)} data-row={R.name}>
                <UiIcon name={ic} size={13} className="rico" /><span className="nm" title={R.name}>{R.name || '(unnamed)'}</span>
                {l.hasChildren && <button className="chev" aria-label={l.collapsed ? 'Expand' : 'Collapse'} onClick={() => ui.toggleGroupCollapsed(R.name)}>{l.collapsed ? '▸' : '▾'}</button>}
                <button className="eye" title="Hide this row (H)" aria-label={`Hide ${R.name}`} onClick={() => ui.toggleRowHidden(R.name, true)}><UiIcon name="Show or hide" size={14} /></button>
              </div>)
  }
  return (
    <div className="timeline" ref={wrap}>
      <canvas ref={cv} />
      <div className="labelcol" ref={labelCol}>
        <div className="pinbox"><div className="labelinner" ref={pinInner}>{labels.filter(l => l.pin).map(renderLabel)}</div></div>
        <div className="scrollbox"><div className="labelinner" ref={labelInner}>{labels.filter(l => !l.pin).map(renderLabel)}</div></div>
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} label={menu.label} onClose={() => setMenu(null)} />}
    </div>
  )
}
