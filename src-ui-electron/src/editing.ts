import type { TimelineElement, TimelineEffect, EffectPreview } from './shared/types'

export interface Fx {
  uid: number; id: number; name: string; startMs: number; endMs: number; row: number; layer: number
  fadeInMs: number; fadeOutMs: number; locked: boolean; renderDisabled: boolean
  inTransition?: string; outTransition?: string; preview?: EffectPreview
}
export interface Row { name: string; type: string; layers: Fx[][]; top: number; height: number; singleColor?: string }
export const LAYER_H = 32
/** The engine-supplied extras of an effect (fades, locks, transitions, preview). */
function extras(f: Partial<TimelineEffect>) {
  return { fadeInMs: f.fadeInMs ?? 0, fadeOutMs: f.fadeOutMs ?? 0, locked: !!f.locked, renderDisabled: !!f.renderDisabled, inTransition: f.inTransition, outTransition: f.outTransition, preview: f.preview }
}

type Op =
  | { k: 'add'; fx: Fx }
  | { k: 'copy'; fx: Fx; srcUid: number }
  | { k: 'fade'; uid: number; inMs: number; outMs: number }
  | { k: 'del'; uid: number }
  | { k: 'move'; uid: number; row: number; layer: number; s: number; e: number }
interface Entry { undo: Op[]; redo: Op[] }
export interface MoveItem { uid: number; row: number; layer: number; s: number; e: number }

/** Timeline data + optimistic editing with undo/redo. Lives outside React; the canvas reads it directly. */
export class EditModel {
  rows: Row[] = []
  total = 0
  version = 0
  selected = new Set<number>()
  dirty = false
  busy = 0                 // pending server ops
  lastError = ''
  editable: boolean
  timingPts: number[] = []
  guides = new Set<string>()           // timing tracks that are switched on: their marks are snap targets
  onMessage: ((m: string) => void) | null = null
  clip: { items: { srcUid: number; name: string; row: number; layer: number; startMs: number; endMs: number }[]; cut: boolean } | null = null
  private nextUid = 1
  private byUid = new Map<number, Fx>()
  private undoStack: Entry[] = []
  private redoStack: Entry[] = []
  private chain: Promise<unknown> = Promise.resolve()
  private listeners = new Set<() => void>()
  private rerenderTimer: ReturnType<typeof setTimeout> | undefined
  edits = 0
  constructor(els: TimelineElement[], editable: boolean, private minLen: number, private durationMs: number,
              private onNeedRender: () => void) {
    this.editable = editable
    this.load(els)
  }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private emit() { this.version++; this.listeners.forEach(f => f()) }

  load(els: TimelineElement[]) {
    this.byUid.clear(); this.selected.clear(); this.rows = []; let top = 0
    els.forEach((e, ri) => {
      const layers = (e.layers.length ? e.layers : [[]]).map((l, li) => l.map(f => {
        const fx: Fx = { uid: this.nextUid++, id: f.id, name: f.name, startMs: f.startMs, endMs: f.endMs, row: ri, layer: li, ...extras(f) }
        this.byUid.set(fx.uid, fx); return fx
      }).sort((a, b) => a.startMs - b.startMs))
      const height = layers.length * LAYER_H
      this.rows.push({ name: e.name, type: e.type, layers, top, height, singleColor: e.singleColor }); top += height
    })
    this.total = top
    this.refreshTiming(); this.emit()
  }

  private refreshTiming() {
    const s = new Set<number>()
    for (const r of this.rows) if (r.type === 'timing' && this.guides.has(r.name)) for (const l of r.layers) for (const f of l) { s.add(f.startMs); s.add(f.endMs) }
    this.timingPts = [...s].sort((a, b) => a - b)
  }

