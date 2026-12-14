import { useEffect, useState, type MutableRefObject } from 'react'
import type { UiIconName } from './icons'
import { UiIcon } from './effects/icon'
import { Player, fmtTime } from './playback'
import type { EditModel } from './editing'

export interface TimelineApi {
  zoomBy?: (f: number) => void; fit?: () => void; zoomTo?: (s: number, e: number) => void
  copy?: () => void; cut?: () => void; paste?: (at?: { row: number; layer: number; ms: number }) => void; duplicate?: () => void
  selectAllInRow?: (row: number) => void; deleteRowEffects?: (row: number) => void
  snapEdge?: (which: 'start' | 'end') => void; stretchToGap?: () => void
  /** Shift+Right / Shift+Left: move the end of the selected effects one step (timing mark, or 0.25 s) later or earlier */
  nudgeEnd?: (dir: 1 | -1) => void
  addSelectedHere?: (row: number, layer: number, ms: number) => void
  hoverInfo?: () => { ms: number; row: number; layer: number } | null
  activeRow?: () => number
  hideActiveRow?: () => void
  openMenuAtCursor?: () => void
}

function useTime(player: Player | null) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!player) return
    let last = 0
    return player.subscribe(() => { const n = performance.now(); if (n - last > 60 || !player.playing) { last = n; setN(x => x + 1) } })
  }, [player])
  return player ? player.timeMs : 0
}

export function IconBtn({ name, title, onClick, disabled, active }: { name: UiIconName; title: string; onClick?: () => void; disabled?: boolean; active?: boolean }) {
  return <button className={'iconbtn' + (active ? ' active' : '')} title={title} aria-label={title} disabled={disabled} onClick={onClick}><UiIcon name={name} size={20} /></button>
}

/** Play / scrub controls; used in the toolbar and under a docked preview. */
export function Transport({ player, compact, scrub = true }: { player: Player; compact?: boolean; scrub?: boolean }) {
  const t = useTime(player)
  return (
    <div className={'transport' + (compact ? ' compact' : '')}>
      <IconBtn name="Back to start" title="Back to start" onClick={() => player.seek(0)} />
      {!compact && <IconBtn name="Step back" title="Step back one frame" onClick={() => player.seek(player.timeMs - player.info.frameMs)} />}
      <button className="iconbtn playbtn" data-testid="play" title="Play / pause (Space)" aria-label="Play or pause" onClick={() => player.toggle()}><UiIcon name={player.playing ? 'Pause' : 'Play'} size={22} /></button>
      {!compact && <IconBtn name="Step forward" title="Step forward one frame" onClick={() => player.seek(player.timeMs + player.info.frameMs)} />}
      <IconBtn name="Stop" title="Stop" onClick={() => { player.pause(); player.seek(0) }} />
      <span className="time">{fmtTime(t)}</span>{!scrub && <span className="dim">/</span>}
      {scrub && <input className="scrub" type="range" min={0} max={player.durationMs} step={player.info.frameMs} value={t} aria-label="Playhead" onChange={e => player.seek(+e.target.value)} />}
      <span className="time dim">{fmtTime(player.durationMs)}</span>
    </div>
  )
}

export function EditTools({ model, snap, setSnap, tl }: { model: EditModel; snap: boolean; setSnap: (b: boolean) => void; tl: MutableRefObject<TimelineApi> }) {
  return (
    <div className="tools">
      <IconBtn name="Undo" title="Undo (Ctrl+Z)" disabled={!model.canUndo} onClick={() => model.undo()} />
      <IconBtn name="Redo" title="Redo (Ctrl+Y)" disabled={!model.canRedo} onClick={() => model.redo()} />
      <IconBtn name="Delete" title="Delete selected (Delete)" disabled={!model.editable || model.selected.size === 0} onClick={() => model.deleteSelected()} />
      <span className="vsep" />
      <IconBtn name="Snap" title={snap ? 'Snapping on (hold Alt to bypass)' : 'Snapping off'} active={snap} onClick={() => setSnap(!snap)} />
      <IconBtn name="Zoom out" title="Zoom out" onClick={() => tl.current.zoomBy?.(0.7)} />
      <IconBtn name="Zoom in" title="Zoom in" onClick={() => tl.current.zoomBy?.(1.4)} />
      <IconBtn name="Zoom to fit" title="Zoom to fit" onClick={() => tl.current.fit?.()} />
    </div>
  )
}
