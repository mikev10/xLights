import { app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import * as bridge from './bridge'
import type { LoadedShow, OpenResult, RenderState, SequenceFile } from '../src/shared/types'

function argOf(name: string): string | undefined {
  const i = process.argv.indexOf('--' + name)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const ELECTRON_TEST_USERDATA = argOf('user-data')
if (ELECTRON_TEST_USERDATA) app.setPath('userData', ELECTRON_TEST_USERDATA)

protocol.registerSchemesAsPrivileged([
  { scheme: 'xl-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: false } },
])

let win: BrowserWindow | null = null
let showDir = ''
let mediaFile = ''
let renderRunning: Promise<unknown> | null = null

// Last preview per show folder lives in userData (never in the show folder).
const prefsFile = () => path.join(app.getPath('userData'), 'prefs.json')
function readPrefs(): { previewByShow: Record<string, string> } {
  try { return { previewByShow: {}, ...JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) } } catch { return { previewByShow: {} } }
}
function savePreview(dir: string, name: string) {
  const p = readPrefs(); p.previewByShow[dir.toLowerCase()] = name
  try { fs.mkdirSync(path.dirname(prefsFile()), { recursive: true }); fs.writeFileSync(prefsFile(), JSON.stringify(p)) } catch { /* non-fatal */ }
}

const nativeDir = () => path.join(app.getAppPath(), 'native')
const send = (s: RenderState) => win?.webContents.send('render-state', s)

function listSequences(dir: string): SequenceFile[] {
  const out: SequenceFile[] = []
  for (const d of [dir, path.join(dir, 'Sequences')]) {
    try {
      for (const f of fs.readdirSync(d)) if (/\.xsq$/i.test(f)) out.push({ name: f, path: path.join(d, f) })
    } catch { /* missing dir */ }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

function registerIpc(): void {
  ipcMain.handle('app:args', () => ({ show: argOf('show'), sequence: argOf('sequence') }))
  ipcMain.handle('show:choose', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Open show folder', properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('show:load', (_e, dir: string): LoadedShow => {
    bridge.loadAddon(nativeDir())
    const models = bridge.loadShow(dir)
    showDir = dir
    return { dir, name: path.basename(dir), models, sequences: listSequences(dir) }
  })
  ipcMain.handle('seq:open', (_e, p: string): OpenResult => {
    const info = bridge.openSequence(p, showDir)
    mediaFile = info.mediaFile
    const previews = bridge.getPreviews()
    const want = argOf('preview') ?? readPrefs().previewByShow[showDir.toLowerCase()]
    const preview = previews?.find(n => n === want) ?? previews?.[0] ?? ''
    return { info, hasAudio: !!mediaFile, elements: bridge.getSequenceElements(), capabilities: bridge.capabilities(), previews, preview }
  })
  ipcMain.handle('seq:render', async () => {
    send({ phase: 'rendering', message: 'Rendering sequence…' })
    try {
      const rp = bridge.render(); renderRunning = rp.catch(() => false)
      const ok = await rp; renderRunning = null
      send({ phase: ok ? 'done' : 'error', message: ok ? undefined : 'Render reported failure' })
      return ok
    } catch (e) { send({ phase: 'error', message: String(e) }); throw e }
  })
  ipcMain.handle('seq:nodes', (_e, name?: string) => bridge.getPreviewNodes(name || undefined))
  ipcMain.handle('prefs:preview', (_e, name: string) => savePreview(showDir, name))
  ipcMain.handle('seq:frames', (_e, start: number, count: number) => bridge.getFrames(start, count))
}

function registerMedia(): void {
  // Serves only the currently-open sequence's audio; the URL carries no path.
  protocol.handle('xl-media', req => {
    if (!mediaFile) return new Response('no media', { status: 404 })
    return net.fetch(pathToFileURL(mediaFile).toString(), { headers: req.headers, bypassCustomProtocolHandlers: true })
  })
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440, height: 900, backgroundColor: '#0e1014', title: 'xLights', show: !process.env.XL_HIDDEN,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  win.setMenuBarVisibility(false)
  const dev = process.env.VITE_DEV_SERVER_URL
  if (dev) win.loadURL(dev)
  else win.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'))
}

app.whenReady().then(() => {
  registerIpc(); registerMedia(); createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', async () => {
  // close() is a no-op during a render, so let any render finish first (bounded), then close and quit.
  if (renderRunning) await Promise.race([renderRunning, new Promise(r => setTimeout(r, 30000))])
  bridge.closeSequence(); app.quit()
})
