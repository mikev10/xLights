import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_LAYOUT, type LoadedShow, OpenResult, PreviewNodes, RenderState, SequenceFile } from './shared/types'
import { Player } from './playback'
import { Preview } from './Preview'
import { Timeline, fmtMs, type DropBus } from './Timeline'
import { TimelineUi } from './timeline/state'
import { Waveform } from './timeline/waveform'
import { TimingList } from './timeline/TimingList'
import { helpFor } from './help'
import { HelpButton } from './HelpButton'
import { EditModel } from './editing'
import { UiIcon } from './effects/icon'
import { EffectsRow } from './effects/EffectsRow'
import { EffectsPanel } from './effects/EffectsPanel'
import { SettingsColumns } from './settings/SettingsColumns'
import { PanelButtons, bandCount, snapFor, lite, onModel, type PanelOps, type PanelSnap } from './settings/SettingsColumns'
import { STATIC_PANELS, type BandId, type PanelId, type StaticPanelId } from './shared/types'
import { mergeOrder } from './layout/panelDrag'
import { MenuBar, type BarMenu } from './menus/MenuBar'
import type { MenuItem } from './menus/ContextMenu'
import { usePreview3d } from './layout/preview3d'
import { useHousePicture } from './layout/housePicture'
import { PANEL_TITLES } from './shared/types'
import { getLayout, setLayout, onLayoutChanged, sendPlayhead, sendPreviewName, type LayoutPrefs } from './layout/prefs'
import { EditTools, Transport, type TimelineApi } from './Toolbar'

type Stage = 'welcome' | 'pick' | 'working' | 'ready' | 'error'
const FALLBACK_LAYOUT: LayoutPrefs = DEFAULT_LAYOUT

