import { EditModel, type Fx } from '../editing'
import type { EffectControl, EffectValues } from '../shared/types'
import { ControlList, More, PaletteRow, useControls, type EditCtx } from './controls'
import { helpFor } from '../help'
import { EffectPic, UiIcon } from '../effects/icon'
import { HelpButton } from '../HelpButton'
import { controlsFor, DEFAULT_PALETTE } from './defaults'
import { fmtMs } from '../Timeline'
import type { ReactNode } from 'react'
import { PANEL_TITLES, STATIC_PANELS, type BandId, type LayoutPrefs, type PanelId, type StaticPanelId } from '../shared/types'
import { panelDragStart } from '../layout/panelDrag'

/** What a panel needs to draw itself. Plain data, so it can be sent to a panel window. */
export interface FxLite { uid: number; name: string; layer: number; startMs: number; endMs: number; fadeInMs: number; fadeOutMs: number }
export interface PanelSnap { title: string; fx: FxLite | null; aboutName: string | null; editable: boolean; pinned?: boolean; values: EffectValues | null; locked: boolean; real: boolean }
export const lite = (f: Fx): FxLite => ({ uid: f.uid, name: f.name, layer: f.layer, startMs: f.startMs, endMs: f.endMs, fadeInMs: f.fadeInMs, fadeOutMs: f.fadeOutMs })

const legacy = (name: string) => (
  <div className="controls">{controlsFor(name).map(c => (
    <label key={c.label} className="ctl"><span>{c.label}</span>
      {c.kind === 'slider' && <><input type="range" disabled min={c.min} max={c.max} value={c.value} readOnly /><em>{c.value}{c.unit ?? ''}</em></>}
      {c.kind === 'select' && <select disabled value={c.value}><option>{c.value}</option></select>}
      {c.kind === 'check' && <input type="checkbox" disabled checked={c.value} readOnly />}
    </label>))}</div>)
const readOnly = <p className="dim pad">Settings can't be edited in this mode.</p>

/** Edit context for a panel, or null when the effect's values are not loaded yet. */
function guard(snap: PanelSnap, ctx: EditCtx | null): EditCtx | null { return snap.real && ctx && snap.values ? { ...ctx, values: snap.values, locked: snap.locked } : null }

