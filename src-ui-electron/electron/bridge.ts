// The ONLY module that touches the native addon. Main process only.
import path from 'node:path'
import fs from 'node:fs'
import type { SequenceInfo, PreviewNodes, TimelineElement, TimelineEffect, Capabilities, EffectControl, EffectValues } from '../src/shared/types'

/** Shape expected from the addon. Optional members are the "target contract"; absent in older snapshots. */
interface Addon {
  loadShow(dir: string): string[] | null
  openSequence(path: string): boolean | { durationMs: number; frameMs: number; frames: number; channels: number; mediaFile: string } | null
  render(timeoutMs: number): boolean
  renderAsync?(): Promise<boolean>
  info(): { channels: number; frames: number; frameMs: number }
  getFrame(n: number): ArrayBuffer
  getPreviews?(): string[]
  getPreviewNodes?(name?: string): {
    count: number; positions: Float32Array; channels: Uint32Array; channelsPerNode: Uint8Array
    rgbOffsets?: Uint8Array; modelIndex: Uint16Array | Uint32Array; models: string[]; pixelSizes?: number[]; depths?: Float32Array
    bounds: { minX: number; minY: number; maxX: number; maxY: number }
  }
  getSequenceElements?(): TimelineElement[]
  getEffectNames?(): string[]
  addEffect?(el: string, layer: number, name: string, s: number, e: number): TimelineEffect | null
  moveEffect?(id: number, el: string, layer: number, s: number, e: number): boolean
  deleteEffect?(id: number): boolean
  setEffectFades?(id: number, fadeInMs: number, fadeOutMs: number): { fadeInMs: number; fadeOutMs: number } | null
  copyEffect?(id: number, el: string, layer: number, startMs: number): TimelineEffect | null
  getEffectControls?(name: string): EffectControl[]
  getEffectValues?(id: number): EffectValues | null
  setEffectSetting?(id: number, key: string, value: string): boolean
  setEffectPalette?(id: number, slot: number, p: { color?: string; enabled?: boolean }): boolean
  isDirty?(): boolean
  saveSequence?(): boolean
  close(): void
}

let addon: Addon | null = null
let cur: SequenceInfo | null = null
let curPath = ''

export function loadAddon(nativeDir: string): void {
  if (addon) return
  const file = path.join(nativeDir, 'xlights_node.node')
  if (!fs.existsSync(file)) throw new Error(`Native addon not found: ${file} (run npm run sync-native)`)
  // DLLs beside the .node are found via the altered DLL search path Node uses on Windows.
  process.env.PATH = nativeDir + path.delimiter + (process.env.PATH ?? '')
  addon = require(file) as Addon
}
const A = (): Addon => { if (!addon) throw new Error('addon not loaded'); return addon }

export function capabilities(): Capabilities {
  const a = A()
  return { renderAsync: typeof a.renderAsync === 'function', previewNodes: typeof a.getPreviewNodes === 'function', previews: typeof a.getPreviews === 'function', edit: editMode(), sequenceElements: typeof a.getSequenceElements === 'function' }
}

export function loadShow(dir: string): string[] {
  const m = A().loadShow(dir)
  if (!m) throw new Error('loadShow failed for ' + dir)
  return m
}

function xsqMediaFile(xsq: string): string {
  try {
    const head = fs.readFileSync(xsq, 'utf8').slice(0, 8192)
    return /<mediaFile>([^<]*)<\/mediaFile>/.exec(head)?.[1]?.trim() ?? ''
  } catch { return '' }
}

export function openSequence(xsq: string, showDir: string): SequenceInfo {
  const a = A()
  const r = a.openSequence(xsq)
  if (!r) throw new Error('openSequence failed: ' + xsq)
  const inf = a.info()
  let media = typeof r === 'object' ? r.mediaFile : ''
  if (!media) media = xsqMediaFile(xsq)
  if (media && !fs.existsSync(media)) {
    // try relocating by basename next to the show / sequence
    const base = path.basename(media.replace(/\\/g, '/'))
    for (const d of [path.dirname(xsq), showDir, path.join(showDir, 'Media'), path.join(showDir, 'Sequences')]) {
      const c = path.join(d, base); if (fs.existsSync(c)) { media = c; break }
    }
    if (!fs.existsSync(media)) media = ''
  }
  mockEls = null; mockDirty = false; curPath = xsq
  cur = {
    durationMs: typeof r === 'object' ? r.durationMs : inf.frames * inf.frameMs,
    frameMs: inf.frameMs, frames: inf.frames, channels: inf.channels, mediaFile: media,
  }
  return cur
}

