// The ONLY module that touches the native addon. Main process only.
import path from 'node:path'
import fs from 'node:fs'
import type { SequenceInfo, PreviewNodes, TimelineElement, Capabilities } from '../src/shared/types'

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
    rgbOffsets?: Uint8Array; modelIndex: Uint16Array | Uint32Array; models: string[]
    bounds: { minX: number; minY: number; maxX: number; maxY: number }
  }
  getSequenceElements?(): TimelineElement[]
  close(): void
}

let addon: Addon | null = null
let cur: SequenceInfo | null = null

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
  return { renderAsync: typeof a.renderAsync === 'function', previewNodes: typeof a.getPreviewNodes === 'function', previews: typeof a.getPreviews === 'function', sequenceElements: typeof a.getSequenceElements === 'function' }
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
  if (a.getSequenceElements) return a.getSequenceElements()
  if (process.env.XL_MOCK_TIMELINE) return mockElements() // test-only: exercises the timeline canvas without addon support
  return null
}

function mockElements(): TimelineElement[] {
  const dur = getSequenceInfo().durationMs, names = ['Bars', 'Color Wash', 'Twinkle', 'Spirals', 'Shockwave', 'On']
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  return Array.from({ length: 40 }, (_, i) => ({
    name: i === 0 ? 'Beats' : 'Model ' + i, type: i === 0 ? 'timing' : 'model',
    layers: Array.from({ length: 1 + (i % 3 === 0 ? 1 : 0) }, () => {
      const out = []; let t = rnd() * 3000
      while (t < dur) { const l = 400 + rnd() * 6000; out.push({ name: names[Math.floor(rnd() * names.length)], startMs: t, endMs: Math.min(dur, t + l) }); t += l + rnd() * 2000 }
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

export function closeSequence(): void { try { addon?.close() } catch { /* ignore */ } }
