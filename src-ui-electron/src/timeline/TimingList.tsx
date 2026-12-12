import { useEffect, useReducer, useRef } from 'react'
import type { EditModel } from '../editing'
import type { TimelineUi } from './state'
import { UiIcon } from '../effects/icon'

/** In-app list of every timing track: name or box = on/off (guides + snapping), eye = row hidden. */
export function TimingList({ model, ui, onClose }: { model: EditModel; ui: TimelineUi; onClose: () => void }) {
  const doneRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { doneRef.current?.focus() }, [])
  const [, bump] = useReducer((n: number) => n + 1, 0)
  useEffect(() => ui.subscribe(bump), [ui])
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true) }, [onClose])
  const names = model.rows.filter(r => r.type === 'timing').map(r => r.name)
  return (
    <div className="modalback" onPointerDown={onClose}>
      <div className="modal timinglist" role="dialog" aria-label="Timing tracks" onPointerDown={e => e.stopPropagation()}>
        <h2>Timing tracks</h2>
        <p>A track that is on draws guide lines through the rows and effects snap to its marks. The eye hides the row itself.</p>
        <div className="tl-actions"><button onClick={() => ui.setAllOn(names, true)} data-testid="all-on">All on</button><button onClick={() => ui.setAllOn(names, false)} data-testid="all-off">All off</button></div>
        <div className="tl-rows">
          {names.length === 0 && <div className="dim">This sequence has no timing tracks.</div>}
          {names.map((n, i) => {
            const hidden = ui.data.hiddenTracks.includes(n)
            return (
              <div key={n} className="tl-row" data-track-item={n} style={{ ['--tc' as string]: ui.colorOf(n) }}>
                <label className="tname" htmlFor={'tli-' + i}><UiIcon name="Timing track" size={14} /><span className="nm">{n || '(unnamed)'}</span></label>
                <button className={'eye always' + (hidden ? ' off' : '')} aria-label={(hidden ? 'Show row ' : 'Hide row ') + n} aria-pressed={!hidden} title={hidden ? 'Show this row' : 'Hide this row'} onClick={() => ui.toggleTrackHidden(n)}><UiIcon name="Show or hide" size={16} /></button>
                <span className="tcheck"><input id={'tli-' + i} type="checkbox" checked={ui.isOn(n)} onChange={() => ui.toggleOn(n)} /><label htmlFor={'tli-' + i} className="box" aria-hidden /></span>
              </div>)
          })}
        </div>
        <div className="row"><button ref={doneRef} className="primary" onClick={onClose}>Done</button></div>
      </div>
    </div>
  )
}
