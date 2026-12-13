// Entry point of a panel window (panel.html?id=<PanelId>): shows one panel, display only.
// State arrives from the main window (onPanelState + getPanelState on mount); actions go back with panelAction.
import '@fontsource/geist/400.css'
import '@fontsource/geist/500.css'
import '@fontsource/geist/600.css'
import './theme.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { PANEL_TITLES, type PanelId, type StaticPanelId } from './shared/types'
import { PanelBody, type PanelSnap } from './settings/SettingsColumns'
import type { EditCtx } from './settings/controls'

declare global { interface Window { __xlPanel?: { id: PanelId | null; state: unknown; updates: number } } }

function PanelWindow() {
  const id = new URLSearchParams(location.search).get('id') as PanelId | null
  const [snap, setSnap] = useState<PanelSnap | null>(null)
  useEffect(() => {
    const dbg: NonNullable<Window['__xlPanel']> = { id, state: null as unknown, updates: 0 }; window.__xlPanel = dbg
    const apply = (s: unknown) => { dbg.state = s; dbg.updates++; setSnap(s as PanelSnap) }
    const off = window.xl.onPanelState(apply)
    window.xl.getPanelState().then(r => { if (r && dbg.updates === 0) apply(r.state) })
    return off
  }, [id])
  if (!id) return null
  const uid = snap?.fx?.uid
  const act = (a: object) => window.xl.panelAction(id, { ...a, uid })
  const ctx: EditCtx | null = snap && uid !== undefined ? { values: snap.values, locked: snap.locked, set: (key, value, def) => act({ type: 'set', key, value, def }), palette: (slot, p) => act({ type: 'palette', slot, p }) } : null
  const title = id.startsWith('effect:') ? (snap?.title ?? 'Effect') : id === 'settings' ? (snap?.title ?? PANEL_TITLES.settings) : PANEL_TITLES[id as StaticPanelId]
  return (
    <div className="panelwin" data-panel-window={id}>
      <div className="colhead"><span data-testid="pw-title">{title}</span>{snap?.pinned && <span className="pintag">Pinned</span>}<span className="grow" />
        <button className="btn small" title="Put this panel back in the main window" onClick={() => window.xl.panelAction(id, { type: 'dock' })}>Dock</button></div>
      <div className="colbody" data-testid="pw-body">{snap ? <PanelBody id={id} snap={snap} ctx={ctx} /> : <p className="dim pad">Waiting for the main window&hellip;</p>}</div>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<PanelWindow />)
