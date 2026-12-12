import type { MenuItem } from './ContextMenu'
import type { EditModel, Fx } from '../editing'
import type { TimelineUi } from '../timeline/state'
import type { TimelineApi } from '../Toolbar'

export interface MenuEnv {
  model: EditModel; ui: TimelineUi; api: TimelineApi
  timingNames: string[]; lyricNames: Set<string>
  paletteSel: string | null
  about: (name: string) => void; openList: () => void
  seek: (ms: number, play: boolean) => void
  /** where the menu was opened */
  ms: number; row: number; layer: number
}
const SEP: MenuItem = { sep: true }
const later = (id: string, label: string): MenuItem => ({ id, label, later: true })

export function timingRowMenu(e: MenuEnv, name: string): MenuItem[] {
  const lyric = e.lyricNames.has(name)
  return [
    { id: 'track-on', label: 'Track on (guide lines and snapping)', check: e.ui.isOn(name), onSelect: () => e.ui.toggleOn(name) },
    { id: 'hide-row', label: 'Hide this row', icon: 'Show or hide', shortcut: 'H', onSelect: () => e.ui.toggleTrackHidden(name, true) },
    ...(lyric ? [{ id: 'lyric-sub', label: 'Show words and mouth shapes', check: !e.ui.data.collapsedLyrics.includes(name), onSelect: () => e.ui.toggleLyricCollapsed(name) } as MenuItem] : []),
    SEP,
    { id: 'show-all-tracks', label: 'Show all timing tracks', onSelect: () => e.ui.setTracksHidden([], false) },
    { id: 'all-on', label: 'Turn all tracks on', onSelect: () => e.ui.setAllOn(e.timingNames, true) },
    { id: 'all-off', label: 'Turn all tracks off', onSelect: () => e.ui.setAllOn(e.timingNames, false) },
    SEP,
    { id: 'list', label: 'Timing tracks list…', icon: 'Timing track', onSelect: e.openList },
    SEP,
    later('rename-track', 'Rename track'), later('new-track', 'New timing track'), later('import-lyrics', 'Import lyrics'), later('delete-track', 'Delete track'),
  ]
}

export function modelRowMenu(e: MenuEnv, name: string, hasChildren: boolean, collapsed: boolean): MenuItem[] {
  const r = e.row
  return [
    { id: 'hide-row', label: 'Hide this row', icon: 'Show or hide', shortcut: 'H', onSelect: () => e.ui.toggleRowHidden(name, true) },
    { id: 'show-hidden', label: 'Show all hidden rows', disabled: e.ui.data.hiddenRows.length === 0 && !e.ui.data.onlyWithEffects, onSelect: () => e.ui.showAllRows() },
    { id: 'only-fx', label: 'Show only rows with effects', check: e.ui.data.onlyWithEffects, onSelect: () => e.ui.setOnlyWithEffects(!e.ui.data.onlyWithEffects) },
    SEP,
    { id: 'expand', label: 'Expand group', disabled: !hasChildren || !collapsed, onSelect: () => e.ui.toggleGroupCollapsed(name, false) },
    { id: 'collapse', label: 'Collapse group', disabled: !hasChildren || collapsed, onSelect: () => e.ui.toggleGroupCollapsed(name, true) },
    SEP,
    { id: 'select-row', label: 'Select all effects in this row', icon: 'Select', shortcut: 'Ctrl+A', onSelect: () => e.api.selectAllInRow?.(r) },
    { id: 'delete-row', label: 'Delete all effects in this row', icon: 'Delete', disabled: !e.model.editable, onSelect: () => e.api.deleteRowEffects?.(r) },
    SEP,
    later('add-layer', 'Add a layer'), later('preview-only', 'Preview only this model'),
  ]
}

export function effectMenu(e: MenuEnv, fx: Fx): MenuItem[] {
  const ed = e.model.editable, one = e.model.selected.size === 1
  return [
    { id: 'cut', label: 'Cut', icon: 'Cut', shortcut: 'Ctrl+X', disabled: !ed, onSelect: () => e.api.cut?.() },
    { id: 'copy', label: 'Copy', icon: 'Copy', shortcut: 'Ctrl+C', onSelect: () => e.api.copy?.() },
    { id: 'paste', label: 'Paste', icon: 'Paste', shortcut: 'Ctrl+V', disabled: !ed || !e.model.clip, onSelect: () => e.api.paste?.({ row: e.row, layer: e.layer, ms: e.ms }) },
    { id: 'duplicate', label: 'Duplicate', icon: 'Copy', shortcut: 'Ctrl+D', disabled: !ed, onSelect: () => e.api.duplicate?.() },
    { id: 'delete', label: 'Delete', icon: 'Delete', shortcut: 'Del', disabled: !ed, onSelect: () => e.model.deleteSelected() },
    SEP,
    { id: 'snap-start', label: 'Snap start to nearest mark', icon: 'Snap', disabled: !ed || !one || e.model.timingPts.length === 0, onSelect: () => e.api.snapEdge?.('start') },
    { id: 'snap-end', label: 'Snap end to nearest mark', icon: 'Snap', disabled: !ed || !one || e.model.timingPts.length === 0, onSelect: () => e.api.snapEdge?.('end') },
    { id: 'stretch', label: 'Stretch to fill the gap', disabled: !ed || !one, onSelect: () => e.api.stretchToGap?.() },
    SEP,
    { id: 'zoom-fx', label: 'Zoom to this effect', icon: 'Zoom in', onSelect: () => e.api.zoomTo?.(fx.startMs, fx.endMs) },
    { id: 'about', label: 'About this effect', icon: 'Info', shortcut: 'F1', onSelect: () => e.about(fx.name) },
    SEP,
    later('lock', 'Lock'),
  ]
}

export function emptyMenu(e: MenuEnv): MenuItem[] {
  const ed = e.model.editable && e.row >= 0 && !e.model.isTiming(e.row)
  return [
    { id: 'paste-here', label: 'Paste here', icon: 'Paste', shortcut: 'Ctrl+V', disabled: !ed || !e.model.clip, onSelect: () => e.api.paste?.({ row: e.row, layer: e.layer, ms: e.ms }) },
    { id: 'add-here', label: e.paletteSel ? `Add ${e.paletteSel} here` : 'Add selected effect here', disabled: !ed || !e.paletteSel, onSelect: () => e.api.addSelectedHere?.(e.row, e.layer, e.ms) },
    SEP,
    { id: 'play-here', label: 'Play from here', icon: 'Play', onSelect: () => e.seek(e.ms, true) },
    { id: 'move-here', label: 'Move playhead here', onSelect: () => e.seek(e.ms, false) },
    SEP,
    { id: 'zoom-in', label: 'Zoom in', icon: 'Zoom in', shortcut: 'Ctrl +', onSelect: () => e.api.zoomBy?.(1.4) },
    { id: 'zoom-out', label: 'Zoom out', icon: 'Zoom out', shortcut: 'Ctrl -', onSelect: () => e.api.zoomBy?.(0.7) },
    { id: 'fit', label: 'Fit whole song', icon: 'Zoom to fit', shortcut: 'Ctrl+0', onSelect: () => e.api.fit?.() },
    SEP,
    later('timing-mark', 'Add a timing mark here'), later('loop-range', 'Loop this range'),
  ]
}
