// Moving a docked panel by its header. Pointer based (no HTML5 drag and drop), and nothing re-renders while the
// pointer moves: the ghost and the drop bar are two plain elements moved with a transform once per frame.
import { PANEL_TITLES, type BandId } from '../shared/types'

const NAME: Record<BandId, string> = { ...PANEL_TITLES, preview: 'House preview' }

/** Puts the reordered shown panels back into the slots they held in the full order (hidden panels keep their place). */
export function mergeOrder(full: BandId[], shown: BandId[]): BandId[] {
  const set = new Set(shown); let i = 0
  return full.map(id => (set.has(id) ? shown[i++] : id))
}

/** Where a pointer at `p` would insert among items with the given [start, end] spans: 0..n. */
export function slotAt(spans: [number, number][], p: number): number {
  let n = 0
  for (const [a, b] of spans) if (p > (a + b) / 2) n++
  return n
}

/** onPointerDown of a drop zone (data-dropzone="x" | "y") whose children carry data-drag-id and hold a [data-drag-handle]. */
export function panelDragStart(e: React.PointerEvent<HTMLElement>, onOrder: (shown: BandId[]) => void) {
  if (e.button !== 0) return
  const t = e.target as HTMLElement
  if (t.closest('button, select, input, a')) return
  const zone = e.currentTarget
  const src = t.closest('[data-drag-handle]')?.closest<HTMLElement>('[data-drag-id]')
  if (!src || src.parentElement !== zone) return
  const items = [...zone.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !!c.dataset.dragId)
  if (items.length < 2) return
  const vertical = zone.dataset.dropzone === 'y'
  const ids = items.map(c => c.dataset.dragId as BandId), from = items.indexOf(src)
  const x0 = e.clientX, y0 = e.clientY
  let live: { ghost: HTMLElement; mark: HTMLElement; dest: HTMLElement; spans: [number, number][]; zr: DOMRect } | null = null
  let slot = -1, x = x0, y = y0, raf = 0

  const begin = () => {
    const zr = zone.getBoundingClientRect()
    const spans = items.map(c => { const r = c.getBoundingClientRect(); return (vertical ? [r.top, r.bottom] : [r.left, r.right]) as [number, number] })
    const ghost = document.createElement('div'); ghost.className = 'panelghost'
    const b = document.createElement('b'); b.textContent = NAME[ids[from]]
    const dest = document.createElement('span'); ghost.append(b, dest)
    const mark = document.createElement('div'); mark.className = 'dropmark'; mark.dataset.testid = 'dropmark'
    mark.style.width = vertical ? zr.width + 'px' : '4px'; mark.style.height = vertical ? '4px' : zr.height + 'px'
    document.body.append(mark, ghost); document.body.classList.add('panelmove'); src.classList.add('dragsrc')
    live = { ghost, mark, dest, spans, zr }
  }
  const frame = () => {
    raf = 0
    if (!live) return
    const { ghost, mark, dest, spans, zr } = live
    ghost.style.transform = `translate(${x + 14}px, ${y + 16}px)`
    const away = vertical ? (x < zr.left - 80 || x > zr.right + 80) : (y < zr.top - 80 || y > zr.bottom + 80)
    const s = away ? -1 : slotAt(spans, vertical ? y : x)
    if (s === slot) return
    slot = s
    const same = s < 0 || s === from || s === from + 1
    mark.style.display = s < 0 ? 'none' : ''
    mark.classList.toggle('same', same); ghost.classList.toggle('same', same)
    dest.textContent = s < 0 ? 'Let go to leave it where it is' : same ? 'Stays where it is'
      : s < ids.length ? `Drop to place before ${NAME[ids[s]]}` : `Drop to place after ${NAME[ids[s - 1]]}`
    if (s < 0) return
    const at = s === 0 ? spans[0][0] : s === spans.length ? spans[s - 1][1] - 4 : (spans[s - 1][1] + spans[s][0]) / 2 - 2
    mark.style.transform = vertical ? `translate(${zr.left}px, ${at}px)` : `translate(${at}px, ${zr.top}px)`
  }
  const move = (ev: PointerEvent) => {
    x = ev.clientX; y = ev.clientY
    if (!live) { if (Math.hypot(x - x0, y - y0) <= 5) return; begin() }
    if (!raf) raf = requestAnimationFrame(frame)
  }
  const end = (commit: boolean) => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', key)
    if (raf) cancelAnimationFrame(raf)
    if (!live) return
    frame() // the slot under the final pointer position
    live.ghost.remove(); live.mark.remove(); live = null
    document.body.classList.remove('panelmove'); src.classList.remove('dragsrc')
    if (!commit || slot < 0 || slot === from || slot === from + 1) return
    const next = ids.filter((_, i) => i !== from)
    next.splice(slot > from ? slot - 1 : slot, 0, ids[from])
    onOrder(next)
  }
  const up = () => end(true)
  const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') end(false) }
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', key)
}
