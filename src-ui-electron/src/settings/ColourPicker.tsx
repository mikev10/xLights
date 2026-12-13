import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/** Small in-app colour picker (no native dialog): saturation/value square, hue slider, hex box. Calls onChange while dragging and onCommit on release. */
function hsv2hex(h: number, s: number, v: number) {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)) }
  const x = (n: number) => Math.round(f(n) * 255).toString(16).padStart(2, '0')
  return ('#' + x(5) + x(3) + x(1)).toUpperCase()
}
function hex2hsv(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex); const n = m ? parseInt(m[1], 16) : 0
  const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, mx ? d / mx : 0, mx]
}
const PRESETS = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF', '#FFFFFF', '#FF8000', '#8000FF', '#FF0080', '#00FF80', '#808080']

export function ColourPicker({ anchor, value, onChange, onCommit, onClose }: { anchor: DOMRect; value: string; onChange: (c: string) => void; onCommit: (c: string) => void; onClose: () => void }) {
  const [hsv, setHsv] = useState(() => hex2hsv(value))
  const [text, setText] = useState(value)
  const box = useRef<HTMLDivElement>(null)
  const cur = useRef(value)
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true) }
  }, [onClose])
  const set = (h: number, s: number, v: number, commit: boolean) => {
    setHsv([h, s, v]); const c = hsv2hex(h, s, v); cur.current = c; setText(c); onChange(c); if (commit) onCommit(c)
  }
  const drag = (e: React.PointerEvent, move: (x: number, y: number, commit: boolean) => void) => {
    const el = e.currentTarget as HTMLElement, r = el.getBoundingClientRect()
    el.setPointerCapture(e.pointerId)
    const f = (ev: PointerEvent, commit: boolean) => move(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)), commit)
    f(e.nativeEvent, false)
    const m = (ev: PointerEvent) => f(ev, false)
    const u = (ev: PointerEvent) => { el.removeEventListener('pointermove', m); el.removeEventListener('pointerup', u); f(ev, true) }
    el.addEventListener('pointermove', m); el.addEventListener('pointerup', u)
  }
  const [h, s, v] = hsv
  // fixed to the page (portal) so the settings band never clips it
  const W = 196, H = 250
  const left = Math.max(6, Math.min(window.innerWidth - W - 6, anchor.left)), top = anchor.bottom + 6 + H > window.innerHeight ? Math.max(6, anchor.top - H - 6) : anchor.bottom + 6
  return createPortal(
    <div className="cpick" ref={box} style={{ position: 'fixed', left, top }} role="dialog" aria-label="Pick a colour" data-testid="colour-picker">
      <div className="cp-sv" style={{ background: `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${h},100%,50%))` }}
        onPointerDown={e => drag(e, (x, y, c) => set(h, x, 1 - y, c))}><span className="cp-dot" style={{ left: s * 100 + '%', top: (1 - v) * 100 + '%' }} /></div>
      <div className="cp-hue" onPointerDown={e => drag(e, (x, _y, c) => set(x * 360 % 360, s || 1, v || 1, c))}><span className="cp-dot" style={{ left: h / 360 * 100 + '%', top: '50%' }} /></div>
      <div className="cp-row">
        <span className="cp-chip" style={{ background: text }} />
        <input className="cp-hex" aria-label="Hex colour" value={text} spellCheck={false} onChange={e => {
          setText(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) { const t = e.target.value.toUpperCase(); setHsv(hex2hsv(t)); cur.current = t; onChange(t) }
        }} onKeyDown={e => { if (e.key === 'Enter' && /^#[0-9a-f]{6}$/i.test(text)) onCommit(text.toUpperCase()) }} onBlur={() => { if (/^#[0-9a-f]{6}$/i.test(text) && text.toUpperCase() !== value.toUpperCase()) onCommit(text.toUpperCase()) }} />
      </div>
      <div className="cp-presets">{PRESETS.map(c => <button key={c} className="cp-pre" style={{ background: c }} title={c} aria-label={c} onClick={() => { setHsv(hex2hsv(c)); setText(c); onChange(c); onCommit(c) }} />)}</div>
    </div>, document.body)
}
