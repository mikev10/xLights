import { useEffect, useRef, useState } from 'react'
import { UiIcon } from '../effects/icon'
import type { LayoutPrefs } from './prefs'
import { useHousePicture } from './housePicture'
import { PANEL_TITLES, STATIC_PANELS } from '../shared/types'

export type MenuPanelId = (typeof STATIC_PANELS)[number] | 'preview'

type Group = { key: keyof LayoutPrefs; title: string; options: [string, string][] }
const GROUPS: Group[] = [
  { key: 'effects', title: 'Effects', options: [['row', 'Row along the top'], ['panel', 'Panel on the left']] },
  { key: 'preview', title: 'House preview', options: [['docked', 'Inside the window'], ['window', 'In its own window']] },
  { key: 'iconSize', title: 'Picture size', options: [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']] },
  { key: 'overflow', title: 'When the row is too long', options: [['wrap', 'Wrap onto another row'], ['scroll', 'Scroll sideways']] },
]

export function LayoutMenu({ prefs, onChange, previewState, onPanel, onShowAll }: {
  prefs: LayoutPrefs; onChange: (p: Partial<LayoutPrefs>) => void
  previewState: 'docked' | 'window' | 'closed'; onPanel: (id: MenuPanelId, show: boolean) => void; onShowAll: () => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const [pic, setPic] = useHousePicture()
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', down); window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key) }
  }, [open])
  return (
    <div className="layoutmenu" ref={box}>
      <button className="btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}><UiIcon name="Layout" size={16} /> Layout</button>
      {open && <div className="menu" role="menu">
        {GROUPS.map(g => (
          <div key={g.key} className="mgroup" role="group" aria-label={g.title}>
            <div className="mtitle">{g.title}</div>
            {g.options.map(([v, label]) => (
              <button key={v} role="menuitemradio" aria-checked={prefs[g.key] === v} data-layout={`${g.key}:${v}`}
                className={'mopt' + (prefs[g.key] === v ? ' on' : '')} onClick={() => onChange({ [g.key]: v } as Partial<LayoutPrefs>)}>
                <span className="dot" />{label}
              </button>))}
          </div>))}
        <div className="mgroup" role="group" aria-label="House preview picture">
          <button role="menuitemcheckbox" aria-checked={pic} data-layout="housePicture" className={'mcheck' + (pic ? ' on' : '')} onClick={() => setPic(!pic)}><span className="cbox" />Show house picture</button>
        </div>
        <div className="mgroup" role="group" aria-label="Panels">
          <div className="mtitle">Panels</div>
          {([...STATIC_PANELS, 'preview'] as MenuPanelId[]).map(id => {
            const st = id === 'preview' ? previewState : prefs.panels[id], shown = st !== 'closed'
            return (
              <button key={id} role="menuitemcheckbox" aria-checked={shown} data-panel={id} className={'mcheck' + (shown ? ' on' : '')} onClick={() => onPanel(id, !shown)}>
                <span className="cbox" />{id === 'preview' ? 'House preview' : PANEL_TITLES[id]}{st === 'window' && <span className="note">in window</span>}
              </button>)
          })}
          <button className="mcheck" data-panel="all" onClick={onShowAll}>Show all panels</button>
        </div>
      </div>}
    </div>
  )
}
