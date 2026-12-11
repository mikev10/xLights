// End-to-end check of the built app (npm run build first). Fails if any fallback path is active.
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const show = process.env.XL_SHOW ?? 'C:\\Users\\Mike\\AppData\\Local\\Temp\\claude\\s\\749834841345\\scratchpad\\show'
const seq = process.env.XL_SEQ ?? path.join(show, 'Baby Shark EDM 2025.xsq')
const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-ui-'))
const fail = []; const check = (ok, msg) => { console.log(ok ? '  ok  ' : '  FAIL', msg); if (!ok) fail.push(msg) }
const started = []

async function launch(extra, ud = userData) {
  const app = await electron.launch({ args: [root, ...extra, '--user-data', ud], cwd: root, executablePath: electronExe() })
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
  check(d.caps.renderAsync && d.caps.previewNodes && d.caps.sequenceElements && d.caps.previews, 'addon provides renderAsync/getPreviewNodes/getSequenceElements/getPreviews ' + JSON.stringify(d.caps))
  check(!d.placeholder && d.nodes === 5077 && d.models === 153, `real Default layout: ${d.nodes} nodes / ${d.models} models`)
  check(d.rows === 90 && d.effects === 1123, `timeline data: ${d.rows} rows / ${d.effects} effects`)
  check(JSON.stringify(d.previews) === JSON.stringify(['Default', 'Christmas (no stars)', 'Halloween', 'House 2']), 'previews ' + JSON.stringify(d.previews))
  await page.evaluate(() => window.__xl.player.seek(86000)); await page.waitForTimeout(800)
  const r = await page.evaluate(() => { const p = window.__xl.player; return { frame: p.frame, nz: window.__xl.frameNonZero(p.frame), audio: !!p.audio, aerr: p.audio?.error?.message ?? null, px: window.__xlPreview.readPixels() } })
  check(r.frame === 1720 && r.nz > 0, `frame ${r.frame} cache non-zero bytes: ${r.nz}`)
  check(r.px.lit > 2000, `canvas lit pixels: ${r.px.lit}`)
  check(r.audio && !r.aerr, 'audio element present, no error')
  await page.screenshot({ path: path.join(shots, 'preview.png') })
  // timeline: drag the splitter up to enlarge it, then capture
  const sp = await page.locator('.splitter').boundingBox()
  await page.mouse.move(sp.x + 200, sp.y + 3); await page.mouse.down(); await page.mouse.move(sp.x + 200, sp.y - 250, { steps: 8 }); await page.mouse.up()
  const th = (await page.locator('.timeline').boundingBox()).height
  check(th > 450, `splitter drag grew timeline to ${Math.round(th)} px`)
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
  check(sw.playing && sw.t > t1 + 500 && sw.lit > 500, `preview switch during playback: playing=${sw.playing} t=${Math.round(sw.t)} lit=${sw.lit}`)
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

console.log('started PIDs', started.join(','))
for (const d of [userData, udB]) try { fs.rmSync(d, { recursive: true, force: true }) } catch {}
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