  setGuides(names: Set<string>) { this.guides = names; this.refreshTiming(); this.emit() }
  /** Closest mark among the tracks that are on, or null. */
  nearestMark(t: number): number | null {
    let best: number | null = null, bd = Infinity
    for (const p of this.timingPts) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p } }
    return best
  }
  get(uid: number) { return this.byUid.get(uid) }
  get canUndo() { return this.undoStack.length > 0 }
  get canRedo() { return this.redoStack.length > 0 }
  isTiming(row: number) { return this.rows[row]?.type === 'timing' }

  /** Free-space query for a time t in one layer, ignoring `exclude`. blocked = t is inside an effect. */
  gap(row: number, layer: number, t: number, exclude?: Set<number>) {
    let lo = 0, hi = this.durationMs, blocked = false
    for (const f of this.rows[row].layers[layer]) {
      if (exclude?.has(f.uid)) continue
      if (f.startMs < t && t < f.endMs) blocked = true
      if (f.endMs <= t && f.endMs > lo) lo = f.endMs
      if (f.startMs >= t && f.startMs < hi) hi = f.startMs
    }
    return { lo, hi, blocked }
  }
  canPlace(row: number, layer: number, s: number, e: number, exclude?: Set<number>, extra?: Fx[]) {
    if (e - s < this.minLen - 1e-6 || s < 0 || e > this.durationMs + 1e-6) return false
    if (this.rows[row].type === 'timing') return false
    for (const f of this.rows[row].layers[layer]) if (!exclude?.has(f.uid) && s < f.endMs && e > f.startMs) return false
    if (extra) for (const f of extra) if (f.row === row && f.layer === layer && s < f.endMs && e > f.startMs) return false
    return true
  }

  // ---- selection ----
  select(uid: number | null, mode: 'set' | 'toggle' = 'set') {
    if (uid === null) this.selected.clear()
    else if (mode === 'toggle') { if (!this.selected.delete(uid)) this.selected.add(uid) }
    else { this.selected.clear(); this.selected.add(uid) }
    this.emit()
  }

  // ---- primitive ops: optimistic local change + queued server call ----
  private insert(fx: Fx) {
    const l = this.rows[fx.row].layers[fx.layer]; l.push(fx); l.sort((a, b) => a.startMs - b.startMs); this.byUid.set(fx.uid, fx)
  }
  private remove(fx: Fx) {
    const l = this.rows[fx.row].layers[fx.layer]; const i = l.indexOf(fx); if (i >= 0) l.splice(i, 1)
  }
  private apply(op: Op) {
    if (op.k === 'add') {
      const fx = { ...op.fx, id: -1 }; this.insert(fx)
      const row = this.rows[fx.row].name
      this.enqueue(async () => {
        const r = await window.xl.addEffect(row, fx.layer, fx.name, fx.startMs, fx.endMs)
        if (!r) throw new Error('add refused'); fx.id = r.id; Object.assign(fx, extras(r))
      })
    } else if (op.k === 'copy') {
      const fx = { ...op.fx, id: -1 }; this.insert(fx)
      const row = this.rows[fx.row].name, src = this.byUid.get(op.srcUid)
      this.enqueue(async () => {
        const r = src && src.id >= 0 ? await window.xl.copyEffect(src.id, row, fx.layer, fx.startMs) : await window.xl.addEffect(row, fx.layer, fx.name, fx.startMs, fx.endMs)
        if (!r) throw new Error('copy refused'); fx.id = r.id; Object.assign(fx, extras(r))
      })
    } else if (op.k === 'fade') {
      const fx = this.byUid.get(op.uid); if (!fx) return
      fx.fadeInMs = op.inMs; fx.fadeOutMs = op.outMs; this.clampFades(fx)
      this.enqueue(async () => {
        if (fx.id < 0) return
        const r = await window.xl.setEffectFades(fx.id, fx.fadeInMs, fx.fadeOutMs)
        if (!r) throw new Error('fade refused'); fx.fadeInMs = r.fadeInMs; fx.fadeOutMs = r.fadeOutMs
      })
    } else if (op.k === 'del') {
      const fx = this.byUid.get(op.uid); if (!fx) return
      this.remove(fx); this.byUid.delete(fx.uid); this.selected.delete(fx.uid)
      this.enqueue(async () => { if (fx.id >= 0 && !(await window.xl.deleteEffect(fx.id))) throw new Error('delete refused') })
    } else {
      const fx = this.byUid.get(op.uid); if (!fx) return
      this.remove(fx); fx.row = op.row; fx.layer = op.layer; fx.startMs = op.s; fx.endMs = op.e; this.clampFades(fx); this.insert(fx)
      this.enqueue(async () => { if (fx.id >= 0 && !(await window.xl.moveEffect(fx.id, this.rows[fx.row].name, fx.layer, fx.startMs, fx.endMs))) throw new Error('move refused') })
    }
  }

  /** Fade in + fade out never exceed the effect length (fade in has priority). */
  clampFades(fx: Fx) {
    const len = fx.endMs - fx.startMs
    fx.fadeInMs = Math.max(0, Math.min(fx.fadeInMs, len)); fx.fadeOutMs = Math.max(0, Math.min(fx.fadeOutMs, len - fx.fadeInMs))
  }
  /** Locked effects cannot be moved, resized, faded or deleted. */
  refuseLocked(uids: number[]): boolean {
    if (uids.some(u => this.byUid.get(u)?.locked)) { this.onMessage?.('This effect is locked. Unlock it to change it.'); return true }
    return false
  }
  private enqueue(job: () => Promise<void>) {
    this.busy++; this.edits++; this.dirty = true
    this.chain = this.chain.then(job).then(async () => { this.dirty = await window.xl.isDirty() || this.dirty }, async err => {
      // The addon refused an edit: resync from the addon's truth and drop undo history (it may no longer apply).
      this.lastError = String(err?.message ?? err)
      const els = await window.xl.getElements(); if (els) this.load(els)
      this.undoStack = []; this.redoStack = []
    }).finally(() => { this.busy--; this.emit() })
    clearTimeout(this.rerenderTimer)
    this.rerenderTimer = setTimeout(() => { this.chain.then(() => this.onNeedRender()) }, 600)
  }

  /** Resolves when every queued server op has finished. */
  idle() { return this.chain.catch(() => {}) }

  private push(e: Entry) { this.undoStack.push(e); this.redoStack = []; this.emit() }

  // ---- user actions ----
  add(row: number, layer: number, name: string, s: number, e: number): Fx | null {
    if (!this.canPlace(row, layer, s, e)) return null
    const fx: Fx = { uid: this.nextUid++, id: -1, name, startMs: s, endMs: e, row, layer, ...extras({}) }
    this.apply({ k: 'add', fx })
    this.selected.clear(); this.selected.add(fx.uid)
    this.push({ redo: [{ k: 'add', fx: { ...fx } }], undo: [{ k: 'del', uid: fx.uid }] })
    return fx
  }
  remove_(uids: number[]) {
    const fxs = uids.map(u => this.byUid.get(u)).filter((f): f is Fx => !!f)
    if (!fxs.length || this.refuseLocked(fxs.map(f => f.uid))) return
    const undo: Op[] = fxs.map(f => ({ k: 'add', fx: { ...f } }))
    fxs.forEach(f => this.apply({ k: 'del', uid: f.uid }))
    this.push({ redo: fxs.map(f => ({ k: 'del', uid: f.uid }) as Op), undo })
  }
  moveMany(items: MoveItem[]) {
    const undo: Op[] = [], redo: Op[] = []
    if (this.refuseLocked(items.map(i => i.uid))) return
    for (const m of items) {
      const f = this.byUid.get(m.uid); if (!f) continue
      if (f.row === m.row && f.layer === m.layer && f.startMs === m.s && f.endMs === m.e) continue
      undo.push({ k: 'move', uid: f.uid, row: f.row, layer: f.layer, s: f.startMs, e: f.endMs })
      redo.push({ k: 'move', uid: m.uid, row: m.row, layer: m.layer, s: m.s, e: m.e })
    }
    if (!redo.length) return
    redo.forEach(o => this.apply(o)); this.push({ redo, undo })
  }
  /** Copies of existing effects at new positions (keeps settings via the addon). Returns an error message or null. */
  copyItems(items: { srcUid: number; row: number; layer: number; s: number }[]): string | null {
    const made: Fx[] = []
    for (const it of items) {
      const src = this.byUid.get(it.srcUid) ?? this.clip?.items.find(c => c.srcUid === it.srcUid)
      if (!src) return 'The effect to copy no longer exists.'
      const len = ('endMs' in src ? src.endMs - src.startMs : 0)
      const fx: Fx = { uid: this.nextUid++, id: -1, name: src.name, startMs: it.s, endMs: it.s + len, row: it.row, layer: it.layer, ...extras('fadeInMs' in src ? src as Fx : {}), locked: false }
      if (!this.canPlace(fx.row, fx.layer, fx.startMs, fx.endMs, undefined, made)) return "Can't place it there: it would overlap another effect on that row."
      made.push(fx)
    }
    made.forEach((fx, i) => this.apply({ k: 'copy', fx: { ...fx }, srcUid: items[i].srcUid }))
    this.selected.clear(); made.forEach(f => this.selected.add(f.uid))
    this.push({ redo: made.map((f, i) => ({ k: 'copy', fx: { ...f }, srcUid: items[i].srcUid }) as Op), undo: made.map(f => ({ k: 'del', uid: f.uid }) as Op) })
    return null
  }
  /** Change an effect's fades (ms). Frame-snapped and clamped here; the engine's stored values win once it answers. */
  setFades(uid: number, inMs: number, outMs: number) {
    const f = this.byUid.get(uid); if (!f || this.refuseLocked([uid])) return
    const q = (v: number) => Math.round(v / this.minLen) * this.minLen
    const probe = { ...f, fadeInMs: q(inMs), fadeOutMs: q(outMs) }; this.clampFades(probe)
    if (probe.fadeInMs === f.fadeInMs && probe.fadeOutMs === f.fadeOutMs) return
    const undo: Op = { k: 'fade', uid, inMs: f.fadeInMs, outMs: f.fadeOutMs }, redo: Op = { k: 'fade', uid, inMs: probe.fadeInMs, outMs: probe.fadeOutMs }
    this.apply(redo); this.push({ redo: [redo], undo: [undo] })
  }
  deleteSelected() { this.remove_([...this.selected]) }

  undo() { const e = this.undoStack.pop(); if (!e) return; e.undo.forEach(o => this.apply(o)); this.redoStack.push(e); this.emit() }
  redo() { const e = this.redoStack.pop(); if (!e) return; e.redo.forEach(o => this.apply(o)); this.undoStack.push(e); this.emit() }

  async save() { await this.idle(); const ok = await window.xl.saveSequence(); this.dirty = await window.xl.isDirty(); this.emit(); return ok }
  /** Test/UI hook: something about an effect changed outside the edit ops (flags etc.). */
  touch() { this.emit() }
  async refreshDirty() { this.dirty = await window.xl.isDirty(); this.emit() }
  dispose() { clearTimeout(this.rerenderTimer) }
}
