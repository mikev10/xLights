import { useEffect, useRef, useState } from 'react'
import type { EffectControl, EffectValues } from '../shared/types'
import { ColourPicker } from './ColourPicker'
import { DEFAULT_PALETTE } from './defaults'
import { plainLabel, plainValue } from './labels'

/** What a panel needs to edit one effect. set/palette are no-ops for a locked effect (the model also refuses). */
export interface EditCtx {
  values: EffectValues | null
  locked: boolean
  set(key: string, value: string, def: string | undefined): void
  palette(slot: number, p: { color?: string; enabled?: boolean }): void
}

const cache = new Map<string, EffectControl[]>()
const loading = new Map<string, Promise<EffectControl[]>>()
export function loadControls(name: string): Promise<EffectControl[]> {
  const hit = cache.get(name); if (hit) return Promise.resolve(hit)
  let p = loading.get(name)
  if (!p) { p = window.xl.getEffectControls(name).then(c => { cache.set(name, c ?? []); return c ?? [] }).catch(() => { cache.set(name, []); return [] as EffectControl[] }); loading.set(name, p) }
  return p
}
/** Controls of an effect type (or 'Blending' / 'Buffer' / 'Color'); null while loading. */
export function useControls(name: string | null): EffectControl[] | null {
  const [c, setC] = useState<EffectControl[] | null>(() => (name ? cache.get(name) ?? null : []))
  useEffect(() => {
    if (!name) { setC([]); return }
    const hit = cache.get(name); if (hit) { setC(hit); return }
    setC(null); let alive = true
    void loadControls(name).then(r => { if (alive) setC(r) })
    return () => { alive = false }
  }, [name])
  return c
}

/** The stored string for a control's default (what setEffectSetting would take). */
export function defaultStr(c: EffectControl): string | undefined {
  const d = c.default; if (d === undefined || d === null) return undefined
  if (c.kind === 'slider') { const n = Number(d); return c.divisor ? String(Math.round(n * c.divisor)) : c.decimal ? String(n) : String(Math.round(n)) }
  if (c.kind === 'check') return String(d) === '1' || String(d) === 'true' ? '1' : '0'
  return String(d)
}
export const storedOf = (c: EffectControl, v: EffectValues | null) => v?.settings[c.key] ?? v?.palette[c.key] ?? defaultStr(c)
const toShown = (c: EffectControl, s: string | undefined) => { const n = Number(s ?? c.min ?? 0); return c.divisor ? n / c.divisor : n }
const toStored = (c: EffectControl, shown: number) => c.divisor ? String(Math.round(shown * c.divisor)) : c.decimal ? String(+shown.toFixed(2)) : String(Math.round(shown))

