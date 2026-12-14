import { app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import * as bridge from './bridge'
import type { LayoutPrefs, LoadedShow, OpenResult, RenderState, SequenceFile, PreviewNodes } from '../src/shared/types'
import { DEFAULT_LAYOUT, STATIC_PANELS, PANEL_TITLES } from '../src/shared/types'
import type { PanelId, StaticPanelId } from '../src/shared/types'

function argOf(name: string): string | undefined {
  const i = process.argv.indexOf('--' + name)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const ELECTRON_TEST_USERDATA = argOf('user-data')
if (ELECTRON_TEST_USERDATA) app.setPath('userData', ELECTRON_TEST_USERDATA)

protocol.registerSchemesAsPrivileged([
  { scheme: 'xl-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: false, corsEnabled: true } },
])

let win: BrowserWindow | null = null
let showDir = ''
let mediaFile = ''
let closing = false
let uiDirty = false // renderer-side dirty flag (covers edits still in flight to the addon)
let renderRunning: Promise<unknown> | null = null

// Preferences live in userData (never in the show folder).
type Bounds = { x: number; y: number; width: number; height: number }
interface Prefs { previewByShow: Record<string, string>; layout: LayoutPrefs; previewBounds?: Bounds; panelBounds?: Record<string, Bounds> }
const prefsFile = () => path.join(app.getPath('userData'), 'prefs.json')
function readPrefs(): Prefs {
  const base: Prefs = { previewByShow: {}, layout: { ...DEFAULT_LAYOUT } }
  try {
    const j = JSON.parse(fs.readFileSync(prefsFile(), 'utf8'))
    return { ...base, ...j, layout: sanitizeLayout({ ...DEFAULT_LAYOUT, ...(j.layout ?? {}), panels: { ...DEFAULT_LAYOUT.panels, ...(j.layout?.panels ?? {}) } }) }
  } catch { return base }
}
function writePrefs(p: Prefs) {
  try { fs.mkdirSync(path.dirname(prefsFile()), { recursive: true }); fs.writeFileSync(prefsFile(), JSON.stringify(p)) } catch { /* non-fatal */ }
}
function savePreview(dir: string, name: string) {
  const p = readPrefs(); p.previewByShow[dir.toLowerCase()] = name; writePrefs(p)
}
function sanitizeLayout(l: LayoutPrefs): LayoutPrefs {
  const pick = <T extends string>(v: unknown, ok: readonly T[], d: T): T => (ok as readonly unknown[]).includes(v) ? v as T : d
  return {
    effects: pick(l.effects, ['row', 'panel'], DEFAULT_LAYOUT.effects),
    preview: pick(l.preview, ['window', 'docked'], DEFAULT_LAYOUT.preview),
    iconSize: pick(l.iconSize, ['s', 'm', 'l'], DEFAULT_LAYOUT.iconSize),
    overflow: pick(l.overflow, ['wrap', 'scroll'], DEFAULT_LAYOUT.overflow),
    panels: Object.fromEntries(STATIC_PANELS.map(id => [id, pick((l.panels ?? {})[id], ['docked', 'window', 'closed'], 'docked')])) as LayoutPrefs['panels'],
    order: (() => { const all = DEFAULT_LAYOUT.order; const got = Array.isArray(l.order) ? l.order.filter((x, i, a) => all.includes(x) && a.indexOf(x) === i) : []; return [...got, ...all.filter(x => !got.includes(x))] })(),
  }
}
let layout: LayoutPrefs = sanitizeLayout({ ...DEFAULT_LAYOUT })

const nativeDir = () => path.join(app.getAppPath(), 'native')
const allWindows = () => [win, previewWin, ...panelWins.values()].filter((w): w is BrowserWindow => !!w && !w.isDestroyed())
const send = (s: RenderState) => allWindows().forEach(w => w.webContents.send('render-state', s))
let previewWin: BrowserWindow | null = null
const appClosedPreview = new WeakSet<BrowserWindow>()
let seqOpen = false
let curPreviewName = ''
let lastSaveError = ''
const page = (name: string): [string, boolean] => process.env.VITE_DEV_SERVER_URL
  ? [new URL(name, process.env.VITE_DEV_SERVER_URL).toString(), true] : [path.join(app.getAppPath(), 'dist', name), false]
function loadPage(w: BrowserWindow, name: string) { const [u, isUrl] = page(name); return isUrl ? w.loadURL(u) : w.loadFile(u) }

function openPreviewWindow(): void {
  if (previewWin && !previewWin.isDestroyed()) return
  const b = readPrefs().previewBounds
  previewWin = new BrowserWindow({
    width: b?.width ?? 960, height: b?.height ?? 600, x: b?.x, y: b?.y, minWidth: 320, minHeight: 200,
    backgroundColor: '#0a0a0a', title: 'xLights - House Preview', show: !process.env.XL_HIDDEN,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  const w = previewWin
  w.setMenuBarVisibility(false)
  let boundsTimer: NodeJS.Timeout | null = null
  const saveBounds = () => {
    if (boundsTimer) clearTimeout(boundsTimer)
    boundsTimer = setTimeout(() => { if (w.isDestroyed() || w.isMinimized()) return; const p = readPrefs(); p.previewBounds = w.getBounds(); writePrefs(p) }, 400)
  }
  w.on('resize', saveBounds); w.on('move', saveBounds)
  w.on('closed', () => {
    if (boundsTimer) clearTimeout(boundsTimer)
    previewWin = null
    if (appClosedPreview.has(w)) return
    // The user closed it with the X: go back to the docked preview.
    const p = readPrefs(); p.layout = { ...layout, preview: 'docked' }; writePrefs(p); layout = p.layout
    broadcastLayout()
  })
  loadPage(w, 'preview.html')
}
function closePreviewWindow(): void {
  if (!previewWin || previewWin.isDestroyed()) { previewWin = null; return }
  const w = previewWin; previewWin = null
  appClosedPreview.add(w); w.close()
}
// ---- panel windows (Task 8): each panel can live in its own window; state is pushed from the main window ----
const panelWins = new Map<PanelId, BrowserWindow>()
const panelState = new Map<PanelId, unknown>()
const panelIdOf = new WeakMap<BrowserWindow, PanelId>()
const isStatic = (id: string): id is StaticPanelId => (STATIC_PANELS as string[]).includes(id)
const validPanelId = (id: unknown): id is PanelId => typeof id === 'string' && (isStatic(id) || /^effect:\d+$/.test(id))
const boundsKey = (id: PanelId) => id.startsWith('effect:') ? 'effect' : id

function openPanelWindow(id: PanelId, title: string): void {
  const have = panelWins.get(id)
  if (have && !have.isDestroyed()) { have.setTitle(title); if (have.isMinimized()) have.restore(); have.focus(); return }
  if (!win) return
  const b = readPrefs().panelBounds?.[boundsKey(id)]
  const n = panelWins.size
  const w = new BrowserWindow({
    width: b?.width ?? 420, height: b?.height ?? 460, x: b ? b.x : undefined, y: b ? b.y : undefined, minWidth: 280, minHeight: 200,
    parent: win, backgroundColor: '#0a0a0a', title, show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  if (!b && n) { const p = win.getBounds(); w.setPosition(p.x + 60 + 28 * n, p.y + 80 + 28 * n) }
  panelWins.set(id, w); panelIdOf.set(w, id)
  w.setMenuBarVisibility(false)
  w.on('page-title-updated', e => e.preventDefault()) // keep the title passed to openPanel
  w.once('ready-to-show', () => { if (!process.env.XL_HIDDEN) w.show() })
  let t: NodeJS.Timeout | null = null
  const saveBounds = () => {
    if (t) clearTimeout(t)
    t = setTimeout(() => { if (w.isDestroyed() || w.isMinimized()) return; const p = readPrefs(); p.panelBounds = { ...(p.panelBounds ?? {}), [boundsKey(id)]: w.getBounds() }; writePrefs(p) }, 400)
  }
  w.on('resize', saveBounds); w.on('move', saveBounds)
  // replay the latest state once the page is up (the renderer also pulls it with getPanelState)
  w.webContents.on('did-finish-load', () => { if (panelState.has(id)) w.webContents.send('panel-state', panelState.get(id)) })
  w.on('closed', () => {
    if (t) clearTimeout(t)
    if (panelWins.get(id) === w) panelWins.delete(id)
    if (appClosedPanel.has(w)) return
    // The user closed it with the X: static panels go back to docked, and the main window is told.
    if (isStatic(id) && layout.panels[id] === 'window') {
      const p = readPrefs(); p.layout = sanitizeLayout({ ...layout, panels: { ...layout.panels, [id]: 'docked' } }); writePrefs(p); layout = p.layout
      broadcastLayout()
    }
    if (win && !win.isDestroyed()) win.webContents.send('panel-closed', id)
  })
  const [u, isUrl] = page('panel.html')
  const q = '?id=' + encodeURIComponent(id)
  if (isUrl) w.loadURL(u + q); else w.loadFile(u, { search: q })
}
const appClosedPanel = new WeakSet<BrowserWindow>()
function closePanelWindow(id: PanelId): void {
  const w = panelWins.get(id); panelWins.delete(id)
  if (w && !w.isDestroyed()) { appClosedPanel.add(w); w.close() }
}
function closeAllPanelWindows(): void { for (const id of [...panelWins.keys()]) closePanelWindow(id) }
/** Static panels follow layout.panels: open the ones set to 'window', close those that are not. */
function syncPanelWindows(): void {
  for (const id of STATIC_PANELS) {
    const want = layout.panels[id] === 'window' && seqOpen && !!win && !closing
    const open = panelWins.has(id)
    if (want && !open) openPanelWindow(id, PANEL_TITLES[id])
    else if (!want && open) closePanelWindow(id)
  }
}

function applyPreviewPlacement(): void {
  if (layout.preview === 'window' && seqOpen && win && !closing) openPreviewWindow()
  else closePreviewWindow()
  syncPanelWindows()
}
function broadcastLayout() { allWindows().forEach(w => w.webContents.send('layout-changed', layout)) }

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
    curPreviewName = preview; seqOpen = true; lastSaveError = ''
    applyPreviewPlacement(); previewWin?.webContents.send('preview-name', curPreviewName)
    return { info, hasAudio: !!mediaFile, elements: bridge.getSequenceElements(), capabilities: bridge.capabilities(), previews, preview }
  })
  ipcMain.handle('seq:render', async () => {
    // One render at a time: a second request waits for the first. (Overwriting renderRunning let edits and Save run while the first render was still going.)
    while (renderRunning) await renderRunning
    send({ phase: 'rendering', message: 'Rendering sequence…' })
    let mine: Promise<unknown> | null = null
    try {
      const rp = bridge.render(); renderRunning = mine = rp.catch(() => false)
      const ok = await rp; if (renderRunning === mine) renderRunning = null
      send({ phase: ok ? 'done' : 'error', message: ok ? undefined : 'Render reported failure' })
      return ok
    } catch (e) { send({ phase: 'error', message: String(e) }); throw e }
    finally { if (mine && renderRunning === mine) renderRunning = null }
  })
  ipcMain.handle('seq:nodes', (_e, name?: string) => {
    const p = bridge.getPreviewNodes(name || undefined) as (PreviewNodes & { backgroundImage?: string }) | null
    if (!p) return p
    // The layout's background image is served through xl-media (the renderer never sees the file path).
    const file = p.backgroundImage || ''
    delete p.backgroundImage
    const key = p.preview ?? name ?? 'Default'
    if (file) { bgFiles.set(key, file); p.backgroundUrl = `xl-media://current/bg/${encodeURIComponent(key)}?v=${++bgVersion}` }
    else { bgFiles.delete(key); p.backgroundUrl = '' }
    return p
  })
  // Edits wait for any running render (the addon refuses edits mid-render).
  const afterRender = async <T,>(fn: () => T): Promise<T> => { while (renderRunning) await renderRunning; return fn() }
  ipcMain.on('app:dirty', (_e, d: boolean) => { uiDirty = !!d })
  ipcMain.handle('edit:names', () => bridge.getEffectNames())
  ipcMain.handle('edit:elements', () => bridge.getSequenceElements())
  ipcMain.handle('edit:add', (_e, el: string, l: number, n: string, s: number, e: number) => afterRender(() => bridge.addEffect(el, l, n, s, e)))
  ipcMain.handle('edit:move', (_e, id: number, el: string, l: number, s: number, e: number) => afterRender(() => bridge.moveEffect(id, el, l, s, e)))
  ipcMain.handle('edit:copy', (_e, id: number, el: string, l: number, s: number) => afterRender(() => bridge.copyEffect(id, el, l, s)))
  ipcMain.handle('edit:fades', (_e, id: number, i: number, o: number) => afterRender(() => bridge.setEffectFades(id, i, o)))
  ipcMain.handle('edit:controls', (_e, name: string) => bridge.getEffectControls(name))
  ipcMain.handle('edit:values', (_e, id: number) => bridge.getEffectValues(id))
  ipcMain.handle('edit:set', (_e, id: number, key: string, v: string) => afterRender(() => bridge.setEffectSetting(id, key, v)))
  ipcMain.handle('edit:palette', (_e, id: number, slot: number, p: { color?: string; enabled?: boolean }) => afterRender(() => bridge.setEffectPalette(id, slot, p)))
  ipcMain.handle('edit:delete', (_e, id: number) => afterRender(() => bridge.deleteEffect(id)))
  ipcMain.handle('edit:dirty', () => bridge.isDirty())
  const doSave = () => afterRender(() => {
    let ok = false
    try { ok = bridge.saveSequence() } catch (e) { lastSaveError = 'Save failed: ' + (e as Error).message; return false }
    lastSaveError = ok ? '' : bridge.diagnoseSave()
    return ok
  })
  ipcMain.handle('edit:save', doSave)
  ipcMain.handle('seq:copy', async (_e, p: string) => {
    if (typeof p !== 'string' || !/\.xsq$/i.test(p) || !fs.existsSync(p)) return { error: 'The sequence file was not found.' }
    const r = await dialog.showSaveDialog(win!, { title: 'Save a copy of this sequence', defaultPath: p.replace(/\.xsq$/i, ' copy.xsq'), filters: [{ name: 'xLights sequence', extensions: ['xsq'] }] })
    if (r.canceled || !r.filePath) return null
    if (path.resolve(r.filePath).toLowerCase() === path.resolve(p).toLowerCase()) return { error: 'Choose a different name for the copy.' }
    try { fs.copyFileSync(p, r.filePath); return r.filePath } catch (e) { return { error: String((e as Error).message ?? e) } }
  })
  ipcMain.handle('edit:save-error', () => lastSaveError)
  ipcMain.handle('app:close-decision', async (_e, action: 'save' | 'discard' | 'cancel') => {
    if (action === 'cancel') return { closed: false }
    if (action === 'save' && !(await doSave())) return { closed: false, error: lastSaveError } // keep the window open; nothing lost
    closing = true; closePreviewWindow(); closeAllPanelWindows(); win?.close()
    return { closed: true }
  })
  ipcMain.handle('layout:get', () => layout)
  ipcMain.handle('layout:set', (_e, patch: Partial<LayoutPrefs>) => {
    layout = sanitizeLayout({ ...layout, ...(patch ?? {}), panels: { ...layout.panels, ...((patch as { panels?: object } | undefined)?.panels ?? {}) } as LayoutPrefs['panels'] })
    const p = readPrefs(); p.layout = layout; writePrefs(p)
    applyPreviewPlacement(); broadcastLayout()
    return layout
  })
  ipcMain.handle('panel:open', (_e, id: unknown, title: unknown) => {
    if (!validPanelId(id) || !seqOpen) return
    const t = typeof title === 'string' && title ? title : (isStatic(id) ? PANEL_TITLES[id] : 'xLights')
    if (isStatic(id) && layout.panels[id] !== 'window') {
      layout = sanitizeLayout({ ...layout, panels: { ...layout.panels, [id]: 'window' } })
      const p = readPrefs(); p.layout = layout; writePrefs(p); broadcastLayout()
    }
    openPanelWindow(id, t)
  })
  ipcMain.handle('panel:close', (_e, id: unknown) => { if (validPanelId(id)) closePanelWindow(id) })
  ipcMain.on('panel:state', (_e, id: unknown, state: unknown) => {
    if (!validPanelId(id)) return
    panelState.set(id, state)
    const w = panelWins.get(id)
    if (w && !w.isDestroyed() && !w.webContents.isLoading()) w.webContents.send('panel-state', state)
  })
  ipcMain.handle('panel:get-state', e => { const w = BrowserWindow.fromWebContents(e.sender); const id = w && panelIdOf.get(w); return id ? { id, state: panelState.get(id) ?? null } : null })
  ipcMain.on('panel:action', (_e, id: unknown, action: unknown) => { if (validPanelId(id) && win && !win.isDestroyed()) win.webContents.send('panel-action', id, action) })
  ipcMain.on('preview:playhead', (_e, timeMs: number, playing: boolean) => { previewWin?.webContents.send('playhead', { timeMs, playing }) })
  ipcMain.on('preview:name', (_e, name: string) => { curPreviewName = name; previewWin?.webContents.send('preview-name', name) })
  ipcMain.handle('preview:info', () => ({ info: seqOpen ? bridge.getSequenceInfo() : null, name: curPreviewName }))
  ipcMain.handle('prefs:preview', (_e, name: string) => { curPreviewName = name; savePreview(showDir, name) })
  ipcMain.handle('seq:frames', (_e, start: number, count: number) => bridge.getFrames(start, count))
}

const bgFiles = new Map<string, string>() // preview name -> image path reported by the addon
let bgVersion = 0

function registerMedia(): void {
  // Serves only the currently-open sequence's audio; the URL carries no path.
  protocol.handle('xl-media', async req => {
    let mf = mediaFile
    const u = new URL(req.url)
    if (u.pathname.startsWith('/bg/')) { // layout background image of a preview, only files the addon reported
      mf = bgFiles.get(decodeURIComponent(u.pathname.slice(4))) ?? ''
    }
    if (!mf) return new Response('no media', { status: 404 })
    let st: fs.Stats
    try { st = await fs.promises.stat(mf) } catch { return new Response('no media', { status: 404 }) }
    const size = st.size
    const ext = path.extname(mf).toLowerCase()
    const type = ({ '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp', '.webp': 'image/webp' } as Record<string, string>)[ext] ?? 'application/octet-stream'
    const base: Record<string, string> = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' }
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '')
    let start = 0, end = size - 1, partial = false
    if (m && (m[1] || m[2])) {
      if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(size - 1, Number(m[2])) }
      else { start = Math.max(0, size - Number(m[2])) } // suffix range
      if (start > end || start >= size) return new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } })
      partial = true
    }
    const stream = fs.createReadStream(mf, { start, end })
    const body = Readable.toWeb(stream) as unknown as ReadableStream
    const headers = { ...base, 'Content-Length': String(end - start + 1), ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) }
    return new Response(body, { status: partial ? 206 : 200, headers })
  })
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440, height: 900, backgroundColor: '#0e1014', title: 'xLights', show: !process.env.XL_HIDDEN,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  win.setMenuBarVisibility(false)
  win.on('closed', () => { win = null; closePreviewWindow(); closeAllPanelWindows() })
  win.on('close', e => {
    if (closing) { closeAllPanelWindows(); return }
    let dirty = false; try { dirty = bridge.isDirty() } catch { /* no addon yet */ }
    dirty = dirty || uiDirty
    if (dirty) { e.preventDefault(); win?.webContents.send('close-request') }
    else closeAllPanelWindows() // not the user's X on a panel: keep each panel's 'window' preference for the next start
  })
  loadPage(win, 'index.html')
}

app.whenReady().then(() => {
  layout = readPrefs().layout; registerIpc(); registerMedia(); createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', async () => {
  // close() is a no-op during a render, so let any render finish first (bounded), then close and quit.
  if (renderRunning) await Promise.race([renderRunning, new Promise(r => setTimeout(r, 30000))])
  setTimeout(() => app.exit(0), 4000).unref() // watchdog: never hang on teardown
  bridge.closeSequence(); app.quit()
})