export async function render(): Promise<boolean> {
  const a = A()
  if (a.renderAsync) return a.renderAsync()
  // Fallback: blocking render on the main thread. Yield once so the "Rendering…" state paints.
  await new Promise(r => setTimeout(r, 50))
  const ok = a.render(600000)
  cur = { ...(cur as SequenceInfo), ...a.info() }
  return ok
}

export function getSequenceInfo(): SequenceInfo { if (!cur) throw new Error('no sequence'); return cur }

/** Concatenated frames [start, start+count) clamped to range. */
export function getFrames(start: number, count: number): Uint8Array {
  const a = A(); const info = getSequenceInfo()
  const end = Math.min(info.frames, start + count)
  const n = Math.max(0, end - start)
  const out = new Uint8Array(n * info.channels)
  for (let i = 0; i < n; i++) out.set(new Uint8Array(a.getFrame(start + i)), i * info.channels)
  return out
}

export function getSequenceElements(): TimelineElement[] | null {
  const a = A()
  if (editMode() === 'mock') {
    if (!mockEls) {
      const base = a.getSequenceElements ? a.getSequenceElements() : mockElements()
      mockEls = JSON.parse(JSON.stringify(base)) as TimelineElement[]
      for (const e of mockEls) for (const l of e.layers) for (const f of l) { f.id = mockNextId++; mockDecorate(f) }
      if (mockEls.length > 1 && !mockEls.some(e => e.singleColor)) mockEls[1].singleColor = '#ff3030'
    }
    return mockEls
  }
  if (a.getSequenceElements) return a.getSequenceElements()
  if (process.env.XL_MOCK_TIMELINE) return mockElements() // test-only: exercises the timeline canvas without addon support
  return null
}

/** Mock-mode values for the Task 7 fields so the UI can be exercised without the addon support. */
function mockDecorate(f: TimelineEffect) {
  f.locked ??= false; f.renderDisabled ??= false
  if (f.preview) return
  const pal = ['#ff0000', '#00ff00', '#0000ff']
  if (f.name === 'On') f.preview = { kind: 'ramp', color: '#ffffff', startPct: 100, endPct: 100 }
  else if (f.name === 'Twinkle') f.preview = { kind: 'ramp', color: '#ffd24a', startPct: 100, endPct: 60 }
  else if (f.name === 'Color Wash') f.preview = { kind: 'gradient', colors: pal }
  else if (f.name === 'Morph' || f.name === 'Fan' || f.name === 'Galaxy') f.preview = { kind: 'headTail', headPct: 20, headColors: pal.slice(0, 2), tailColors: pal }
  else if (f.name === 'Shockwave') f.preview = { kind: 'bands', colors: pal, spans: [[0, 0.5], [0.5, 1]] }
  else if (f.name === 'Servo') f.preview = { kind: 'line', color: '#ffff00', points: [[0, 0], [1, 1]] }
}
function mockElements(): TimelineElement[] {
  const dur = getSequenceInfo().durationMs, names = ['Bars', 'Color Wash', 'Twinkle', 'Spirals', 'Shockwave', 'On']
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return Array.from({ length: 40 }, (_, i) => ({
    name: i === 0 ? 'Beats' : 'Model ' + i, type: i === 0 ? 'timing' : 'model',
    layers: Array.from({ length: 1 + (i % 3 === 0 ? 1 : 0) }, () => {
      const out = []; let t = rnd() * 3000
      while (t < dur) { const l = 400 + rnd() * 6000; out.push({ id: 0, name: names[Math.floor(rnd() * names.length)], startMs: t, endMs: Math.min(dur, t + l) }); t += l + rnd() * 2000 }
      return out
    }),
  }))
}

export function getPreviews(): string[] | null {
  const a = A()
  if (!a.getPreviews) return null
  const l = a.getPreviews()
  return l.length ? l : null
}

