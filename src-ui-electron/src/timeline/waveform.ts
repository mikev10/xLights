// Decodes the sequence audio once and keeps min/max/sum-of-squares pyramids so any zoom draws in O(pixels).
const BLOCK = [64, 1024, 16384]
interface Level { block: number; min: Float32Array; max: Float32Array; sq: Float32Array }

export class Waveform {
  status: 'loading' | 'ready' | 'none' = 'loading'
  sr = 0
  private raw = new Float32Array(0)
  private levels: Level[] = []
  constructor(public onChange: () => void) {}

  async load(url: string | null) {
    if (!url) { this.status = 'none'; this.onChange(); return }
    try {
      const bytes = await (await fetch(url)).arrayBuffer()
      const rate = bytes.byteLength > 50e6 ? 8000 : 11025          // very long mixes: keep memory sane
      const ctx = new OfflineAudioContext(1, 1, rate)
      const buf = await ctx.decodeAudioData(bytes)
      const n = buf.length, mono = new Float32Array(n), ch = buf.numberOfChannels
      for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ch }
      this.raw = mono; this.sr = buf.sampleRate; this.build(); this.status = 'ready'
    } catch (e) { console.warn('waveform unavailable', e); this.status = 'none' }
    this.onChange()
  }

  private build() {
    const raw = this.raw, n = raw.length, b0 = BLOCK[0], c0 = Math.ceil(n / b0)
    const min = new Float32Array(c0), max = new Float32Array(c0), sq = new Float32Array(c0)
    for (let b = 0; b < c0; b++) {
      let lo = 1, hi = -1, s = 0; const e = Math.min(n, (b + 1) * b0)
      for (let i = b * b0; i < e; i++) { const v = raw[i]; if (v < lo) lo = v; if (v > hi) hi = v; s += v * v }
      min[b] = lo; max[b] = hi; sq[b] = s
    }
    this.levels = [{ block: b0, min, max, sq }]
    for (let l = 1; l < BLOCK.length; l++) {
      const f = BLOCK[l] / BLOCK[l - 1], p = this.levels[l - 1], c = Math.ceil(p.min.length / f)
      const mn = new Float32Array(c), mx = new Float32Array(c), q = new Float32Array(c)
      for (let b = 0; b < c; b++) {
        let lo = 1, hi = -1, s = 0; const e = Math.min(p.min.length, (b + 1) * f)
        for (let i = b * f; i < e; i++) { if (p.min[i] < lo) lo = p.min[i]; if (p.max[i] > hi) hi = p.max[i]; s += p.sq[i] }
        mn[b] = lo; mx[b] = hi; q[b] = s
      }
      this.levels.push({ block: BLOCK[l], min: mn, max: mx, sq: q })
    }
  }

  /** Draw columns [x0, x1) of a row at (top, h). `pps` pixels per second, `scrollX` as the timeline uses. */
  draw(ctx: CanvasRenderingContext2D, x0: number, x1: number, top: number, h: number, labelW: number, pps: number, scrollX: number) {
    if (this.status !== 'ready') return
    const sr = this.sr, n = this.raw.length, cy = top + h / 2, sc = 0.95 * h / 2
    let lvl: Level | null = null
    const spp = sr / pps
    for (const L of this.levels) if (L.block <= spp) lvl = L
    for (let x = x0; x < x1; x++) {
      const t0 = (x - labelW + scrollX) / pps
      let s0 = Math.floor(t0 * sr), s1 = Math.ceil((t0 + 1 / pps) * sr)
      if (s1 <= s0) s1 = s0 + 1
      if (s1 <= 0 || s0 >= n) continue
      s0 = Math.max(0, s0); s1 = Math.min(n, s1)
      let lo = 1, hi = -1, sum = 0, cnt = 0
      if (!lvl) { const r = this.raw; for (let i = s0; i < s1; i++) { const v = r[i]; if (v < lo) lo = v; if (v > hi) hi = v; sum += v * v } cnt = s1 - s0 }
      else {
        const b0 = Math.floor(s0 / lvl.block), b1 = Math.min(lvl.min.length, Math.ceil(s1 / lvl.block))
        for (let b = b0; b < b1; b++) { if (lvl.min[b] < lo) lo = lvl.min[b]; if (lvl.max[b] > hi) hi = lvl.max[b]; sum += lvl.sq[b] }
        cnt = (b1 - b0) * lvl.block
      }
      if (hi < lo || cnt <= 0) continue
      ctx.fillStyle = '#1f6f4d'
      ctx.fillRect(x, cy - hi * sc, 1, Math.max(1, (hi - lo) * sc))
      const rms = Math.sqrt(sum / cnt) * sc
      ctx.fillStyle = '#3ecf8e'
      ctx.fillRect(x, cy - rms, 1, Math.max(1, rms * 2))
    }
  }
}
