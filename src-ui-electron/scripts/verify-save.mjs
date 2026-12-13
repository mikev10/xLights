// Save during render: a save requested while a re-render runs is never lost (runs after it, button says Saving...), close/discard never hangs.
// Needs the REAL addon. Run: XL_SHOW=<copy of a show> node scripts/verify-save.mjs   (after npm run build)
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcShow = process.env.XL_SHOW ?? (() => { throw new Error('Set XL_SHOW to a COPY of a show folder (never the real one)') })()
// work on a private copy of the show: edits and saves never touch the shared scratch show, and the layout gets a generated house picture
const show = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-savshow-'))
for (const f of fs.readdirSync(srcShow)) if (/^(xlights_.*\.xml|Baby Shark EDM 2025\.xsq)$/.test(f)) fs.copyFileSync(path.join(srcShow, f), path.join(show, f))
const seq = path.join(show, 'Baby Shark EDM 2025.xsq')
const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
const wait = ms => new Promise(r => setTimeout(r, ms))
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-sav-'))
let A = null
const launch = async () => {
  const env = { ...process.env }; delete env.XL_MOCK_EDIT
  const app = await electron.launch({ args: [root, '--show', show, '--sequence', seq, '--user-data', ud], cwd: root, executablePath: electronExe(), env })
  const page = await app.firstWindow()
  await page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => !/(panel|preview)\.html/.test(x.webContents.getURL())).setSize(1440, 900))
  await wait(800)
  return { app, page }
}
const stop = async () => {
  if (!A) return
  const exited = new Promise(r => A.app.process().once('exit', r))
  await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {})
  await Promise.race([exited, wait(8000)])
  try { A.app.process().kill() } catch {}
  A = null
}
try {
  A = await launch()
  const { app, page } = A
  const E = (fn, arg) => page.evaluate(fn, arg)
  const N = Number(process.env.XL_SAVE_ROUNDS ?? 10)
  // the effect with the most nodes under it: pick the last row that has effects (big groups sit lower), move it a little each round
  const pick = await E(() => { const m = window.__xl.model, o = []; m.rows.forEach((r, ri) => r.layers.forEach((l, li) => l.forEach(f => { if (f.endMs - f.startMs > 400 && !f.locked && m.canPlace(ri, li, f.startMs + 40, f.endMs + 40, new Set([f.uid]))) o.push({ uid: f.uid, row: ri, layer: li, s: f.startMs, e: f.endMs }) }))); return o.sort((x, y) => y.row - x.row)[0] })
  let cur = pick; await E(u => { window.__pickUid = u }, pick.uid); console.log('  info  pick', JSON.stringify(pick))
  const times = []
  for (let i = 0; i < N; i++) {
    const ds = (i % 2 ? -1 : 1) * 40
    const mode = i % 3 // 0: Ctrl+S, 1: Save button, 2: Ctrl+S right after the debounce fired (render running)
    await E(p => { const m = window.__xl.model; m.moveMany([{ uid: p.uid, row: p.row, layer: p.layer, s: p.s + p.ds, e: p.e + p.ds }]) }, { ...cur, ds })
    cur = { ...cur, s: cur.s + ds, e: cur.e + ds }
    if (mode === 2) await page.waitForSelector('[data-testid=rendering]', { timeout: 15000 }).catch(() => {})
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.blur())) // keys must still work when the window is not focused
    const t0 = Date.now()
    if (mode === 1) await page.click('button.btn.primary:has-text("Sav")'); else await page.keyboard.press('Control+s')
    const sawSaving = await page.waitForFunction(() => /Saving/.test(document.querySelector('button.btn.primary')?.textContent ?? '') || !window.__xl.model.dirty, null, { timeout: 5000 }).then(() => true).catch(() => false)
    await page.waitForFunction(() => !window.__xl.model.dirty, null, { timeout: 120000 }).catch(() => {})
    const ms = Date.now() - t0, clean = !(await E(() => window.xl.isDirty())) && !(await E(() => window.__xl.model.dirty))
    times.push(ms)
    check(clean && (mode !== 2 || sawSaving), `round ${i} (${['Ctrl+S','Save button','Ctrl+S during render'][mode]}): saved after ${ms} ms${sawSaving ? '' : ' (button never showed Saving...)'}`)
    await page.waitForFunction(() => !document.querySelector('[data-testid=rendering]'), null, { timeout: 120000 }).catch(() => {})
  }
  // discard while a render runs must not hang
  await E(p => window.__xl.model.moveMany([{ uid: p.uid, row: p.row, layer: p.layer, s: p.s + 40, e: p.e + 40 }]), cur)
  await page.waitForSelector('[data-testid=rendering]', { timeout: 15000 }).catch(() => {})
  const exited = new Promise(r => app.process().once('exit', () => r(true)))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => !/(panel|preview)\.html/.test(x.webContents.getURL())).close())
  await page.waitForSelector('.modal', { timeout: 5000 })
  const t1 = Date.now(); await page.click('.modal button:has-text("Discard changes")')
  const ok = await Promise.race([exited, wait(60000).then(() => false)])
  check(ok === true, `Discard changes during a render closes the app (${Date.now() - t1} ms)`)
  A = null
} catch (e) { check(false, 'script error: ' + (e?.stack ?? e)) }
finally { await stop() }
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
