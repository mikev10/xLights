import { EditModel, type Fx } from '../editing'
import { helpFor } from '../help'
import { EffectPic, UiIcon } from '../effects/icon'
import { HelpButton } from '../HelpButton'
import { controlsFor, DEFAULT_PALETTE, type Control } from './defaults'
import { fmtMs } from '../Timeline'
import { PANEL_TITLES, STATIC_PANELS, type LayoutPrefs, type PanelId, type StaticPanelId } from '../shared/types'

/** What a panel needs to draw itself. Plain data, so it can be sent to a panel window. */
export interface FxLite { name: string; layer: number; startMs: number; endMs: number; fadeInMs: number; fadeOutMs: number }
export interface PanelSnap { title: string; fx: FxLite | null; aboutName: string | null; editable: boolean; pinned?: boolean }
export const lite = (f: Fx): FxLite => ({ name: f.name, layer: f.layer, startMs: f.startMs, endMs: f.endMs, fadeInMs: f.fadeInMs, fadeOutMs: f.fadeOutMs })

function Controls({ list, max }: { list: Control[]; max?: number }) {
  const items = max ? list.slice(0, max) : list
  if (!items.length) return <p className="dim pad">This effect has no settings.</p>
  return <div className="controls">{items.map(c => (
    <label key={c.label} className="ctl">
      <span>{c.label}</span>
      {c.kind === 'slider' && <><input type="range" disabled min={c.min} max={c.max} value={c.value} readOnly /><em>{c.value}{c.unit ?? ''}</em></>}
      {c.kind === 'select' && <select disabled value={c.value}><option>{c.value}</option></select>}
      {c.kind === 'check' && <input type="checkbox" disabled checked={c.value} readOnly />}
    </label>))}</div>
}
function Swatches({ small }: { small?: boolean }) {
  return <div className={'swatches' + (small ? ' small' : '')}>{DEFAULT_PALETTE.map((c, i) => <span key={c} className={i < 2 ? 'on' : ''} style={{ background: c }} title={c} />)}</div>
}
const note = <p className="defaults-note">Showing starting values. Editing settings arrives later.</p>

function Settings({ fx }: { fx: FxLite | null }) {
  return fx ? <><Controls list={controlsFor(fx.name)} />{note}</> : <><p className="dim pad">Select an effect on the timeline to see its settings.</p>{note}</>
}
function Colours({ fx }: { fx: FxLite | null }) {
  return fx ? <div className="pad"><Swatches /><div className="controls"><label className="ctl"><span>Brightness</span><input type="range" disabled value={100} readOnly /><em>100%</em></label>
    <label className="ctl"><span>Sparkles</span><input type="range" disabled value={0} readOnly /><em>0</em></label></div></div> : <p className="dim pad">No effect selected.</p>
}
function Layer({ fx }: { fx: FxLite | null }) {
  if (!fx) return <p className="dim pad">No effect selected.</p>
  return <div className="controls">
    <label className="ctl"><span>Blending</span><select disabled value="Normal"><option>Normal</option></select></label>
    <label className="ctl"><span>Layer</span><em>{fx.layer + 1}</em></label>
    <label className="ctl"><span>Fade in</span><em data-testid="fade-in">{(fx.fadeInMs / 1000).toFixed(2)} s</em></label><label className="ctl"><span>Fade out</span><em data-testid="fade-out">{(fx.fadeOutMs / 1000).toFixed(2)} s</em></label>
    <label className="ctl"><span>Starts</span><em>{fmtMs(fx.startMs)}</em></label><label className="ctl"><span>Ends</span><em>{fmtMs(fx.endMs)}</em></label>
    <label className="ctl"><span>Length</span><em>{((fx.endMs - fx.startMs) / 1000).toFixed(2)} s</em></label></div>
}
function About({ name, editable }: { name: string | null; editable: boolean }) {
  if (!name) return <p className="dim pad">Pick an effect above, or select one on the timeline, to read about it.</p>
  const h = helpFor(name)
  return <div className="about"><EffectPic name={name} size={64} /><div><h3>{name}</h3><p>{h.what}</p><p className="dim">{h.when}</p><p className="dim">Tip: {h.tip}</p>
    {editable && <p className="hint2">To add it: drag it onto a row in the timeline, or click it and drag across an empty stretch of a row.</p>}</div></div>
}
function PerEffect({ fx }: { fx: FxLite }) {
  return <><Controls list={controlsFor(fx.name)} max={8} /><div className="pad"><Swatches small /><p className="dim">{fmtMs(fx.startMs)} - {fmtMs(fx.endMs)}</p></div></>
}

/** Body of a panel, shared by the docked column and the panel window. */
export function PanelBody({ id, snap }: { id: PanelId; snap: PanelSnap }) {
  if (id === 'settings') return <Settings fx={snap.fx} />
  if (id === 'colours') return <Colours fx={snap.fx} />
  if (id === 'layer') return <Layer fx={snap.fx} />
  if (id === 'about') return <About name={snap.aboutName} editable={snap.editable} />
  return snap.fx ? <PerEffect fx={snap.fx} /> : <p className="dim pad">This effect is gone.</p>
}