export function getPreviewNodes(name?: string): PreviewNodes | null {
  const a = A()
  if (a.getPreviewNodes) {
    const p = a.getPreviewNodes(name)
    return p ? { ...p, placeholder: false } : null
  }
  return placeholderNodes(getSequenceInfo().channels)
}

/** Placeholder: lay the RGB triplets out in a grid so playback is exercised without real model geometry. */
function placeholderNodes(channels: number): PreviewNodes {
  const count = Math.floor(channels / 3)
  const cols = Math.ceil(Math.sqrt(count * 1.78))
  const rows = Math.ceil(count / cols)
  const positions = new Float32Array(count * 2)
  const ch = new Uint32Array(count), cpn = new Uint8Array(count).fill(3), mi = new Uint16Array(count)
  for (let i = 0; i < count; i++) {
    positions[i * 2] = i % cols
    positions[i * 2 + 1] = rows - 1 - Math.floor(i / cols)
    ch[i] = i * 3
  }
  return { count, positions, channels: ch, channelsPerNode: cpn, modelIndex: mi, models: ['placeholder'],
    bounds: { minX: 0, minY: 0, maxX: cols - 1, maxY: rows - 1 }, placeholder: true }
}

// ---- editing: real addon calls, or an in-memory mock (XL_MOCK_EDIT=1) when the addon lacks them ----
let mockEls: TimelineElement[] | null = null
let mockNextId = 1
let mockDirty = false
export function editMode(): 'real' | 'mock' | 'none' {
  const a = addon
  if (a && a.addEffect && a.moveEffect && a.deleteEffect && !process.env.XL_MOCK_EDIT) return 'real'
  return process.env.XL_MOCK_EDIT ? 'mock' : 'none'
}
const MOCK_NAMES = ['Bars','Butterfly','Candle','Circles','Color Wash','Curtain','DMX','Duplicate','Faces','Fan','Fill','Fire','Fireworks','Galaxy','Garlands','Glediator','Kaleidoscope','Life','Lightning','Lines','Liquid','Marquee','Meteors','Morph','Music','Off','On','Piano','Pictures','Pinwheel','Plasma','Ripple','Servo','Shader','Shape','Shimmer','Shockwave','Single Strand','Sketch','Snowflakes','Snowstorm','Spirals','Spirograph','State','Strobe','Tendril','Text','Tree','Twinkle','VU Meter','Video','Warp','Wave']
export function getEffectNames(): string[] {
  const a = A()
  return editMode() === 'real' && a.getEffectNames ? a.getEffectNames() : MOCK_NAMES
}
function mockFind(el: string, layer: number) { return mockEls?.find(e => e.name === el)?.layers[layer] ?? null }
function mockOverlap(l: TimelineEffect[], s: number, e: number, ignore?: number) { return l.some(f => f.id !== ignore && s < f.endMs && e > f.startMs) }
export function addEffect(el: string, layer: number, name: string, s: number, e: number): TimelineEffect | null {
  if (editMode() === 'real') return A().addEffect!(el, layer, name, s, e)
  const l = mockFind(el, layer)
  if (!l || e <= s || s < 0 || mockOverlap(l, s, e)) return null
  const fx: TimelineEffect = { id: mockNextId++, name, startMs: s, endMs: e }; mockDecorate(fx); l.push(fx); l.sort((x, y) => x.startMs - y.startMs); mockDirty = true
  return fx
}
export function moveEffect(id: number, el: string, layer: number, s: number, e: number): boolean {
  if (editMode() === 'real') return A().moveEffect!(id, el, layer, s, e)
  if (!mockEls) return false
  let fx: TimelineEffect | undefined
  for (const r of mockEls) for (const l of r.layers) { const i = l.findIndex(f => f.id === id); if (i >= 0) { fx = l[i]; var from = l; var idx = i } }
  const to = mockFind(el, layer)
  if (!fx || !to || e <= s || s < 0 || mockOverlap(to, s, e, id)) return false
  from!.splice(idx!, 1); fx.startMs = s; fx.endMs = e; mockClampFades(fx, fx.fadeInMs ?? 0, fx.fadeOutMs ?? 0); to.push(fx); to.sort((x, y) => x.startMs - y.startMs); mockDirty = true
  return true
}
export function deleteEffect(id: number): boolean {
  if (editMode() === 'real') return A().deleteEffect!(id)
  if (!mockEls) return false
  for (const r of mockEls) for (const l of r.layers) { const i = l.findIndex(f => f.id === id); if (i >= 0) { l.splice(i, 1); mockDirty = true; return true } }
  return false
}
export function copyEffect(id: number, el: string, layer: number, startMs: number): TimelineEffect | null {
  if (editMode() === 'real') return A().copyEffect ? A().copyEffect!(id, el, layer, startMs) : null
  if (!mockEls) return null
  let src: TimelineEffect | undefined
  for (const r of mockEls) for (const l of r.layers) { const f = l.find(f => f.id === id); if (f) src = f }
  const to = mockFind(el, layer)
  if (!src || !to) return null
  const len = src.endMs - src.startMs
  if (startMs < 0 || mockOverlap(to, startMs, startMs + len)) return null
  const fx: TimelineEffect = { id: mockNextId++, name: src.name, startMs, endMs: startMs + len, fadeInMs: src.fadeInMs ?? 0, fadeOutMs: src.fadeOutMs ?? 0 }; to.push(fx); to.sort((x, y) => x.startMs - y.startMs); mockDirty = true
  return fx
}
function mockClampFades(fx: TimelineEffect, i: number, o: number) {
  const f = getSequenceInfo().frameMs || 50, len = fx.endMs - fx.startMs
  i = Math.min(len, Math.max(0, Math.round(i / f) * f)); o = Math.min(len - i, Math.max(0, Math.round(o / f) * f))
  fx.fadeInMs = i; fx.fadeOutMs = o
}
export function setEffectFades(id: number, fadeInMs: number, fadeOutMs: number): { fadeInMs: number; fadeOutMs: number } | null {
  if (editMode() === 'real') return A().setEffectFades ? A().setEffectFades!(id, fadeInMs, fadeOutMs) : null
  if (!mockEls) return null
  for (const r of mockEls) for (const l of r.layers) { const fx = l.find(f => f.id === id); if (fx) { mockClampFades(fx, fadeInMs, fadeOutMs); mockDirty = true; return { fadeInMs: fx.fadeInMs!, fadeOutMs: fx.fadeOutMs! } } }
  return null
}
// Settings editing: real addon only (the mock has no effect metadata).
export function getEffectControls(name: string): EffectControl[] { return editMode() === 'real' && A().getEffectControls ? A().getEffectControls!(name) : [] }
export function getEffectValues(id: number): EffectValues | null { return editMode() === 'real' && A().getEffectValues ? A().getEffectValues!(id) : null }
export function setEffectSetting(id: number, key: string, value: string): boolean { return editMode() === 'real' && A().setEffectSetting ? A().setEffectSetting!(id, key, String(value)) : false }
export function setEffectPalette(id: number, slot: number, p: { color?: string; enabled?: boolean }): boolean { return editMode() === 'real' && A().setEffectPalette ? A().setEffectPalette!(id, slot, p) : false }
export function isDirty(): boolean {
  if (editMode() === 'real') return A().isDirty ? A().isDirty!() : false
  return mockDirty
}
export function saveSequence(): boolean {
  if (editMode() === 'real') return A().saveSequence ? A().saveSequence!() : false
  mockDirty = false; return true // mock never writes files
}

/** Best-effort explanation after saveSequence() returned false. */
export function diagnoseSave(): string {
  if (!curPath) return 'No sequence is open.'
  try { fs.accessSync(curPath, fs.constants.W_OK) } catch { return `Could not save: the file is read-only (${path.basename(curPath)}). Clear the read-only attribute or save a copy elsewhere.` }
  try { fs.closeSync(fs.openSync(curPath, 'r+')) } catch { return `Could not save: ${path.basename(curPath)} is in use by another program.` }
  try { fs.accessSync(path.dirname(curPath), fs.constants.W_OK) } catch { return 'Could not save: the sequence folder is not writable.' }
  return `Could not save ${path.basename(curPath)}. The file was left unchanged.`
}

export function closeSequence(): void { try { addon?.close() } catch { /* ignore */ } }