function Settings({ snap, ctx }: { snap: PanelSnap; ctx: EditCtx | null }) {
  const fx = snap.fx
  const controls = useControls(fx?.name ?? null)
  if (!fx) return <p className="dim pad">Select an effect on the timeline to see its settings.</p>
  if (controls === null) return <p className="dim pad">Loading&hellip;</p>
  if (!controls.length) return snap.real ? <p className="dim pad">No settings for this effect yet.</p> : legacy(fx.name)
  return <ControlList list={controls} values={snap.values} ctx={guard(snap, ctx)} />
}
function Colours({ snap, ctx }: { snap: PanelSnap; ctx: EditCtx | null }) {
  const color = useControls(snap.fx ? 'Color' : null)
  if (!snap.fx) return <p className="dim pad">No effect selected.</p>
  const g = guard(snap, ctx)
  if (!snap.real) return <div className="pad"><div className="swatches">{DEFAULT_PALETTE.map((c, i) => <span key={c} className={i < 2 ? 'on' : ''} style={{ background: c }} title={c} />)}</div><div className="controls"><label className="ctl"><span>Brightness</span><input type="range" disabled value={100} readOnly /><em>100%</em></label><label className="ctl"><span>Sparkles</span><input type="range" disabled value={0} readOnly /><em>0</em></label></div></div>
  return <><PaletteRow values={snap.values} ctx={g} />{color && color.length > 0 && <ControlList list={color.filter(c => !/Palette\d/.test(c.key))} values={snap.values} ctx={g} />}</>
}
function Layer({ snap, ctx }: { snap: PanelSnap; ctx: EditCtx | null }) {
  const fx = snap.fx
  const blend = useControls(fx ? 'Blending' : null)
  if (!fx) return <p className="dim pad">No effect selected.</p>
  const all = (blend ?? []).filter(x => !/Fadein|Fadeout/i.test(x.key))
  const by = (k: string) => all.find(x => x.key === k)
  const g = guard(snap, ctx)
  const MORE = /SuppressEffectUntil|FreezeEffectAtFrame|LayerMorph|EffectLayerMix|Canvas|LayersSelected/
  const first = [by('T_CHOICE_LayerMethod')].filter((x): x is EffectControl => !!x)
  const types = [by('T_CHOICE_In_Transition_Type'), by('T_CHOICE_Out_Transition_Type')].filter((x): x is EffectControl => !!x)
  const rest = all.filter(x => !first.includes(x) && !types.includes(x) && !MORE.test(x.key))
  const more = all.filter(x => MORE.test(x.key))
  const real = snap.real && all.length > 0
  return <>
    {real ? <ControlList list={first} values={snap.values} ctx={g} />
      : <div className="controls"><label className="ctl"><span>Blending</span><select disabled value="Normal"><option>Normal</option></select></label></div>}
    <div className="controls">
      <label className="ctl"><span>Fade in</span><em data-testid="fade-in">{(fx.fadeInMs / 1000).toFixed(2)} s</em></label><label className="ctl"><span>Fade out</span><em data-testid="fade-out">{(fx.fadeOutMs / 1000).toFixed(2)} s</em></label>
    </div>
    {real && <ControlList list={types} values={snap.values} ctx={g} />}
    {real && <ControlList list={rest} values={snap.values} ctx={g} />}
    <div className="controls">
      <label className="ctl"><span>Layer</span><em>{fx.layer + 1}</em></label>
      <label className="ctl"><span>Starts</span><em>{fmtMs(fx.startMs)}</em></label><label className="ctl"><span>Ends</span><em>{fmtMs(fx.endMs)}</em></label>
      <label className="ctl"><span>Length</span><em>{((fx.endMs - fx.startMs) / 1000).toFixed(2)} s</em></label></div>
    {real && <More list={more} values={snap.values} ctx={g} />}
  </>
}
function About({ name, editable }: { name: string | null; editable: boolean }) {
  if (!name) return <p className="dim pad">Pick an effect above, or select one on the timeline, to read about it.</p>
  const h = helpFor(name)
  return <div className="about"><EffectPic name={name} size={64} /><div><h3>{name}</h3><p>{h.what}</p><p className="dim">{h.when}</p><p className="dim">Tip: {h.tip}</p>
    {editable && <p className="hint2">To add it: drag it onto a row in the timeline, or click it and drag across an empty stretch of a row.</p>}</div></div>
}
function PerEffect({ snap, ctx }: { snap: PanelSnap; ctx: EditCtx | null }) {
  const fx = snap.fx
  const controls = useControls(fx?.name ?? null)
  if (!fx) return <p className="dim pad">This effect is gone.</p>
  const g = guard(snap, ctx)
  return <>
    {controls && controls.length > 0 && snap.real ? <ControlList list={controls} values={snap.values} ctx={g} max={6} /> : controls && !controls.length && snap.real ? <p className="dim pad">No settings for this effect yet.</p> : legacy(fx.name)}
    {snap.real && <PaletteRow values={snap.values} ctx={g} small />}
    <div className="pad"><p className="dim">{fmtMs(fx.startMs)} - {fmtMs(fx.endMs)}</p></div>
  </>
}

/** Body of a panel, shared by the docked column and the panel window. ctx performs the edits (null = read only). */
export function PanelBody({ id, snap, ctx }: { id: PanelId; snap: PanelSnap; ctx: EditCtx | null }) {
  if (id === 'settings') return <Settings snap={snap} ctx={ctx} />
  if (id === 'colours') return <Colours snap={snap} ctx={ctx} />
  if (id === 'layer') return <Layer snap={snap} ctx={ctx} />
  if (id === 'about') return <About name={snap.aboutName} editable={snap.editable} />
  return <PerEffect snap={snap} ctx={ctx} />
}

/** Edit context that writes straight into the edit model (main window). */
export const modelCtx = (model: EditModel, uid: number): EditCtx => ({
  values: model.valuesOf(uid), locked: !!model.get(uid)?.locked,
  set: (k, v, d) => model.setSetting(uid, k, v, d), palette: (slot, p) => model.setPalette(uid, slot, p),
})

export interface PanelOps { pop(id: PanelId, title: string): void; close(id: StaticPanelId): void }
const XIcon = () => <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M3 3l8 8M11 3l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
export function PanelButtons({ id, title, ops, onClose }: { id: PanelId; title: string; ops?: PanelOps; onClose?: () => void }) {
  return <>
    {ops && <button className="iconbtn pbtn" data-panel-pop={id} title="Open in its own window" aria-label={`Open ${title} in its own window`} onClick={() => ops.pop(id, title)}><UiIcon name="Own window" size={15} /></button>}
    <button className="iconbtn pbtn" data-panel-close={id} title={onClose ? 'Remove from selection' : 'Close panel'} aria-label={`Close ${title}`} onClick={onClose ?? (() => ops?.close(id as StaticPanelId))}><XIcon /></button>
  </>
}
const Head = ({ id, title, ops }: { id: StaticPanelId; title: string; ops: PanelOps }) =>
  <div className="colhead" data-drag-handle title="Drag to move this panel"><span>{title}</span><span className="grow" /><PanelButtons id={id} title={PANEL_TITLES[id]} ops={ops} /><HelpButton topic={id} /></div>

