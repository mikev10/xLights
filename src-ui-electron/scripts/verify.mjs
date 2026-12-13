// End-to-end check of the built app (npm run build first). Fails if any fallback path is active.
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import { privateShow } from './private-show.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const show = privateShow(process.env.XL_SHOW)
const seq = process.env.XL_SEQ ?? path.join(show, 'Baby Shark EDM 2025.xsq')
const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-ui-'))
const fail = []; const check = (ok, msg) => { console.log(ok ? '  ok  ' : '  FAIL', msg); if (!ok) fail.push(msg) }
const started = []
let realEdit = false

// Runs A-E assert on the docked preview, so seed that layout unless a test wants the default (window).
function seedDocked(ud) {
  const f = path.join(ud, 'prefs.json'); let j = {}
  try { j = JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
  j.layout = { ...(j.layout ?? {}), preview: 'docked' }; fs.mkdirSync(ud, { recursive: true }); fs.writeFileSync(f, JSON.stringify(j))
}
async function launch(extra, ud = userData, env = {}, opts = {}) {
  if (!opts.keepLayout) seedDocked(ud)
  const app = await electron.launch({ args: [root, ...extra, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env, ...env } })
  started.push(app.process().pid)
  const page = await app.firstWindow()
  page.on('console', m => { if (m.type() === 'error') console.log('[renderer error]', m.text()) })
  return { app, page, pid: app.process().pid }
}
async function shutdown({ app, pid }) {
  const t0 = Date.now()
  const exited = new Promise(r => app.process().once('exit', r))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.close())).catch(() => {})
  const ok = await Promise.race([exited.then(() => true), new Promise(r => setTimeout(() => r(false), 15000))])
  if (!ok) { try { process.kill(pid) } catch {} }
  return { clean: ok, ms: Date.now() - t0 }
}
const ready = page => page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })

