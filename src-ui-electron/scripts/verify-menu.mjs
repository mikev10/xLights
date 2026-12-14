// Menu bar: File / Edit / View / Playback / Help. Run: XL_SHOW=<copy of a show> node scripts/verify-menu.mjs   (needs a build)
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import { privateShow } from './private-show.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const show = privateShow(process.env.XL_SHOW), seq = process.env.XL_SEQ ?? path.join(show, 'Baby Shark EDM 2025.xsq')
const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-menu-'))
const app = await electron.launch({ args: [root, '--show', show, '--sequence', seq, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env, XL_MOCK_EDIT: '1' } })
try {
  const page = await app.firstWindow()
  await page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  await page.evaluate(() => window.xl.setLayout({ effects: 'row', preview: 'docked', panels: { settings: 'docked', colours: 'docked', layer: 'docked', about: 'docked' } })); await page.waitForTimeout(500)
  const E = (fn, arg) => page.evaluate(fn, arg)
  const openMenu = id => page.click(`[data-menubar="${id}"]`)
  const pick = async (menu, item) => { await openMenu(menu); await page.click(`.ctxmenu [data-menu="${item}"]`); await page.waitForTimeout(150) }
  const items = () => page.locator('.ctxmenu .citem').evaluateAll(e => e.map(x => ({ id: x.dataset.menu, off: x.disabled, on: x.getAttribute('aria-checked') })))
  const names = await page.locator('.menubar .mbtn').allTextContents()
  check(names.join(' ') === 'File Edit View Playback Help', 'menu bar shows: ' + names.join(', '))
  const counts = {}
  for (const id of ['file', 'edit', 'view', 'playback', 'help']) { await openMenu(id); counts[id] = (await items()).length; if (id === 'view') await page.screenshot({ path: path.join(shots, 'menu-view.png') }); await page.keyboard.press('Escape') }
  check(counts.file >= 6 && counts.edit === 12 && counts.view >= 20 && counts.playback === 5 && counts.help === 3, 'items per menu: ' + JSON.stringify(counts))
  check((await page.locator('.ctxmenu').count()) === 0, 'Escape closes the menu')

  // nothing selected: edit actions that need a selection are greyed out
  await openMenu('edit'); let ed = await items(); await page.keyboard.press('Escape')
  const off = id => ed.find(i => i.id === id)?.off
  check(off('cut') && off('delete') && off('longer') && off('undo') && !off('paste'), 'with nothing selected, Cut / Delete / Make longer / Undo are greyed out')
  const row = await E(() => window.__xl.model.rows.findIndex(r => r.name === 'Columns'))
  await E(r => window.__xl.model.add(r, 0, 'Twinkle', 23100, 23600), row); await page.waitForTimeout(150)
  const fx = () => E(r => window.__xl.model.rows[r].layers.flat().map(f => ({ s: f.startMs, e: f.endMs })), row)
  await pick('edit', 'longer'); const l1 = (await fx())[0]
  await pick('edit', 'shorter'); const l2 = (await fx())[0]
  check(l1.e > 23600 && l2.e === 23600, `Edit > Make longer / shorter: end ${l1.e} then ${l2.e}`)
  await pick('edit', 'delete'); check((await fx()).length === 0, 'Edit > Delete removes the effect')
  await pick('edit', 'undo'); check((await fx()).length === 1, 'Edit > Undo brings it back')

  // view
  await pick('view', 'panel-colours'); const c1 = await page.locator('[data-panel-col="colours"]').count()
  await pick('view', 'panel-colours'); const c2 = await page.locator('[data-panel-col="colours"]').count()
  check(c1 === 0 && c2 === 1, 'View > Colours hides and shows the panel')
  const v0 = await E(() => window.__xlPreview.view().three); await pick('view', 'pv-3d'); await page.waitForTimeout(300)
  const v1 = await E(() => window.__xlPreview.view().three); await openMenu('view'); const chk = (await items()).find(i => i.id === 'pv-3d').on; await page.keyboard.press('Escape'); await pick('view', 'pv-3d')
  check(v0 === true && v1 === false && chk === 'false', 'View > House preview in 3D switches the docked preview and its tick')
  await pick('view', 'layout-effects-panel'); const p1 = await page.locator('.effectspanel').count(); await pick('view', 'layout-effects-row')
  check(p1 === 1 && (await page.locator('.effectsrow').count()) === 1, 'View > Effects in a panel / in a row')

  // playback
  await E(() => window.__xl.player.seek(23000)); await pick('playback', 'next-mark'); const t1 = await E(() => window.__xl.player.timeMs)
  await page.keyboard.press('Control+ArrowRight'); const t2 = await E(() => window.__xl.player.timeMs); await page.keyboard.press('Control+ArrowLeft'); const t3 = await E(() => window.__xl.player.timeMs)
  await pick('playback', 'to-start'); const t4 = await E(() => window.__xl.player.timeMs)
  check(t1 > 23000 && t2 > t1 && t3 === t1 && t4 === 0, `Playback > Next timing mark ${t1}, Ctrl+Right ${t2}, Ctrl+Left ${t3}, Back to start ${t4}`)

  // keyboard: Alt+letter opens, Right moves to the next menu
  await page.keyboard.press('Alt+f'); const a1 = await page.locator('.ctxmenu').getAttribute('aria-label')
  await page.keyboard.press('ArrowRight'); const a2 = await page.locator('.ctxmenu').getAttribute('aria-label'); await page.keyboard.press('Escape')
  check(a1 === 'File menu' && a2 === 'Edit menu', `Alt+F opens "${a1}", Right arrow moves to "${a2}"`)

  // help
  await pick('help', 'shortcuts'); const keys = await page.locator('.keylist > div').count(); await page.screenshot({ path: path.join(shots, 'menu-shortcuts.png') }); await page.click('.modal .primary')
  check(keys >= 15, `Help > Keyboard shortcuts lists ${keys} shortcuts`)

  // file: unsaved changes are protected
  await pick('file', 'close-seq'); const ask = await page.locator('[aria-label="Unsaved changes"]').innerText()
  await page.click('[aria-label="Unsaved changes"] button:has-text("Keep editing")')
  check(/Save your changes first/.test(ask) && (await E(() => window.__xl.status)) === 'ready' && (await fx()).length === 1, 'File > Close sequence asks first when there are unsaved changes; "Keep editing" keeps everything')
  await pick('file', 'close-seq'); await page.click('[aria-label="Unsaved changes"] button:has-text("Discard changes")'); await page.waitForTimeout(400)
  check((await page.locator('.seqlist').count()) === 1, 'after "Discard changes" the sequence list is shown')
  await openMenu('file'); const f = await items(); await page.keyboard.press('Escape')
  check(f.find(i => i.id === 'save').off && f.find(i => i.id === 'close-seq').off && !f.find(i => i.id === 'open-show').off, 'with no sequence open, Save and Close are greyed out')
} catch (e) { console.error(e); fail.push(String(e)) }
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {}); try { app.process().kill() } catch {}
try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