export function App() {
  const [stage, setStage] = useState<Stage>('welcome')
  const [show, setShow] = useState<LoadedShow | null>(null)
  const [seq, setSeq] = useState<SequenceFile | null>(null)
  const [status, setStatus] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [player, setPlayer] = useState<Player | null>(null)
  const [nodes, setNodes] = useState<PreviewNodes | null>(null)
  const [previewName, setPreviewName] = useState('')
  const [open, setOpen] = useState<OpenResult | null>(null)
  const [model, setModel] = useState<EditModel | null>(null)
  const [names, setNames] = useState<string[]>([])
  const [paletteSel, setPaletteSel] = useState<string | null>(null)
  const [tlH, setTlH] = useState(340)
  const [bandH, setBandH] = useState<number | null>(() => { const v = Number(localStorage.getItem('xl.bandH')); return v >= 110 && v <= 420 ? v : null })
  const [refreshing, setRefreshing] = useState(false)
  const [closeAsk, setCloseAsk] = useState(false)
  const [pending, setPending] = useState<(() => void) | null>(null) // an action waiting on "save your changes?"
  const [info, setInfo] = useState<'keys' | 'about' | null>(null)
  const [three, setThree] = usePreview3d()
  const [housePic, setHousePic] = useHousePicture()
  const jumpMark = (dir: 1 | -1) => {
    const p = playerRef.current, tp = modelRef.current?.timingPts; if (!p || !tp?.length) return
    const t = p.timeMs; let to: number | undefined
    if (dir > 0) to = tp.find(x => x > t + 1); else for (let i = tp.length - 1; i >= 0; i--) if (tp[i] < t - 1) { to = tp[i]; break }
    if (to !== undefined) p.seek(to)
  }
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const [, force] = useState(0)
  const [layout, setLayoutState] = useState<LayoutPrefs>(FALLBACK_LAYOUT)
  const [query, setQuery] = useState('')
  const [tlUi, setTlUi] = useState<TimelineUi | null>(null)
  const [wave, setWave] = useState<Waveform | null>(null)
  const [audioName, setAudioName] = useState('')
  const [listOpen, setListOpen] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const [aboutFx, setAboutFx] = useState<string | null>(null)
  const [snap, setSnap] = useState(true)
  const [pinned, setPinned] = useState<Set<number>>(new Set())
  const [previewHidden, setPreviewHiddenState] = useState(() => localStorage.getItem('xl.previewHidden') === '1')
  const setPreviewHidden = (v: boolean) => { localStorage.setItem('xl.previewHidden', v ? '1' : '0'); setPreviewHiddenState(v) }
  const snapRef = useRef(true)
  const tlApi = useRef<TimelineApi>({})
  const playerRef = useRef<Player | null>(null)
  const modelRef = useRef<EditModel | null>(null)
  const paletteRef = useRef<string | null>(null)
  const bus = useRef<DropBus>({})
  const reRenderState = useRef({ running: false, again: false, count: 0 })

  paletteRef.current = paletteSel; snapRef.current = snap
  const fail = (e: unknown) => { setError(String((e as Error)?.message ?? e)); setStage('error') }
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(t => (t === m ? '' : t)), 4000) }

  const reRender = useCallback(async () => {
    const st = reRenderState.current, p = playerRef.current
    if (!p) return
    if (st.running) { st.again = true; return }
    st.running = true
    try {
      do {
        st.again = false
        setRefreshing(true)
        if (await window.xl.render()) { await p.loadFrames(window.xl.getFrames, () => {}); st.count++; ;(window as any).__xl.renders = st.count }
      } while (st.again)
    } catch (e) { say('Re-render failed: ' + String((e as Error).message ?? e)) }
    finally { st.running = false; setRefreshing(false) }
  }, [])

  const loadShow = useCallback(async (dir: string) => {
    setStage('working'); setStatus('Loading show…'); setProgress(null)
    try { const s = await window.xl.loadShow(dir); setShow(s); setStage('pick'); return s } catch (e) { fail(e) }
  }, [])

  const openSeq = useCallback(async (f: SequenceFile) => {
    setSeq(f); setStage('working'); setProgress(null)
    try { const r = (JSON.parse(localStorage.getItem('xl.recent') ?? '[]') as string[]).filter(p => p !== f.path); localStorage.setItem('xl.recent', JSON.stringify([f.path, ...r].slice(0, 8))) } catch { /* not important */ }
    playerRef.current?.dispose(); playerRef.current = null; setPlayer(null); setNodes(null)
    modelRef.current?.dispose(); modelRef.current = null; setModel(null); setTlUi(null); setWave(null)
    try {
      setStatus('Opening sequence…')
      const r = await window.xl.openSequence(f.path)
      setOpen(r)
      setStatus('Rendering…')
      if (!(await window.xl.render())) throw new Error('Render failed')
      setStatus('Loading preview…')
      const n = await window.xl.getPreviewNodes(r.preview || undefined)
      if (!n) throw new Error('Preview not found: ' + r.preview)
      setPreviewName(r.preview)
      const p = new Player(r.info, r.hasAudio ? window.xl.audioUrl : null)
      playerRef.current = p
      setStatus('Loading frames…'); setProgress(0)
      await p.loadFrames(window.xl.getFrames, setProgress)
      const editable = r.capabilities.edit !== 'none' && !!r.elements
      const m = new EditModel(r.elements ?? [], editable, r.info.frameMs, r.info.durationMs, () => { void reRender() })
      modelRef.current = m; m.real = r.capabilities.edit === 'real'
      m.onMessage = say
      const wv = new Waveform(() => {}); void wv.load(r.hasAudio ? window.xl.audioUrl : null)
      setWave(wv); setTlUi(new TimelineUi(f.path))
      setAudioName((r.info.mediaFile || '').split(/[\\/]/).pop()!.replace(/\.[^.]+$/, ''))
      if (editable) setNames(await window.xl.getEffectNames())
      const eff = (r.elements ?? []).reduce((a, e) => a + e.layers.reduce((b, l) => b + l.length, 0), 0)
      reRenderState.current.count = 0
      ;(window as any).__xl = { player: p, model: m, wave: wv, status: 'ready', renders: 0,
        diag: { caps: r.capabilities, placeholder: n.placeholder, rows: r.elements?.length ?? 0, effects: eff, nodes: n.count, models: n.models.length, previews: r.previews, preview: r.preview },
        frameNonZero: (fr: number) => { const v = p.frameView(fr); if (!v) return -1; let c = 0; for (let i = 0; i < v.length; i++) if (v[i]) c++; return c } }
      setNodes(n); setPlayer(p); setModel(m); setStage('ready')
    } catch (e) { fail(e) }
  }, [reRender])

  useEffect(() => {
    (async () => {
      const a = await window.xl.startupArgs()
      if (!a.show) return
      const s = await loadShow(a.show)
      if (s && a.sequence) {
        const want = a.sequence.replace(/\\/g, '/').toLowerCase()
        openSeq(s.sequences.find(x => x.path.replace(/\\/g, '/').toLowerCase() === want || x.name.toLowerCase() === want)
          ?? { name: a.sequence.split(/[\\/]/).pop()!, path: a.sequence })
      }
    })()
  }, [loadShow, openSeq])

  useEffect(() => { void getLayout().then(setLayoutState); return onLayoutChanged(setLayoutState) }, [])
  const changeLayout = (p: Partial<LayoutPrefs>) => { void setLayout(p).then(setLayoutState) }
  const setPanel = (id: StaticPanelId, v: 'docked' | 'closed') => {
    if (layout.panels[id] === 'window') void window.xl.closePanel(id)
    void setLayout({ panels: { [id]: v } }).then(setLayoutState)
  }
  const unpin = (uid: number) => setPinned(p => { if (!p.has(uid)) return p; const n = new Set(p); n.delete(uid); return n })
  const ops: PanelOps = {
    pop: (id, title) => {
      if (id.startsWith('effect:')) setPinned(p => new Set(p).add(Number(id.slice(7))))
      void window.xl.openPanel(id, title)
    },
    close: id => setPanel(id, 'closed'),
  }
  useEffect(() => window.xl.onPanelClosed(id => { if (id.startsWith('effect:')) unpin(Number(id.slice(7))) }), [])
  useEffect(() => window.xl.onPanelAction((id, a) => {
    const act = a as { type?: string; uid?: number; key?: string; value?: string; def?: string; slot?: number; p?: { color?: string; enabled?: boolean } } | null
    if (act?.type === 'set' && model && act.uid !== undefined) { model.setSetting(act.uid, act.key!, act.value!, act.def); return }
    if (act?.type === 'palette' && model && act.uid !== undefined) { model.setPalette(act.uid, act.slot!, act.p!); return }
    if (act?.type !== 'dock') return
    if (id.startsWith('effect:')) { unpin(Number(id.slice(7))); void window.xl.closePanel(id) } else setPanel(id as StaticPanelId, 'docked')
  }))
  // keep every open panel window in step with the model (plain snapshots, only sent when they change)
  const sentRef = useRef<Map<string, string>>(new Map())
  useEffect(() => {
    if (!model) return
    const first = model.selected.size ? model.get([...model.selected][0]) : null
    const sendIf = (id: PanelId, snap: PanelSnap) => { const j = JSON.stringify(snap); if (sentRef.current.get(id) !== j) { sentRef.current.set(id, j); window.xl.sendPanelState(id, snap) } }
    for (const id of STATIC_PANELS) if (layout.panels[id] === 'window') sendIf(id, snapFor(model, paletteSel, first ?? null))
    for (const uid of pinned) {
      const f = model.get(uid)
      if (!f) { unpin(uid); void window.xl.closePanel(('effect:' + uid) as PanelId); continue }
      sendIf(('effect:' + uid) as PanelId, { title: onModel(model, f), fx: lite(f), aboutName: f.name, editable: false, pinned: true, values: model.valuesOf(uid), locked: f.locked, real: model.real })
    }
  })
  // keep a separate preview window in step with playback and the chosen preview
  useEffect(() => {
    if (!player || layout.preview !== 'window') return
    let last = 0
    return player.subscribe(() => { const n = performance.now(); if (n - last >= 16 || !player.playing) { last = n; sendPlayhead(player.timeMs, player.playing) } })
  }, [player, layout.preview])
  useEffect(() => { if (layout.preview === 'window' && previewName) sendPreviewName(previewName) }, [previewName, layout.preview])

  useEffect(() => window.xl.onRenderState((s: RenderState) => { if (s.phase === 'rendering') { setStatus(s.message ?? 'Rendering…'); setRefreshing(true) } else setRefreshing(false) }), [])
  useEffect(() => window.xl.onCloseRequest(() => setCloseAsk(true)), [])

  // model changes -> re-render this component (dirty dot, undo/redo enabled, errors)
  useEffect(() => {
    if (!model) return
    return model.subscribe(() => {
      force(n => n + 1)
      if (model.lastError) { say('The engine refused an edit, so the timeline was reloaded.'); model.lastError = '' }
    })
  }, [model])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      const typing = t instanceof HTMLInputElement && t.type !== 'range' || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement
      const m = modelRef.current, mod = e.ctrlKey || e.metaKey
      if (mod && !e.shiftKey && e.key.toLowerCase() === 's' && m) { e.preventDefault(); void doSave(); return } // Save works wherever the cursor is, also in a text box
      if (typing) return
      if (e.code === 'Space' && playerRef.current && !(t instanceof HTMLInputElement)) { e.preventDefault(); playerRef.current.toggle(); return }
      if (!m) return
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); m.undo() }
      else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); m.redo() }
      else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void doSave() }
      else if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); tlApi.current.copy?.() }
      else if (mod && e.key.toLowerCase() === 'x') { e.preventDefault(); tlApi.current.cut?.() }
      else if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); tlApi.current.paste?.() }
      else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); tlApi.current.duplicate?.() }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); const r = tlApi.current.activeRow?.() ?? -1; if (r >= 0) tlApi.current.selectAllInRow?.(r) }
      else if (mod && e.key === '0') { e.preventDefault(); tlApi.current.fit?.() }
      else if (mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); tlApi.current.zoomBy?.(1.4) }
      else if (mod && e.key === '-') { e.preventDefault(); tlApi.current.zoomBy?.(0.7) }
      else if (!mod && e.key.toLowerCase() === 'h') { e.preventDefault(); tlApi.current.hideActiveRow?.() }
      else if (mod && !e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); jumpMark(e.key === 'ArrowRight' ? 1 : -1) }
      else if (!mod && e.key === 'Home') { e.preventDefault(); playerRef.current?.seek(0) }
      else if (e.shiftKey && !mod && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); tlApi.current.nudgeEnd?.(e.key === 'ArrowRight' ? 1 : -1) }
      else if (e.key === 'F1') { e.preventDefault(); const f = [...m.selected].map(u => m.get(u))[0]; if (f) setAboutFx(f.name) }
      else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); tlApi.current.openMenuAtCursor?.() }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && m.editable) { e.preventDefault(); m.deleteSelected() }
      else if (e.key === 'Escape') { setPaletteSel(null); m.select(null) }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])

  const dirty = !!model?.dirty
  useEffect(() => { window.xl.setDirty(dirty) }, [dirty])
  useEffect(() => { document.title = `${dirty ? '● ' : ''}${seq ? seq.name.replace(/\.xsq$/i, '') + ' - ' : ''}xLights` }, [dirty, seq])

  const changePreview = async (name: string) => {
    const n = await window.xl.getPreviewNodes(name)
    if (!n) return
    setNodes(n); setPreviewName(name); window.xl.setPreviewChoice(name)
  }
  const chooseFolder = async () => { const d = await window.xl.chooseShowFolder(); if (d) loadShow(d) }
  const dragSplit = (_axis: 'y') => (e: React.PointerEvent) => {
    const p0 = e.clientY
    const bandNow = document.querySelector('.lower.compact .band')?.getBoundingClientRect().height
    const v0 = tlH, b0 = bandNow ?? 0
    const move = (ev: PointerEvent) => bandNow !== undefined
      ? setBandH(Math.max(110, Math.min(420, b0 + (ev.clientY - p0))))
      : setTlH(Math.max(100, Math.min(window.innerHeight - 480, v0 + (p0 - ev.clientY))))
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      const b = document.querySelector('.lower.compact .band')?.getBoundingClientRect().height
      if (bandNow !== undefined && b) localStorage.setItem('xl.bandH', String(Math.round(b))) // the chosen height survives a restart
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const doSave = async () => {
    const m = modelRef.current; if (!m) return true
    const ok = await m.save()
    if (!ok) { const why = await window.xl.lastSaveError(); setSaveErr(why || 'The sequence could not be saved.'); await m.refreshDirty() }
    else setSaveErr('')
    return ok
  }
  const closeChoice = async (a: 'save' | 'discard' | 'cancel') => {
    if (a === 'save') {
      const ok = await doSave()
      if (!ok) return
      setCloseAsk(false); await window.xl.closeDecision('discard')
    } else {
      if (a === 'cancel') setCloseAsk(false)
      const r = await window.xl.closeDecision(a)
      if (a === 'discard' && r && !r.closed && r.error) { setSaveErr(r.error); return }
      setCloseAsk(false)
    }
  }

  const ready = stage === 'ready' && player && nodes && model
  const picker = open?.previews ? <select className="previewPick" value={previewName} onChange={e => changePreview(e.target.value)} title="House preview" aria-label="House preview">
    {open.previews.map(p => <option key={p} value={p}>{p}</option>)}</select> : null
  const docked = layout.preview === 'docked'
  const effectProps = { names, editable: !!model?.editable, selected: paletteSel, onSelect: setPaletteSel, bus, query, setQuery }

  const dockedPreview = ready && docked && !previewHidden ? (
    <div className="panel dockprev">
      <div className="panelhead" data-drag-handle={layout.effects === 'row' ? '' : undefined} title={layout.effects === 'row' ? 'Drag to move this panel' : undefined}><span>House preview</span>{picker}<span className="grow" /><PanelButtons id="settings" title="House preview" ops={{ pop: () => changeLayout({ preview: 'window' }), close: () => setPreviewHidden(true) }} /><HelpButton topic="preview" /></div>
      <Preview player={player} nodes={nodes} />
      {layout.effects !== 'row' && <Transport player={player} compact />}
    </div>) : null
  const reorder = (shown: BandId[]) => { const order = mergeOrder(layout.order, shown); setLayoutState(l => ({ ...l, order })); changeLayout({ order }) } // shown at once, saved behind
  const settings = (variant: 'four' | 'three' | 'stack', previewSlot?: React.ReactNode) => ready ? <SettingsColumns model={model} paletteSel={paletteSel} variant={variant} panels={layout.panels} pinned={pinned} ops={ops} order={layout.order} previewSlot={previewSlot} onOrder={reorder} /> : null
  const nCols = (v: 'four' | 'three' | 'stack') => ready ? bandCount(model, pinned, layout.panels, v) : 0
  const band = layout.effects === 'row'
    ? (nCols('four') || dockedPreview) ? <div className="band">{settings('four', dockedPreview)}</div> : null
    : dockedPreview ? <div className="band split">{dockedPreview}{nCols('stack') > 0 && <div className="stackwrap">{settings('stack')}</div>}</div>
      : nCols('three') ? <div className="band">{settings('three')}</div> : null
  const selFx = model && model.selected.size === 1 ? model.get([...model.selected][0]) : null
  const selInfo = selFx ? `${selFx.name}  start ${fmtMs(selFx.startMs)}  end ${fmtMs(selFx.endMs)}  length ${fmtMs(selFx.endMs - selFx.startMs)}` : ''
  const timeline = ready ? (
    <div className="panel tlpanel">
      <div className="panelhead"><span>Timeline</span>
        <span className="hint">{paletteSel ? `Drag on an empty row to draw "${paletteSel}"` : model.editable ? 'Drag an effect here from the Effects area' : 'Read-only'}</span>
        <span className="grow" />{selInfo && <span className="selinfo" data-testid="selinfo">{selInfo}</span>}
        <button className="btn small" onClick={() => setListOpen(true)} data-testid="timing-button"><UiIcon name="Timing track" size={14} /> Timing tracks</button><HelpButton topic="timeline" /></div>
      {tlUi && wave && <Timeline player={player} model={model} ui={tlUi} wave={wave} audioName={audioName} bus={bus} paletteRef={paletteRef} snapRef={snapRef} apiRef={tlApi} onAbout={setAboutFx} openList={() => setListOpen(true)} />}
    </div>) : null
  const compact = layout.effects === 'row'
  const bandPx = bandH ?? 150 // constant: a band that resizes on selection would shift the timeline under the pointer mid-click
  const lower = ready ? (
    <div className={'lower' + (compact && band ? ' compact' : '')} style={{ ['--bandh' as string]: bandPx + 'px', gridTemplateRows: band && compact ? 'auto 5px minmax(0,1fr)' : band ? `minmax(0,1fr) 5px ${tlH}px` : layout.effects === 'row' ? 'auto 0px minmax(0,1fr)' : '0px 0px minmax(0,1fr)' }}>
      <div className="top">{layout.effects === 'row' && <EffectsRow {...effectProps} prefs={layout} onOverflow={o => changeLayout({ overflow: o })} />}{band}</div>
      <div className="splitter" onPointerDown={band ? dragSplit('y') : undefined} style={band ? undefined : { height: 0, overflow: 'hidden' }} />
      {timeline}
    </div>) : null


  // ---- menu bar ----
  const guard = (run: () => void) => { if (dirty) setPending(() => run); else run() }
  const closeSeq = () => {
    playerRef.current?.dispose(); playerRef.current = null; setPlayer(null); setNodes(null)
    modelRef.current?.dispose(); modelRef.current = null; setModel(null); setTlUi(null); setWave(null)
    setSeq(null); setStage(show ? 'pick' : 'welcome')
  }
  const copySeq = async () => {
    if (!seq) return
    const r = await window.xl.copySequence(seq.path)
    if (r && typeof r === 'object') setSaveErr(r.error)
    else if (r) { setToast('Copy saved as ' + r.replace(/^.*[\\/]/, '')); setTimeout(() => setToast(''), 4000) }
  }
  const recent = (() => { try { return (JSON.parse(localStorage.getItem('xl.recent') ?? '[]') as string[]).map(p => show?.sequences.find(s => s.path === p)).filter((s): s is SequenceFile => !!s && s.path !== seq?.path).slice(0, 5) } catch { return [] } })()
  const ed = !!ready && model.editable, nSel = model?.selected.size ?? 0, one = nSel === 1, T = tlApi.current
  const pstate = layout.preview === 'window' ? 'window' : previewHidden ? 'closed' : 'docked'
  const showPreview = (on: boolean) => { setPreviewHidden(!on); if (layout.preview === 'window') changeLayout({ preview: 'docked' }) }
  const SEP: MenuItem = { sep: true }
  const menus: BarMenu[] = [
    { id: 'file', label: 'File', key: 'f', items: [
      { id: 'open-show', label: 'Open show folder…', icon: 'Open show', onSelect: () => guard(() => void chooseFolder()) },
      { id: 'open-seq', label: 'Open sequence…', disabled: !show, onSelect: () => guard(closeSeq) },
      ...recent.map((s, i): MenuItem => ({ id: 'recent-' + i, label: `${i + 1}  ${s.name.replace(/\.xsq$/i, '')}`, onSelect: () => guard(() => void openSeq(s)) })),
      SEP,
      { id: 'save', label: 'Save', icon: 'Save', shortcut: 'Ctrl+S', disabled: !ed || !dirty, onSelect: () => void doSave() },
      { id: 'save-copy', label: dirty ? 'Save a copy… (as last saved)' : 'Save a copy…', disabled: !seq || !ready, onSelect: () => void copySeq() },
      { id: 'close-seq', label: 'Close sequence', disabled: !seq, onSelect: () => guard(closeSeq) },
      SEP,
      { id: 'exit', label: 'Exit', shortcut: 'Alt+F4', onSelect: () => window.close() },
    ] },
    { id: 'edit', label: 'Edit', key: 'e', items: [
      { id: 'undo', label: 'Undo', icon: 'Undo', shortcut: 'Ctrl+Z', disabled: !model?.canUndo, onSelect: () => model?.undo() },
      { id: 'redo', label: 'Redo', icon: 'Redo', shortcut: 'Ctrl+Y', disabled: !model?.canRedo, onSelect: () => model?.redo() },
      SEP,
      { id: 'cut', label: 'Cut', shortcut: 'Ctrl+X', disabled: !ed || !nSel, onSelect: () => T.cut?.() },
      { id: 'copy', label: 'Copy', shortcut: 'Ctrl+C', disabled: !ready || !nSel, onSelect: () => T.copy?.() },
      { id: 'paste', label: 'Paste', shortcut: 'Ctrl+V', disabled: !ed, onSelect: () => T.paste?.() },
      { id: 'duplicate', label: 'Duplicate', shortcut: 'Ctrl+D', disabled: !ed || !nSel, onSelect: () => T.duplicate?.() },
      { id: 'delete', label: 'Delete', shortcut: 'Del', disabled: !ed || !nSel, onSelect: () => model?.deleteSelected() },
      { id: 'select-row', label: 'Select all in this row', shortcut: 'Ctrl+A', disabled: !ready, onSelect: () => { const r = T.activeRow?.() ?? -1; if (r >= 0) T.selectAllInRow?.(r) } },
      SEP,
      { id: 'longer', label: 'Make longer', shortcut: 'Shift+Right', disabled: !ed || !nSel, onSelect: () => T.nudgeEnd?.(1) },
      { id: 'shorter', label: 'Make shorter', shortcut: 'Shift+Left', disabled: !ed || !nSel, onSelect: () => T.nudgeEnd?.(-1) },
      { id: 'snap-start', label: 'Snap start to nearest timing mark', disabled: !ed || !one, onSelect: () => T.snapEdge?.('start') },
      { id: 'snap-end', label: 'Snap end to nearest timing mark', disabled: !ed || !one, onSelect: () => T.snapEdge?.('end') },
    ] },
    { id: 'view', label: 'View', key: 'v', items: [
      { id: 'zoom-in', label: 'Zoom in', icon: 'Zoom in', shortcut: 'Ctrl++', disabled: !ready, onSelect: () => T.zoomBy?.(1.4) },
      { id: 'zoom-out', label: 'Zoom out', icon: 'Zoom out', shortcut: 'Ctrl+-', disabled: !ready, onSelect: () => T.zoomBy?.(0.7) },
      { id: 'zoom-fit', label: 'Fit the whole song', icon: 'Zoom to fit', shortcut: 'Ctrl+0', disabled: !ready, onSelect: () => T.fit?.() },
      SEP,
      ...STATIC_PANELS.map((id): MenuItem => ({ id: 'panel-' + id, label: PANEL_TITLES[id] + (layout.panels[id] === 'window' ? '  (in window)' : ''), check: layout.panels[id] !== 'closed', onSelect: () => setPanel(id, layout.panels[id] === 'closed' ? 'docked' : 'closed') })),
      { id: 'panel-preview', label: 'House preview', check: pstate !== 'closed', onSelect: () => showPreview(pstate === 'closed') },
      { id: 'panel-all', label: 'Show all panels', onSelect: () => { for (const id of STATIC_PANELS) if (layout.panels[id] !== 'docked') setPanel(id, 'docked'); showPreview(true) } },
      { id: 'timing-list', label: 'Timing tracks…', icon: 'Timing track', disabled: !ready, onSelect: () => setListOpen(true) },
      SEP,
      { id: 'layout-effects-row', label: 'Effects in a row along the top', check: layout.effects === 'row', onSelect: () => changeLayout({ effects: 'row' }) },
      { id: 'layout-effects-panel', label: 'Effects in a panel on the left', check: layout.effects === 'panel', onSelect: () => changeLayout({ effects: 'panel' }) },
      { id: 'layout-iconSize-s', label: 'Effect pictures: small', check: layout.iconSize === 's', onSelect: () => changeLayout({ iconSize: 's' }) },
      { id: 'layout-iconSize-m', label: 'Effect pictures: medium', check: layout.iconSize === 'm', onSelect: () => changeLayout({ iconSize: 'm' }) },
      { id: 'layout-iconSize-l', label: 'Effect pictures: large', check: layout.iconSize === 'l', onSelect: () => changeLayout({ iconSize: 'l' }) },
      { id: 'layout-overflow-wrap', label: 'Effects row: show all (several rows)', check: layout.overflow === 'wrap', onSelect: () => changeLayout({ overflow: 'wrap' }) },
      { id: 'layout-overflow-scroll', label: 'Effects row: one row', check: layout.overflow === 'scroll', onSelect: () => changeLayout({ overflow: 'scroll' }) },
      SEP,
      { id: 'layout-preview-docked', label: 'House preview inside the window', check: layout.preview === 'docked', onSelect: () => changeLayout({ preview: 'docked' }) },
      { id: 'layout-preview-window', label: 'House preview in its own window', check: layout.preview === 'window', onSelect: () => changeLayout({ preview: 'window' }) },
      { id: 'pv-3d', label: 'House preview in 3D', check: three, onSelect: () => setThree(!three) },
      { id: 'layout-housePicture', label: 'Show house picture (2D)', check: housePic, onSelect: () => setHousePic(!housePic) },
    ] },
    { id: 'playback', label: 'Playback', key: 'p', items: [
      { id: 'play', label: 'Play or pause', icon: 'Play', shortcut: 'Space', disabled: !ready, onSelect: () => player?.toggle() },
      { id: 'stop', label: 'Stop', icon: 'Stop', disabled: !ready, onSelect: () => { player?.pause(); player?.seek(0) } },
      { id: 'to-start', label: 'Back to start', icon: 'Back to start', shortcut: 'Home', disabled: !ready, onSelect: () => player?.seek(0) },
      SEP,
      { id: 'prev-mark', label: 'Previous timing mark', shortcut: 'Ctrl+Left', disabled: !ready, onSelect: () => jumpMark(-1) },
      { id: 'next-mark', label: 'Next timing mark', shortcut: 'Ctrl+Right', disabled: !ready, onSelect: () => jumpMark(1) },
    ] },
    { id: 'help', label: 'Help', key: 'h', items: [
      { id: 'shortcuts', label: 'Keyboard shortcuts', onSelect: () => setInfo('keys') },
      { id: 'about-fx', label: 'About the selected effect', shortcut: 'F1', disabled: !one, onSelect: () => { const f = model && [...model.selected].map(u => model.get(u))[0]; if (f) setAboutFx(f.name) } },
      SEP,
      { id: 'about', label: 'About xLights Modern', onSelect: () => setInfo('about') },
    ] },
  ]
  const KEYS: [string, string][] = [
    ['Space', 'Play or pause'], ['Home', 'Back to start'], ['Ctrl+Left / Ctrl+Right', 'Previous or next timing mark'],
    ['Ctrl+Z / Ctrl+Y', 'Undo / redo'], ['Ctrl+S', 'Save'], ['Ctrl+X / C / V', 'Cut / copy / paste'], ['Ctrl+D', 'Duplicate'], ['Delete', 'Delete the selected effects'],
    ['Ctrl+A', 'Select all effects in the row'], ['Shift+Right / Shift+Left', 'Make the selected effect longer or shorter by one timing mark'],
    ['Wheel while dragging an effect in', 'Longer or shorter before you drop it'], ['Alt while dragging', 'Ignore timing marks'],
    ['Ctrl+wheel, Ctrl++ / Ctrl+-', 'Zoom the timeline'], ['Ctrl+0', 'Fit the whole song'], ['Shift+wheel', 'Scroll the timeline sideways'],
    ['Over the house preview: + / -', 'Zoom the preview in or out'], ['Over the house preview: 0', 'Show the whole house'], ['Over the house preview: arrows', 'Move the view (2D) or turn it (3D); Shift+arrows move it in 3D'],
    ['H', 'Hide the current row'], ['F1', 'About the selected effect'], ['Menu key / Shift+F10', 'Open the right-click menu'], ['Alt+F, E, V, P, H', 'Open a menu'], ['Escape', 'Cancel / clear the selection'],
  ]

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">xLights</div>
        <MenuBar menus={menus} />
        <div className="crumbs">
          <span>{show?.name ?? 'No show'}</span>
          {seq && <><span className="sep">/</span><strong>{seq.name.replace(/\.xsq$/i, '')}</strong>{dirty && <span className="dirtydot" title="Unsaved changes" />}</>}
        </div>
        {refreshing && <span className="pill" data-testid="rendering"><UiIcon name="Rendering" size={14} className="spin" /> Rendering…</span>}
        <div className="spacer" />
        {ready && <Transport player={player} scrub={false} />}
        {ready && <EditTools model={model} snap={snap} setSnap={setSnap} tl={tlApi} />}
        <div className="spacer" />
        {ready && !docked && picker}
        <button className="btn" onClick={chooseFolder}><UiIcon name="Open show" size={16} /> Open show</button>
        {show && <select value={seq?.path ?? ''} onChange={e => { const f = show.sequences.find(s => s.path === e.target.value); if (f) openSeq(f) }}>
          <option value="" disabled>Sequence…</option>
          {show.sequences.map(s => <option key={s.path} value={s.path}>{s.name}</option>)}
        </select>}
        {ready && model.editable && <button className="btn primary" disabled={!dirty || !!model.saving} onClick={() => void doSave()}><UiIcon name="Save" size={16} /> {model.saving ? 'Saving…' : 'Save'}</button>}
      </header>

      {ready ? (layout.effects === 'panel'
        ? <div className="body panelmode"><EffectsPanel {...effectProps} />{lower}</div>
        : <div className="body">{lower}</div>)
      : (
        <main className="center">
          {stage === 'welcome' && <div className="card"><h1>Open a show</h1><p>Choose your show folder to list its sequences.</p><button className="btn primary" onClick={chooseFolder}>Open show folder</button></div>}
          {stage === 'pick' && show && (
            <div className="card wide"><h1>{show.name}</h1><p>{show.models.length} models · pick a sequence</p>
              <ul className="seqlist">{show.sequences.length === 0 && <li className="dim">No .xsq files in this folder or its Sequences subfolder.</li>}
                {show.sequences.map(s => <li key={s.path}><button onClick={() => openSeq(s)}>{s.name}</button></li>)}</ul></div>)}
          {stage === 'working' && <div className="card"><div className="spinner" /><h2>{status}</h2>
            {progress !== null && <div className="bar"><div style={{ width: `${progress * 100}%` }} /></div>}</div>}
          {stage === 'error' && <div className="card"><h2>Something went wrong</h2><pre>{error}</pre><button onClick={() => setStage(show ? 'pick' : 'welcome')}>Back</button></div>}
        </main>
      )}

      {toast && <div className="toast">{toast}</div>}
      {saveErr && <div className="toast err" role="alert" data-testid="save-error">Could not save: {saveErr} <button className="btn small" onClick={() => setSaveErr('')}>Dismiss</button></div>}
      {listOpen && tlUi && model && <TimingList model={model} ui={tlUi} onClose={() => setListOpen(false)} />}
      {aboutFx && <div className="modalback" onPointerDown={() => setAboutFx(null)}><div className="modal" role="dialog" aria-label="About this effect" onPointerDown={e => e.stopPropagation()}>
        <h2>{aboutFx}</h2>{(() => { const h = helpFor(aboutFx); return <><p><strong>What it does.</strong> {h.what}</p><p><strong>Good for.</strong> {h.when}</p><p><strong>Tip.</strong> {h.tip}</p></> })()}
        <div className="row"><button className="primary" onClick={() => setAboutFx(null)}>Close</button></div></div></div>}
      {pending && <div className="modalback"><div className="modal" role="dialog" aria-label="Unsaved changes">
        <h2>Save your changes first?</h2><p>This sequence has changes that have not been saved.</p>
        <div className="row"><button onClick={() => setPending(null)}>Keep editing</button>
          <button onClick={() => { const run = pending; setPending(null); run() }}>Discard changes</button>
          <button className="primary" onClick={async () => { const run = pending; if (await doSave()) { setPending(null); run() } else setPending(null) }}>Save and continue</button></div></div></div>}
      {info && <div className="modalback" onPointerDown={() => setInfo(null)}><div className={'modal' + (info === 'keys' ? ' keys' : '')} role="dialog" aria-label={info === 'keys' ? 'Keyboard shortcuts' : 'About'} onPointerDown={e => e.stopPropagation()}>
        {info === 'keys' ? <><h2>Keyboard shortcuts</h2><dl className="keylist">{KEYS.map(([k, d]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>)}</dl></>
          : <><h2>xLights Modern</h2><p>A new interface for xLights, built on the xLights core. Version 0.1.0, a work in progress.</p><p>It reads and writes the same show folders and sequences as classic xLights.</p></>}
        <div className="row"><button className="primary" onClick={() => setInfo(null)}>Close</button></div></div></div>}
      {closeAsk && <div className="modalback"><div className="modal" role="dialog" aria-label="Unsaved changes">
        <h2>Save your changes?</h2><p>This sequence has changes that have not been saved. A backup of the original is kept next to the file when you save.</p>
        <div className="row"><button onClick={() => closeChoice('cancel')}>Keep editing</button>
          <button onClick={() => closeChoice('discard')}>Discard changes</button>
          <button className="primary" onClick={() => closeChoice('save')}>Save and close</button></div></div></div>}
    </div>
  )
}