// ---- A: Default preview, strict real-path checks, responsiveness, shots, preview switch, shutdown
console.log('A: default preview')
let A = await launch(['--show', show, '--sequence', seq])
try {
  const { page } = A
  await page.addInitScript(() => { // renderer-side tick monitor: largest gap between 50 ms timers until ready
    window.__tick = { max: 0, n: 0, last: performance.now() }
    setInterval(() => { const n = performance.now(); if (!window.__xl) { window.__tick.max = Math.max(window.__tick.max, n - window.__tick.last); window.__tick.n++ } window.__tick.last = n }, 50)
  })
  await page.reload()
  const t0 = Date.now(); await ready(page)
  console.log(`ready after ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  const tick = await page.evaluate(() => window.__tick)
  check(tick.n > 100 && tick.max < 1000, `renderer stayed responsive during render/load: ${tick.n} ticks, max gap ${Math.round(tick.max)} ms`)
  const d = await page.evaluate(() => window.__xl.diag)
  realEdit = d.caps.edit === 'real'
  check(d.caps.renderAsync && d.caps.previewNodes && d.caps.sequenceElements && d.caps.previews, 'addon provides renderAsync/getPreviewNodes/getSequenceElements/getPreviews ' + JSON.stringify(d.caps))
  check(!d.placeholder && d.nodes === 5077 && d.models === 153, `real Default layout: ${d.nodes} nodes / ${d.models} models`)
  check(d.rows === 90 && d.effects === 1123, `timeline data: ${d.rows} rows / ${d.effects} effects`)
  check(JSON.stringify(d.previews) === JSON.stringify(['Default', 'Christmas (no stars)', 'Halloween', 'House 2']), 'previews ' + JSON.stringify(d.previews))
  await page.evaluate(() => window.__xl.player.seek(86000)); await page.waitForTimeout(800)
  const r = await page.evaluate(() => { const p = window.__xl.player; return { frame: p.frame, nz: window.__xl.frameNonZero(p.frame), audio: !!p.audio, aerr: p.audio?.error?.message ?? null, px: window.__xlPreview.readPixels() } })
  check(r.frame === 1720 && r.nz > 0, `frame ${r.frame} cache non-zero bytes: ${r.nz}`)
  check(r.px.lit > 2000, `canvas lit pixels: ${r.px.lit}`)
  check(r.audio && !r.aerr, 'audio element present, no error')
  const rg = await page.evaluate(async () => { const c = await fetch('xl-media://current/audio', { headers: { Range: 'bytes=0-99' } }); return { s: c.status, cr: c.headers.get('content-range'), cors: c.headers.get('access-control-allow-origin'), n: (await c.arrayBuffer()).byteLength } })
  check(rg.s === 206 && /^bytes 0-99\//.test(rg.cr ?? '') && rg.cors === '*' && rg.n === 100, 'xl-media Range reply: ' + JSON.stringify(rg))
  await page.screenshot({ path: path.join(shots, 'preview.png') })
  // timeline: drag the splitter up to enlarge it, then capture
  const th0 = (await page.locator('.timeline').boundingBox()).height
  const sp = await page.locator('.splitter').boundingBox()
  await page.mouse.move(sp.x + 200, sp.y + 3); await page.mouse.down(); await page.mouse.move(sp.x + 200, sp.y - 250, { steps: 8 }); await page.mouse.up()
  const th = (await page.locator('.timeline').boundingBox()).height
  check(th > th0 + 20, `splitter drag grew timeline ${Math.round(th0)} -> ${Math.round(th)} px`)
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(shots, 'timeline.png') })
  // click on timeline sets playhead
  const tb = await page.locator('.timeline').boundingBox()
  await page.mouse.click(tb.x + 170 + 100, tb.y + 100)
  const tc = await page.evaluate(() => window.__xl.player.timeMs)
  check(tc > 0 && tc < 86000, `timeline click moved playhead to ${Math.round(tc)} ms`)
  // playback
  const adv = await page.evaluate(async () => { const p = window.__xl.player; p.seek(10000); await p.play(); await new Promise(r => setTimeout(r, 1500)); const t = p.timeMs; p.pause(); return t })
  check(adv > 10800, `playback advanced to ${Math.round(adv)} ms`)
  // switch preview during playback
  await page.evaluate(() => { window.__xl.player.seek(30000); window.__xl.player.play() })
  const t1 = await page.evaluate(() => window.__xl.player.timeMs)
  await page.selectOption('.previewPick', 'Halloween'); await page.waitForTimeout(1000)
  const sw = await page.evaluate(() => ({ playing: window.__xl.player.playing, t: window.__xl.player.timeMs, lit: window.__xlPreview.readPixels().lit }))
  check(sw.playing && sw.t > t1 + 500 && sw.lit > 100, `preview switch during playback: playing=${sw.playing} t=${Math.round(sw.t)} lit=${sw.lit}`)
  await page.screenshot({ path: path.join(shots, 'preview-halloween.png') })
  await page.evaluate(() => window.__xl.player.pause())
  // stage the saved choice for run C
  await page.selectOption('.previewPick', 'Christmas (no stars)'); await page.waitForTimeout(500)
} catch (e) { console.error(e); fail.push(String(e)) }
const sdA = await shutdown(A); check(sdA.clean, `A shut down cleanly in ${sdA.ms} ms`)

// ---- B: --preview arg
console.log('B: --preview "Christmas (no stars)"')
const udB = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-ui-'))
let B = await launch(['--show', show, '--sequence', seq, '--preview', 'Christmas (no stars)'], udB)
try {
  await ready(B.page)
  const d = await B.page.evaluate(() => window.__xl.diag)
  check(d.preview === 'Christmas (no stars)' && d.nodes === 4917 && d.models === 145, `${d.preview}: ${d.nodes} nodes / ${d.models} models`)
  await B.page.evaluate(() => window.__xl.player.seek(86000)); await B.page.waitForTimeout(800)
  await B.page.screenshot({ path: path.join(shots, 'preview-no-stars.png') })
} catch (e) { console.error(e); fail.push(String(e)) }
const sdB = await shutdown(B); check(sdB.clean, `B shut down cleanly in ${sdB.ms} ms`)

// ---- C: folder dialog (stubbed) -> sequence picker -> load; reuses A's userData to test the remembered preview
console.log('C: folder dialog + sequence picker')
let C = await launch([])
try {
  const { page, app } = C
  await app.evaluate(({ dialog }, dir) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] }) }, show)
  await page.locator('.card button.primary').click()
  await page.waitForSelector('.seqlist button', { timeout: 30000 })
  const items = await page.locator('.seqlist button').allTextContents()
  check(items.includes('Baby Shark EDM 2025.xsq'), 'sequence picker lists: ' + JSON.stringify(items))
  await page.locator('.seqlist button', { hasText: 'Baby Shark EDM 2025.xsq' }).click()
  await ready(page)
  const sel = await page.locator('.previewPick').inputValue()
  check(sel === 'Christmas (no stars)', `remembered preview restored via userData: "${sel}"`)
  const d = await page.evaluate(() => window.__xl.diag)
  check(!d.placeholder && d.nodes === 4917, `dialog-loaded sequence uses ${d.nodes} real nodes`)
} catch (e) { console.error(e); fail.push(String(e)) }
const sdC = await shutdown(C); check(sdC.clean, `C shut down cleanly in ${sdC.ms} ms`)

// ---- E: editing (mock always; real too when the addon exposes the edit calls)
import { runEdit } from './verify-edit.mjs'
const modes = process.env.XL_EDIT_ONLY === 'real' ? ['real'] : ['mock', ...(realEdit ? ['real'] : [])]
for (const mode of modes) {
  console.log('E: editing (' + mode + ')')
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-ui-'))
  const backup = seq + '.verify-orig'
  if (mode === 'real') { fs.copyFileSync(seq, backup); fs.rmSync(seq + '.modernui.bak', { force: true }) }
  try { await runEdit({ launch: (a, e) => launch(a, ud, e), shutdown, ready, check, fail, shots, show, seq, mode, started }) }
  catch (e) { console.error(e); fail.push('edit ' + mode + ': ' + e) }
  if (mode === 'real') {
    const bak = seq + '.modernui.bak'
    check(fs.existsSync(bak) && fs.readFileSync(bak).equals(fs.readFileSync(backup)), '.modernui.bak exists and equals the original sequence')
    check(!fs.readFileSync(seq).equals(fs.readFileSync(backup)), 'saved sequence differs from the original (edits written)')
    fs.copyFileSync(backup, seq); fs.rmSync(backup, { force: true }); fs.rmSync(bak, { force: true })
  }
  try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
}


// ---- F: preview window, layout prefs, queued edit during render, save failure (real addon edit API)
console.log('F: preview window / layout / queued edit / save failure')
{
  const udF = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-ui-'))
  const fseq = path.join(show, 'verify-f.xsq'), roseq = path.join(show, 'verify-ro.xsq')
  fs.copyFileSync(seq, fseq)
  const previewPage = async app => {
    for (let i = 0; i < 100; i++) { const w = app.windows().find(w => w.url().includes('preview.html')); if (w) return w; await new Promise(r => setTimeout(r, 200)) }
    return null
  }
  let Fa = await launch(['--show', show, '--sequence', fseq], udF, {}, { keepLayout: true })
  try {
    const { page, app } = Fa
    await ready(page)
    const lay = await page.evaluate(() => window.xl.getLayout())
    check(JSON.stringify(lay) === JSON.stringify({ effects: 'row', preview: 'window', iconSize: 'm', overflow: 'wrap', panels: { settings: 'docked', colours: 'docked', layer: 'docked', about: 'docked' } }), 'default layout prefs ' + JSON.stringify(lay))
    const pw = await previewPage(app)
    check(!!pw, 'preview window opened by default (preview: window)')
    pw.on('console', m => { if (m.type() === 'error') console.log('[preview error]', m.text()) })
    await pw.waitForFunction(() => window.__xlPreviewWin?.status === 'ready', null, { timeout: 120000, polling: 250 })
    const st = await pw.evaluate(() => ({ name: window.__xlPreviewWin.name, nodes: window.__xlPreviewWin.nodes }))
    check(st.nodes === 5077, `preview window shows "${st.name}" with ${st.nodes} nodes`)
    await page.evaluate(() => window.xl.sendPlayhead(86000, false)); await pw.waitForFunction(() => window.__xlPreviewWin.timeMs === 86000, null, { timeout: 5000 })
    await pw.waitForTimeout(500)
    const px = await pw.evaluate(() => ({ fr: window.__xlPreviewWin.getFrame(), nz: window.__xlPreviewWin.nonZero(), lit: window.__xlPreview.readPixels().lit }))
    check(px.fr === 1720 && px.nz > 0 && px.lit > 2000, `playhead drives preview window: frame ${px.fr}, ${px.nz} non-zero bytes, ${px.lit} lit pixels`)
    await pw.screenshot({ path: path.join(shots, 'preview-window.png') })
    // preview name switch reaches the window
    await page.evaluate(() => window.xl.sendPreviewName('Halloween'))
    await pw.waitForFunction(() => window.__xlPreviewWin.name === 'Halloween' && window.__xlPreviewWin.status === 'ready', null, { timeout: 60000, polling: 250 })
    check((await pw.evaluate(() => window.__xlPreviewWin.nodes)) === 5717, 'preview name change reaches the window (Halloween, 5717 nodes)')
    await page.evaluate(() => window.xl.sendPreviewName('Default')); await pw.waitForFunction(() => window.__xlPreviewWin.name === 'Default' && window.__xlPreviewWin.status === 'ready', null, { timeout: 60000, polling: 250 })

    // edit while a render is running is queued, then applied; preview window picks up the new frames
    await page.evaluate(() => window.xl.sendPlayhead(6000, false)); await pw.waitForFunction(() => window.__xlPreviewWin.timeMs === 6000, null, { timeout: 5000 })
    const nz0 = await pw.evaluate(() => window.__xlPreviewWin.nonZero())
    const q = await page.evaluate(async () => {
      const t0 = performance.now(); let renderDone = 0, addDone = 0
      const r = window.xl.render().then(v => { renderDone = performance.now() - t0; return v })
      const a = window.xl.addEffect('Columns', 0, 'On', 5000, 7000).then(v => { addDone = performance.now() - t0; return v })
      const [ok, fx] = await Promise.all([r, a])
      return { ok, fx, renderDone, addDone, dirty: await window.xl.isDirty() }
    })
    check(q.ok && q.fx && q.fx.id > 0 && q.addDone >= q.renderDone && q.dirty, `edit during render queued: render finished at ${Math.round(q.renderDone)} ms, add applied at ${Math.round(q.addDone)} ms, id ${q.fx && q.fx.id}`)
    const ok2 = await page.evaluate(() => window.xl.render()); check(ok2, 're-render after edit succeeded')
    await pw.waitForFunction(() => window.__xlPreviewWin.status === 'ready', null, { timeout: 120000, polling: 250 })
    await pw.waitForFunction(n => window.__xlPreviewWin.nonZero() !== n, nz0, { timeout: 60000, polling: 250 })
    const nz1 = await pw.evaluate(() => window.__xlPreviewWin.nonZero())
    check(nz1 !== nz0, `preview frame data changed after the edit: ${nz0} -> ${nz1} non-zero bytes at 6000 ms`)
    check(await page.evaluate(id => window.xl.deleteEffect(id), q.fx.id), 'deleted the test effect')

    // layout prefs: persist, broadcast, and window placement
    await page.evaluate(() => { window.__lay = []; window.xl.onLayoutChanged(p => window.__lay.push(p)) })
    const l2 = await page.evaluate(() => window.xl.setLayout({ iconSize: 'l', overflow: 'scroll' }))
    check(l2.iconSize === 'l' && l2.overflow === 'scroll' && l2.preview === 'window' && (await previewPage(app)), 'setLayout patches only the given keys')
    await page.evaluate(() => window.xl.setLayout({ preview: 'docked' }))
    await page.waitForFunction(() => window.__lay.length >= 2, null, { timeout: 5000 })
    check(!app.windows().some(w => w.url().includes('preview.html')) && app.windows().length === 1, 'preview: docked closes the preview window; onLayoutChanged fired in the main window')
    await page.evaluate(() => window.xl.setLayout({ preview: 'window' }))
    const pw2 = await previewPage(app); check(!!pw2, 'preview: window reopens it')
    await pw2.waitForFunction(() => window.__xlPreviewWin?.status === 'ready', null, { timeout: 120000, polling: 250 })
    // user closes it with the X -> back to docked
    await page.evaluate(() => { window.__lay.length = 0 })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('preview.html')).close())
    await page.waitForFunction(() => window.__lay.length >= 1, null, { timeout: 5000 })
    const l3 = await page.evaluate(() => window.xl.getLayout())
    check(l3.preview === 'docked' && l3.iconSize === 'l', `closing the preview window with X flips the preference to docked (${l3.preview}), other prefs kept`)
    // remembered size/position
    await page.evaluate(() => window.xl.setLayout({ preview: 'window' })); await previewPage(app)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('preview.html')).setBounds({ x: 120, y: 90, width: 777, height: 555 }))
    await page.waitForTimeout(900)
    await page.evaluate(() => window.xl.closeDecision('discard')).catch(() => {})
  } catch (e) { console.error(e); fail.push('F: ' + e) }
  const sdF = await shutdown(Fa); check(sdF.clean, `F shut down cleanly in ${sdF.ms} ms`)

  // relaunch: layout + preview window bounds persisted in userData
  let Fb = await launch(['--show', show, '--sequence', fseq], udF, {}, { keepLayout: true })
  try {
    const { page, app } = Fb
    await ready(page)
    const l = await page.evaluate(() => window.xl.getLayout())
    check(l.iconSize === 'l' && l.overflow === 'scroll' && l.preview === 'window', 'layout persisted across restart ' + JSON.stringify(l))
    await previewPage(app)
    const b = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('preview.html')).getBounds())
    check(b.width === 777 && b.height === 555, `preview window size remembered: ${b.width}x${b.height} at ${b.x},${b.y}`)
    await page.evaluate(() => window.xl.closeDecision('discard')).catch(() => {})
  } catch (e) { console.error(e); fail.push('F2: ' + e) }
  const sdFb = await shutdown(Fb); check(sdFb.clean, `F2 shut down cleanly in ${sdFb.ms} ms`)

  // save failure: read-only sequence file
  fs.copyFileSync(seq, roseq); fs.chmodSync(roseq, 0o444)
  let Fc = await launch(['--show', show, '--sequence', roseq], udF, {}, { keepLayout: true })
  try {
    const { page } = Fc
    await ready(page)
    const fx = await page.evaluate(() => window.xl.addEffect('Columns', 0, 'On', 5000, 7000)); check(!!fx, 'edit on read-only copy applies in memory')
    const sv = await page.evaluate(async () => ({ ok: await window.xl.saveSequence(), err: await window.xl.lastSaveError(), dirty: await window.xl.isDirty() }))
    check(sv.ok === false && /read-only/i.test(sv.err) && sv.dirty, `save to read-only file fails with a message, dirty stays set: "${sv.err}"`)
    const cd = await page.evaluate(() => window.xl.closeDecision('save'))
    check(cd.closed === false && !!cd.error, `closeDecision('save') on failure keeps the window open: ${JSON.stringify(cd)}`)
    fs.chmodSync(roseq, 0o666); try { fs.chmodSync(roseq + '.modernui.bak', 0o666) } catch {}
    const sv2 = await page.evaluate(async () => ({ ok: await window.xl.saveSequence(), err: await window.xl.lastSaveError(), dirty: await window.xl.isDirty() }))
    check(sv2.ok === true && sv2.err === '' && !sv2.dirty, 'after clearing read-only, save succeeds, error cleared, dirty cleared')
    check(fs.existsSync(roseq + '.modernui.bak'), '.modernui.bak created by first save')
    await page.evaluate(() => window.xl.closeDecision('discard')).catch(() => {})
  } catch (e) { console.error(e); fail.push('F3: ' + e) }
  const sdFc = await shutdown(Fc); check(sdFc.clean, `F3 shut down cleanly in ${sdFc.ms} ms`)
  for (const f of [roseq, roseq + '.modernui.bak', fseq, fseq + '.modernui.bak']) { try { fs.chmodSync(f, 0o666) } catch {} try { fs.rmSync(f, { force: true }) } catch {} }
  try { fs.rmSync(udF, { recursive: true, force: true }) } catch {}
}

// ---- G: panel windows (Task 8 plumbing; content is the shell agent's)
console.log('G: panel windows')
{
  const udG = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-ui-'))
  const panelPage = async (app, id) => {
    for (let i = 0; i < 100; i++) { const w = app.windows().find(w => w.url().includes('panel.html') && decodeURIComponent(w.url()).includes('id=' + id)); if (w) return w; await new Promise(r => setTimeout(r, 200)) }
    return null
  }
  const panelWinCount = app => app.windows().filter(w => w.url().includes('panel.html')).length
  const boundsOf = (app, id) => app.evaluate(({ BrowserWindow }, id) => { const w = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('panel.html') && decodeURIComponent(w.webContents.getURL()).includes('id=' + id)); return w ? { ...w.getBounds(), title: w.getTitle() } : null }, id)
  let Ga = await launch(['--show', show, '--sequence', seq], udG)
  try {
    const { page, app } = Ga
    await ready(page)
    await page.evaluate(() => { window.__g = { actions: [], closed: [] }; window.xl.onPanelAction((id, a) => window.__g.actions.push([id, a])); window.xl.onPanelClosed(id => window.__g.closed.push(id)) })
    await page.evaluate(() => window.xl.sendPanelState('colours', { n: 1, note: 'sent before the window existed' }))
    await page.evaluate(() => window.xl.sendPanelState('effect:77', { n: 1, note: 'sent before the window existed' }))
    await page.evaluate(() => window.xl.openPanel('colours', 'Colours'))
    const pc = await panelPage(app, 'colours'); check(!!pc, 'openPanel opens panel.html?id=colours')
    await pc.waitForLoadState('load')
    const st1 = await pc.evaluate(() => window.xl.getPanelState())
    // the shell app pushes its own snapshot for a window-mode static panel, so the replay itself is checked on a pinned id the app does not know
    check(st1 && st1.id === 'colours' && st1.state && typeof st1.state.title === 'string', 'static panel window gets the app state on open: ' + JSON.stringify(st1))
    await page.evaluate(() => window.xl.openPanel('effect:77', 'Effect 77'))
    const p77 = await panelPage(app, 'effect:77'); await p77.waitForLoadState('load')
    const st77 = await p77.evaluate(() => window.xl.getPanelState())
    check(st77 && st77.id === 'effect:77' && st77.state && st77.state.n === 1, 'state sent before the window opened is replayed: ' + JSON.stringify(st77))
    await page.evaluate(() => window.xl.closePanel('effect:77'))
    const bc = await boundsOf(app, 'colours'); check(bc.title === 'Colours' && bc.width >= 280 && bc.height >= 200, `panel window title "${bc.title}" size ${bc.width}x${bc.height}`)
    check((await page.evaluate(() => window.xl.getLayout())).panels.colours === 'window', 'openPanel records panels.colours = window')
    await pc.evaluate(() => { window.__ps = []; window.xl.onPanelState(s => window.__ps.push(s)) })
    await page.evaluate(() => window.xl.sendPanelState('colours', { n: 2 }))
    await pc.waitForFunction(() => window.__ps.length >= 1, null, { timeout: 5000 })
    check((await pc.evaluate(() => window.__ps.at(-1))).n === 2 && (await pc.evaluate(() => window.xl.getPanelState())).state.n === 2, 'live state update reaches the panel window (latest wins)')
    await pc.evaluate(() => window.xl.panelAction('colours', { type: 'test', v: 7 }))
    await page.waitForFunction(() => window.__g.actions.length >= 1, null, { timeout: 5000 })
    const act = await page.evaluate(() => window.__g.actions[0]); check(act[0] === 'colours' && act[1].v === 7, 'panelAction reaches the main window: ' + JSON.stringify(act))
    // X on the panel window
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('panel.html')).close())
    await page.waitForFunction(() => window.__g.closed.length >= 1, null, { timeout: 5000 })
    check((await page.evaluate(() => window.__g.closed[0])) === 'colours' && (await page.evaluate(() => window.xl.getLayout())).panels.colours === 'docked', 'closing with X fires onPanelClosed and sets panels.colours back to docked')
    // closePanel: no event, no preference change; per-effect id
    await page.evaluate(() => { window.__g.closed.length = 0; window.xl.sendPanelState('effect:42', { fx: 42 }); return window.xl.openPanel('effect:42', 'Effect 42') })
    const pe = await panelPage(app, 'effect:42'); check(!!pe, 'per-effect panel (effect:42) opens')
    await page.evaluate(() => window.xl.closePanel('effect:42')); await page.waitForTimeout(500)
    check(panelWinCount(app) === 0 && (await page.evaluate(() => window.__g.closed.length)) === 0, 'closePanel closes the window without an onPanelClosed event')
    // bounds + restart restore
    await page.evaluate(() => window.xl.openPanel('colours', 'Colours'))
    await page.evaluate(() => window.xl.openPanel('about', 'About this effect'))
    await page.evaluate(() => window.xl.openPanel('effect:7', 'Effect 7'))
    await panelPage(app, 'colours'); await panelPage(app, 'about'); await panelPage(app, 'effect:7')
    await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) { const u = decodeURIComponent(w.webContents.getURL()); if (u.includes('id=colours')) w.setBounds({ x: 140, y: 110, width: 511, height: 333 }); if (u.includes('id=about')) w.setBounds({ x: 300, y: 200, width: 402, height: 288 }) } })
    await page.waitForTimeout(1000)
    check(panelWinCount(app) === 3, '3 panel windows open')
    await page.evaluate(() => window.xl.closeDecision('discard')).catch(() => {})
    const gone = await Promise.race([new Promise(r => app.process().once('exit', () => r(true))), new Promise(r => setTimeout(() => r(false), 15000))])
    check(gone, 'all panel windows close with the main window (app exited cleanly)')
    if (!gone) { try { process.kill(Ga.pid) } catch {} }
  } catch (e) { console.error(e); fail.push('G: ' + e) }
  let Gb = await launch(['--show', show, '--sequence', seq], udG)
  try {
    const { page, app } = Gb
    await ready(page)
    const lay = await page.evaluate(() => window.xl.getLayout())
    check(lay.panels.colours === 'window' && lay.panels.about === 'window' && lay.panels.settings === 'docked' && lay.panels.layer === 'docked', 'panels preference survived restart ' + JSON.stringify(lay.panels))
    const pc = await panelPage(app, 'colours'), pa = await panelPage(app, 'about')
    check(!!pc && !!pa, 'panel windows reopened after restart (not the closed-with-main effect:7 one)')
    const bc = await boundsOf(app, 'colours'), ba = await boundsOf(app, 'about')
    check(bc && bc.width === 511 && bc.height === 333 && bc.x === 140 && bc.y === 110 && ba && ba.width === 402 && ba.height === 288, `window bounds restored: colours ${bc && bc.width}x${bc.height}@${bc && bc.x},${bc && bc.y}; about ${ba && ba.width}x${ba && ba.height}`)
    check(panelWinCount(app) === 2, 'per-effect panel windows are not reopened automatically')
    // setLayout moves a panel out of window mode -> its window closes
    await page.evaluate(() => window.xl.setLayout({ panels: { about: 'closed' } })); await page.waitForTimeout(600)
    check(panelWinCount(app) === 1, 'setLayout panels.about = closed closes that window')
    await page.evaluate(() => window.xl.closeDecision('discard')).catch(() => {})
  } catch (e) { console.error(e); fail.push('G2: ' + e) }
  const sdGb = await shutdown(Gb); check(sdGb.clean, `G shut down cleanly in ${sdGb.ms} ms`)
  try { fs.rmSync(udG, { recursive: true, force: true }) } catch {}
}


// ---- H: Shader effect renders through the app (GL context in the addon), then the app closes cleanly
if (realEdit) {
  console.log('H: shader effect')
  const udH = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-ui-H-'))
  const fsFile = path.join(udH, 'magenta.fs')
  fs.writeFileSync(fsFile, '/*{ "DESCRIPTION": "solid", "CATEGORIES": ["Test"], "INPUTS": [] }*/\nvoid main() { gl_FragColor = vec4(1.0, 0.0, 1.0, 1.0); }\n')
  const H = await launch(['--show', show, '--sequence', seq], udH, {}, { keepLayout: true })
  try {
    const { page } = H
    await ready(page)
    const r = await page.evaluate(async fsf => {
      const sum = async n => { const f = await window.xl.getFrames(n, 1); let s = 0; for (const v of f) s += v; return s }
      const info = window.__xl.diag?.info ?? null
      const fr = 240 // 12 s at 50 ms
      const before = await sum(fr)
      const fx = await window.xl.addEffect('Columns', 0, 'Shader', 10000, 14000)
      const okSet = fx ? await window.xl.setEffectSetting(fx.id, 'E_0FILEPICKERCTRL_IFS', fsf) : false
      await window.xl.render()
      return { before, after: await sum(fr), added: !!fx, okSet }
    }, fsFile)
    console.log('  info  ', JSON.stringify(r))
    check(r.added && r.okSet && r.after > r.before, 'Shader effect added through the app renders (frame sum grows)')
    await page.evaluate(() => window.xl.closeDecision('discard')).catch(() => {})
  } catch (e) { console.error(e); fail.push('H: ' + e) }
  const sdH = await shutdown(H); check(sdH.clean, `H shut down cleanly in ${sdH.ms} ms after a shader render`)
  try { fs.rmSync(udH, { recursive: true, force: true }) } catch {}
}

console.log('started PIDs', started.join(','))
for (const d of [userData, udB]) try { fs.rmSync(d, { recursive: true, force: true }) } catch {}
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