function Slider({ c, stored, disabled, onCommit }: { c: EffectControl; stored: string | undefined; disabled: boolean; onCommit: (s: string) => void }) {
  const [live, setLive] = useState<number | null>(null)
  const shown = live ?? toShown(c, stored)
  const min = c.min ?? 0, max = c.max ?? 100
  const step = c.divisor ? 1 / c.divisor : c.decimal ? ((max - min) <= 10 ? 0.01 : 0.1) : 1
  const commit = () => { if (live !== null) { const s = toStored(c, live); setLive(null); if (s !== toStored(c, toShown(c, stored))) onCommit(s) } }
  return <>
    <input type="range" min={min} max={max} step={step} value={shown} disabled={disabled} aria-label={plainLabel(c.label, c.key)} data-key={c.key}
      onChange={e => setLive(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
    <em>{plainValue(c.key, shown, max) ?? (c.decimal ? +shown.toFixed(2) : Math.round(shown * (c.divisor ? 100 : 1)) / (c.divisor ? 100 : 1))}</em>
  </>
}
function TextBox({ c, stored, disabled, onCommit }: { c: EffectControl; stored: string | undefined; disabled: boolean; onCommit: (s: string) => void }) {
  const [t, setT] = useState<string | null>(null)
  const cur = t ?? stored ?? ''
  const commit = () => { if (t !== null && t !== (stored ?? '')) onCommit(t); setT(null) }
  return <input className="ctl-text" type="text" value={cur} disabled={disabled} aria-label={c.label} data-key={c.key}
    onChange={e => setT(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') commit() }} />
}

/** A text control that holds a #RRGGBB colour (chroma / sparkles colour): a swatch that opens the in-app picker. */
function ColourControl({ c, stored, disabled, onCommit }: { c: EffectControl; stored: string | undefined; disabled: boolean; onCommit: (s: string) => void }) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [live, setLive] = useState<string | null>(null)
  const cur = (/^#[0-9a-f]{6}$/i.test(stored ?? '') ? stored! : '#000000').toUpperCase()
  return <>
    <button type="button" className="sw ctl-sw" style={{ background: live ?? cur }} title={cur} aria-label={`${plainLabel(c.label, c.key)}: ${cur}`} data-key={c.key} disabled={disabled}
      onClick={e => { setLive(null); setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect()) }} />
    {anchor && <ColourPicker anchor={anchor} value={cur} onChange={setLive} onCommit={v => { setLive(null); onCommit(v) }} onClose={() => { setAnchor(null); setLive(null) }} />}
  </>
}

export function ControlRow({ c, values, ctx }: { c: EffectControl; values: EffectValues | null; ctx: EditCtx | null }) {
  const stored = storedOf(c, values)
  const disabled = !ctx || ctx.locked
  const commit = (s: string) => ctx?.set(c.key, s, defaultStr(c))
  return (
    <label className="ctl" title={plainLabel(c.label, c.key) + (c.description ? ' - ' + c.description : c.label !== plainLabel(c.label, c.key) ? ' (' + c.label + ')' : '')} data-ctl={c.key}>
      <span>{plainLabel(c.label, c.key)}</span>
      {c.kind === 'slider' && <Slider key={c.key} c={c} stored={stored} disabled={disabled} onCommit={commit} />}
      {c.kind === 'check' && <input type="checkbox" checked={stored === '1'} disabled={disabled} data-key={c.key} aria-label={c.label} onChange={e => commit(e.target.checked ? '1' : '0')} />}
      {c.kind === 'choice' && ((c.choices?.length || !c.dynamic)
        ? <select value={stored ?? ''} disabled={disabled} data-key={c.key} aria-label={c.label} onChange={e => commit(e.target.value)}>
          {!(c.choices ?? []).includes(stored ?? '') && <option value={stored ?? ''}>{stored ?? ''}</option>}
          {(c.choices ?? []).map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        : <TextBox c={c} stored={stored} disabled={disabled} onCommit={commit} />)}
      {c.kind === 'text' && /COLOURPICKERCTRL/.test(c.key) && <ColourControl c={c} stored={stored} disabled={disabled} onCommit={commit} />}
      {c.kind === 'text' && !/COLOURPICKERCTRL/.test(c.key) && <TextBox c={c} stored={stored} disabled={disabled} onCommit={commit} />}
    </label>
  )
}

export function ControlList({ list, values, ctx, max }: { list: EffectControl[]; values: EffectValues | null; ctx: EditCtx | null; max?: number }) {
  const items = max ? list.slice(0, max) : list
  return <div className="controls">{items.map(c => <ControlRow key={c.key} c={c} values={values} ctx={ctx} />)}</div>
}

/** Eight palette slots: tick = enabled, swatch = colour (opens the in-app picker). */
export function PaletteRow({ values, ctx, small }: { values: EffectValues | null; ctx: EditCtx | null; small?: boolean }) {
  const [open, setOpen] = useState<number | null>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const [live, setLive] = useState<string | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const disabled = !ctx || ctx.locked
  return (
    <div className={'pal' + (small ? ' small' : '')} ref={wrap} data-testid="palette">
      {DEFAULT_PALETTE.map((dflt, i) => {
        const slot = i + 1
        const colour = values?.palette['C_BUTTON_Palette' + slot] ?? dflt
        const en = (values?.palette['C_CHECKBOX_Palette' + slot] ?? '0') === '1'
        return (
          <div key={slot} className={'slot' + (en ? ' on' : '')} data-slot={slot}>
            <button className="sw" style={{ background: open === slot && live ? live : colour }} title={colour} aria-label={`Colour ${slot}: ${colour}`} data-sw={slot} disabled={disabled}
              onClick={e => { setLive(null); setAnchor(e.currentTarget.getBoundingClientRect()); setOpen(open === slot ? null : slot) }} />
            <input type="checkbox" className="tick" checked={en} disabled={disabled} aria-label={`Use colour ${slot}`} title="Use this colour" data-tick={slot} onChange={e => ctx?.palette(slot, { enabled: e.target.checked })} />
            {open === slot && anchor && <ColourPicker anchor={anchor} value={colour} onChange={setLive} onCommit={c => { setLive(null); ctx?.palette(slot, { color: c }) }} onClose={() => { setOpen(null); setLive(null) }} />}
          </div>)
      })}
    </div>
  )
}

/** A collapsed "More" section for rarely used controls. */
export function More({ list, values, ctx }: { list: EffectControl[]; values: EffectValues | null; ctx: EditCtx | null }) {
  const [open, setOpen] = useState(false)
  if (!list.length) return null
  return <div className="more">
    <button className="morebtn" aria-expanded={open} data-testid="more-toggle" onClick={() => setOpen(o => !o)}><span className={'chev' + (open ? ' open' : '')}>&#9656;</span> More</button>
    {open && <ControlList list={list} values={values} ctx={ctx} />}
  </div>
}