export interface PanelOps { pop(id: PanelId, title: string): void; close(id: StaticPanelId): void }
const XIcon = () => <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
export function PanelButtons({ id, title, ops, onClose }: { id: PanelId; title: string; ops?: PanelOps; onClose?: () => void }) {
  return <>
    {ops && <button className="iconbtn pbtn" data-panel-pop={id} title="Open in its own window" aria-label={`Open ${title} in its own window`} onClick={() => ops.pop(id, title)}><UiIcon name="Own window" size={15} /></button>}
    <button className="iconbtn pbtn" data-panel-close={id} title={onClose ? 'Remove from selection' : 'Close panel'} aria-label={`Close ${title}`} onClick={onClose ?? (() => ops?.close(id as StaticPanelId))}><XIcon /></button>
  </>
}
const Head = ({ id, title, ops }: { id: StaticPanelId; title: string; ops: PanelOps }) =>
  <div className="colhead"><span>{title}</span><span className="grow" /><PanelButtons id={id} title={PANEL_TITLES[id]} ops={ops} /><HelpButton topic={id} /></div>

/** Selected effects that are shown as docked columns (pinned ones live in their own window). */
function dockedSel(model: EditModel, pinned: Set<number>) {
  return [...model.selected].map(u => model.get(u)).filter((f): f is Fx => !!f && !pinned.has(f.uid))
}
export const onModel = (m: EditModel, f: Fx) => `${f.name} on ${m.rows[f.row]?.name ?? ''}`
export function snapFor(model: EditModel, paletteSel: string | null, selFx: Fx | null): PanelSnap {
  return { title: selFx ? onModel(model, selFx) : 'No effect selected', fx: selFx ? lite(selFx) : null, aboutName: selFx?.name ?? paletteSel, editable: model.editable }
}
export function dockedStatics(panels: LayoutPrefs['panels'], variant: 'four' | 'three' | 'stack'): StaticPanelId[] {
  return STATIC_PANELS.filter(id => panels[id] === 'docked' && !(variant === 'three' && id === 'about'))
}
/** How many columns/sections the settings band would show (0 = band collapses). */
export function bandCount(model: EditModel, pinned: Set<number>, panels: LayoutPrefs['panels'], variant: 'four' | 'three' | 'stack'): number {
  const sel = dockedSel(model, pinned)
  return sel.length >= 2 ? Math.min(sel.length, 5) : dockedStatics(panels, variant).length
}

/** variant 'four' = columns in the effects row layout, 'three' = no About (panel + window), 'stack' = one 320px scroller. */
export function SettingsColumns({ model, paletteSel, variant, panels, pinned, ops }: {
  model: EditModel; paletteSel: string | null; variant: 'four' | 'three' | 'stack'
  panels: LayoutPrefs['panels']; pinned: Set<number>; ops: PanelOps
}) {
  const sel = dockedSel(model, pinned)
  const fx = sel[0] ?? (model.selected.size ? model.get([...model.selected][0]) ?? null : null)
  const snap = snapFor(model, paletteSel, fx)
  if (sel.length >= 2) {
    const shown = sel.slice(0, 4), more = sel.length - shown.length
    return (
      <div className="cols multi" data-cols={shown.length + (more ? 1 : 0)}>
        {shown.map(f => (
          <section key={f.uid} className="col" data-effect-col={f.uid}>
            <div className="colhead"><EffectPic name={f.name} size={22} /><span className="trunc">{onModel(model, f)}</span><span className="grow" />
              <PanelButtons id={`effect:${f.uid}`} title={onModel(model, f)} ops={ops} onClose={() => model.select(f.uid, 'toggle')} /></div>
            <div className="colbody"><Controls list={controlsFor(f.name)} max={4} /><div className="pad"><Swatches small /><p className="dim">{fmtMs(f.startMs)} - {fmtMs(f.endMs)}</p></div></div>
          </section>))}
        {more > 0 && <section className="col more"><div className="colbody center">+{more} more selected</div></section>}
      </div>)
  }
  const ids = dockedStatics(panels, variant)
  if (!ids.length) return null
  const titleOf = (id: StaticPanelId) => (id === 'settings' ? snap.title : PANEL_TITLES[id])
  if (variant === 'stack') return (
    <div className="stack">
      {ids.map(id => <section key={id} data-panel-col={id}><Head id={id} title={titleOf(id)} ops={ops} /><PanelBody id={id} snap={snap} /></section>)}
    </div>)
  return (
    <div className={'cols ' + variant} data-cols={ids.length}>
      {ids.map(id => <section key={id} className="col" data-panel-col={id}><Head id={id} title={titleOf(id)} ops={ops} /><div className="colbody"><PanelBody id={id} snap={snap} /></div></section>)}
    </div>)
}
