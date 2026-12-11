import { contextBridge, ipcRenderer } from 'electron'
import type { XlApi, RenderState } from '../src/shared/types'

const api: XlApi = {
  startupArgs: () => ipcRenderer.invoke('app:args'),
  chooseShowFolder: () => ipcRenderer.invoke('show:choose'),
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
  audioUrl: 'xl-media://current/audio',
}
contextBridge.exposeInMainWorld('xl', api)
