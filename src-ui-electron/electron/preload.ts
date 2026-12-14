import { contextBridge, ipcRenderer } from 'electron'
import type { XlApi, RenderState, LayoutPrefs, PlayheadMsg, PanelId } from '../src/shared/types'

const api: XlApi = {
  startupArgs: () => ipcRenderer.invoke('app:args'),
  chooseShowFolder: () => ipcRenderer.invoke('show:choose'),
  copySequence: p => ipcRenderer.invoke('seq:copy', p),
  loadShow: dir => ipcRenderer.invoke('show:load', dir),
  openSequence: p => ipcRenderer.invoke('seq:open', p),
  render: () => ipcRenderer.invoke('seq:render'),
  getPreviewNodes: name => ipcRenderer.invoke('seq:nodes', name),
  setPreviewChoice: name => ipcRenderer.invoke('prefs:preview', name),
  getFrames: (start, count) => ipcRenderer.invoke('seq:frames', start, count),
  onRenderState: cb => {
    const h = (_: unknown, s: RenderState) => cb(s)
    ipcRenderer.on('render-state', h)
    return () => ipcRenderer.removeListener('render-state', h)
  },
  getEffectNames: () => ipcRenderer.invoke('edit:names'),
  getElements: () => ipcRenderer.invoke('edit:elements'),
  addEffect: (el, l, n, s, e) => ipcRenderer.invoke('edit:add', el, l, n, s, e),
  moveEffect: (id, el, l, s, e) => ipcRenderer.invoke('edit:move', id, el, l, s, e),
  copyEffect: (id, el, l, s) => ipcRenderer.invoke('edit:copy', id, el, l, s),
  getEffectControls: n => ipcRenderer.invoke('edit:controls', n),
  getEffectValues: id => ipcRenderer.invoke('edit:values', id),
  setEffectSetting: (id, k, v) => ipcRenderer.invoke('edit:set', id, k, v),
  setEffectPalette: (id, slot, p) => ipcRenderer.invoke('edit:palette', id, slot, p),
  setEffectFades: (id, i, o) => ipcRenderer.invoke('edit:fades', id, i, o),
  deleteEffect: id => ipcRenderer.invoke('edit:delete', id),
  isDirty: () => ipcRenderer.invoke('edit:dirty'),
  saveSequence: () => ipcRenderer.invoke('edit:save'),
  setDirty: d => ipcRenderer.send('app:dirty', d),
  onCloseRequest: cb => { const h = () => cb(); ipcRenderer.on('close-request', h); return () => ipcRenderer.removeListener('close-request', h) },
  closeDecision: a => ipcRenderer.invoke('app:close-decision', a),
  lastSaveError: () => ipcRenderer.invoke('edit:save-error'),
  getLayout: () => ipcRenderer.invoke('layout:get'),
  setLayout: patch => ipcRenderer.invoke('layout:set', patch),
  onLayoutChanged: cb => { const h = (_: unknown, p: LayoutPrefs) => cb(p); ipcRenderer.on('layout-changed', h); return () => ipcRenderer.removeListener('layout-changed', h) },
  sendPlayhead: (t, p) => ipcRenderer.send('preview:playhead', t, p),
  sendPreviewName: n => ipcRenderer.send('preview:name', n),
  onPlayhead: cb => { const h = (_: unknown, m: PlayheadMsg) => cb(m); ipcRenderer.on('playhead', h); return () => ipcRenderer.removeListener('playhead', h) },
  onPreviewName: cb => { const h = (_: unknown, n: string) => cb(n); ipcRenderer.on('preview-name', h); return () => ipcRenderer.removeListener('preview-name', h) },
  openPanel: (id, title) => ipcRenderer.invoke('panel:open', id, title),
  closePanel: id => ipcRenderer.invoke('panel:close', id),
  sendPanelState: (id, state) => ipcRenderer.send('panel:state', id, state),
  onPanelState: cb => { const h = (_: unknown, s: unknown) => cb(s); ipcRenderer.on('panel-state', h); return () => ipcRenderer.removeListener('panel-state', h) },
  getPanelState: () => ipcRenderer.invoke('panel:get-state'),
  onPanelClosed: cb => { const h = (_: unknown, id: PanelId) => cb(id); ipcRenderer.on('panel-closed', h); return () => ipcRenderer.removeListener('panel-closed', h) },
  panelAction: (id, action) => ipcRenderer.send('panel:action', id, action),
  onPanelAction: cb => { const h = (_: unknown, id: PanelId, a: unknown) => cb(id, a); ipcRenderer.on('panel-action', h); return () => ipcRenderer.removeListener('panel-action', h) },
  getPreviewInfo: () => ipcRenderer.invoke('preview:info'),
  audioUrl: 'xl-media://current/audio',
}
contextBridge.exposeInMainWorld('xl', api)
