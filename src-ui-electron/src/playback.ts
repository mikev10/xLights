import type { SequenceInfo } from './shared/types'

const CHUNK = 100

/** Frame cache + playback clock. Audio drives time when present, otherwise rAF. Lives outside React. */
export class Player {
  info: SequenceInfo
  cache: Uint8Array
  loaded: Uint8Array
  loadedChunks = 0
  audio: HTMLAudioElement | null = null
  playing = false
  private tMs = 0
  private raf = 0
  private lastTs = 0
  private listeners = new Set<() => void>()
  private disposed = false

  constructor(info: SequenceInfo, audioUrl: string | null) {
    this.info = info
    this.cache = new Uint8Array(info.frames * info.channels)
    this.loaded = new Uint8Array(info.frames)
    if (audioUrl) {
      const a = new Audio(audioUrl)
      a.preload = 'auto'
      a.addEventListener('ended', () => this.pause())
      this.audio = a
    }
  }

  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  private emit() { this.listeners.forEach(f => f()) }

  get durationMs() { return this.info.durationMs }
  get timeMs() { return this.audio && !this.audio.paused ? this.audio.currentTime * 1000 : this.tMs }
  get frame() { return Math.min(this.info.frames - 1, Math.max(0, Math.floor(this.timeMs / this.info.frameMs))) }

  /** Fetch all frames in 100-frame chunks, in playback order; calls onProgress(0..1). */
  async loadFrames(fetch: (start: number, count: number) => Promise<Uint8Array>, onProgress: (p: number) => void) {
    const { frames, channels } = this.info
    for (let s = 0; s < frames && !this.disposed; s += CHUNK) {
      const n = Math.min(CHUNK, frames - s)
      const buf = await fetch(s, n)
      this.cache.set(buf.subarray(0, n * channels), s * channels)
      this.loaded.fill(1, s, s + n)
      this.loadedChunks++
      onProgress((s + n) / frames)
    }
  }

  frameView(n: number): Uint8Array | null {
    if (n < 0 || n >= this.info.frames || !this.loaded[n]) return null
    const c = this.info.channels
    return this.cache.subarray(n * c, (n + 1) * c)
  }

  seek(ms: number) {
    this.tMs = Math.min(Math.max(0, ms), this.durationMs)
    if (this.audio) this.audio.currentTime = this.tMs / 1000
    this.emit()
  }

  async play() {
    if (this.playing) return
    if (this.tMs >= this.durationMs - 1) this.tMs = 0
    this.playing = true
    this.lastTs = performance.now()
    if (this.audio) {
      this.audio.currentTime = this.tMs / 1000
      try { await this.audio.play() } catch (e) { console.warn('audio play failed, using timer', e); this.audio = null }
    }
    this.emit()
    const tick = (ts: number) => {
      if (!this.playing) return
      if (!this.audio) {
        this.tMs += ts - this.lastTs
        if (this.tMs >= this.durationMs) { this.tMs = this.durationMs; this.pause(); return }
      } else this.tMs = this.audio.currentTime * 1000
      this.lastTs = ts
      this.emit()
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  pause() {
    if (this.audio && !this.audio.paused) { this.tMs = this.audio.currentTime * 1000; this.audio.pause() }
    this.playing = false
    cancelAnimationFrame(this.raf)
    this.emit()
  }

  toggle() { return this.playing ? this.pause() : this.play() }

  dispose() { this.disposed = true; this.pause(); this.audio?.removeAttribute('src'); this.audio?.load(); this.listeners.clear() }
}

export function fmtTime(ms: number): string {
  const s = Math.max(0, ms) / 1000
  const m = Math.floor(s / 60)
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`
}