/** Selected effects that are shown as docked columns (pinned ones live in their own window). */
function dockedSel(model: EditModel, pinned: Set<number>) {
  return [...model.selected].map(u => model.get(u)).filter((f): f is Fx => !!f && !pinned.has(f.uid))
}
export const onModel = (m: EditModel, f: Fx) => `${f.name} on ${m.rows[f.row]?.name ?? ''}`
export function snapFor(model: EditModel, paletteSel: string | null, selFx: Fx | null): PanelSnap {
  return { title: selFx ? onModel(model, selFx) : 'No effect selected', fx: selFx ? lite(selFx) : null, aboutName: selFx?.name ?? paletteSel, editable: model.editable,
    values: selFx ? model.valuesOf(selFx.uid) : null, locked: !!selFx?.locked, real: model.real }
}
export function dockedStatics(panels: LayoutPrefs['panels'], variant: 'four' | 'three' | 'stack', order?: BandId[]): StaticPanelId[] {
  const all = order ? order.filter((x): x is StaticPanelId => x !== 'preview') : STATIC_PANELS
  return all.filter(id => panels[id] === 'docked' && !(variant === 'three' && id === 'about'))
}
/** How many columns/sections the settings band would show (0 = band collapses). */
export function bandCount(model: EditModel, pinned: Set<number>, panels: LayoutPrefs['panels'], variant: 'four' | 'three' | 'stack'): number {
  const sel = dockedSel(model, pinned)
  return sel.length >= 2 ? Math.min(sel.length, 5) : dockedStatics(panels, variant).length
}

/** variant 'four' = columns in the effects row layout, 'three' = no About (panel + window), 'stack' = one 320px scroller. */
export function SettingsColumns({ model, paletteSel, variant, panels, pinned, ops, order, previewSlot, onOrder }: {
  model: EditModel; paletteSel: string | null; variant: 'four' | 'three' | 'stack'
  panels: LayoutPrefs['panels']; pinned: Set<number>; ops: PanelOps
  /** order of the docked panels; previewSlot = the docked house preview, placed among the columns ('four' only); onOrder gets the new order of the panels shown */
  order: BandId[]; previewSlot?: ReactNode; onOrder: (shown: BandId[]) => void
}) {
  const prev = previewSlot ? <div className="dockwrap" data-drag-id="preview">{previewSlot}</div> : null
  const drag = (e: React.PointerEvent<HTMLElement>) => panelDragStart(e, onOrder)
  const sel = dockedSel(model, pinned)
  const fx = sel[0] ?? (model.selected.size ? model.get([...model.selected][0]) ?? null : null)
  const snap = snapFor(model, paletteSel, fx)
  const ctx = fx ? modelCtx(model, fx.uid) : null
  if (sel.length >= 2) {
    const shown = sel.slice(0, 4), more = sel.length - shown.length
    return (<>
      <div className="cols multi" data-cols={shown.length + (more ? 1 : 0)}>
        {shown.map(f => (
          <section key={f.uid} className="col" data-effect-col={f.uid}>
            <div className="colhead"><EffectPic name={f.name} size={22} /><span className="trunc">{onModel(model, f)}</span><span className="grow" />
              <PanelButtons id={`effect:${f.uid}`} title={onModel(model, f)} ops={ops} onClose={() => model.select(f.uid, 'toggle')} /></div>
            <div className="colbody"><PanelBody id={`effect:${f.uid}`} snap={snapFor(model, null, f)} ctx={modelCtx(model, f.uid)} /></div>
          </section>))}
        {more > 0 && <section className="col more"><div className="colbody center">+{more} more selected</div></section>}
      </div>{prev}</>)
  }
  const ids = dockedStatics(panels, variant, order)
  if (!ids.length) return prev
  const titleOf = (id: StaticPanelId) => (id === 'settings' ? snap.title : PANEL_TITLES[id])
  if (variant === 'stack') return (
    <div className="stack" data-dropzone="y" onPointerDown={drag}>
      {ids.map(id => <section key={id} data-panel-col={id} data-drag-id={id}><Head id={id} title={titleOf(id)} ops={ops} /><PanelBody id={id} snap={snap} ctx={ctx} /></section>)}
    </div>)
  return (
    <div className={'cols ' + variant} data-cols={ids.length} data-dropzone="x" onPointerDown={drag}>
      {order.filter(id => id === 'preview' ? !!prev : ids.includes(id)).map(id => id === 'preview' ? <div key={id} className="dockwrap" data-drag-id="preview">{previewSlot}</div>
        : <section key={id} className="col" data-panel-col={id} data-drag-id={id}><Head id={id} title={titleOf(id)} ops={ops} /><div className="colbody"><PanelBody id={id} snap={snap} ctx={ctx} /></div></section>)}
    </div>)
}
