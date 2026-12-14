// Editable settings: slider, choice, tick, colour on a real effect; read back, undo, save + reopen, popped-out window, locked, multi-select.
// Needs the REAL addon (no mock). Run: XL_SHOW=<copy of a show> node scripts/verify-settings.mjs   (after npm run build)
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcShow = process.env.XL_SHOW ?? (() => { throw new Error('Set XL_SHOW to a COPY of a show folder (never the real one)') })()
// work on a private copy of the show: edits and saves never touch the shared scratch show, and the layout gets a generated house picture
import zlib from 'node:zlib'
const show = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-setshow-'))
for (const f of fs.readdirSync(srcShow)) if (/^(xlights_.*\.xml|Baby Shark EDM 2025\.xsq)$/.test(f)) fs.copyFileSync(path.join(srcShow, f), path.join(show, f))
const seq = path.join(show, 'Baby Shark EDM 2025.xsq')
function png(w, h) { // plain RGB gradient
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = 40 + x * 2; raw[o + 1] = 60 + y * 3; raw[o + 2] = 120 } }
  const crcT = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = b => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
fs.writeFileSync(path.join(show, 'house.png'), png(64, 40))
{ const f = path.join(show, 'xlights_rgbeffects.xml'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/backgroundImage="[^"]*"/g, 'backgroundImage="' + path.join(show, 'house.png') + '"').replace(/<backgroundImage [^>]*\/>/, '').replace(/<settings>/, '<settings><backgroundImage value="' + path.join(show, 'house.png') + '"/>')) }
const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
const wait = ms => new Promise(r => setTimeout(r, ms))
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-set-'))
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
  let { app, page } = A
  const E = (fn, arg) => page.evaluate(fn, arg)
  const caps = await E(() => window.xl.getEffectControls('Butterfly').then(c => c.length))
  check(caps > 0, `real addon exposes controls (Butterfly: ${caps})`)

  // pick two effects of one type on different rows
  const fx = await E(() => { const o = []; window.__xl.model.rows.forEach(r => r.layers.forEach(l => l.forEach(f => o.push({ uid: f.uid, id: f.id, name: f.name, s: f.startMs, row: f.row })))); return o })
  const type = ['Butterfly', 'Bars', 'Spirals', 'Fan'].find(n => fx.filter(f => f.name === n).length >= 2) ?? fx[0].name
  const picks = fx.filter(f => f.name === type); const A1 = picks[0], B1 = picks.find(f => f.row !== A1.row) ?? picks[1]
  const controls = await E(n => window.xl.getEffectControls(n), type)
  const slider = controls.find(c => c.kind === 'slider' && !c.divisor && !c.decimal && c.max - c.min >= 4) ?? controls.find(c => c.kind === 'slider')
  const choice = controls.find(c => c.kind === 'choice' && (c.choices?.length ?? 0) >= 2)
  const tick = controls.find(c => c.kind === 'check')
  console.log('  info  testing', type, 'slider', slider?.key, 'choice', choice?.key, 'check', tick?.key)
  const sel = uid => E(u => window.__xl.model.select(u, 'set'), uid)
  const idle = () => E(() => window.__xl.model.idle())
  const vals = async id => (await E(i => window.xl.getEffectValues(i), id)) ?? { settings: {}, palette: {} }
  const idOf = uid => E(u => window.__xl.model.get(u).id, uid)
  const settleSel = async uid => { await sel(uid); await page.waitForSelector('[data-panel-col=settings] [data-key]', { timeout: 15000 }); await wait(500) }
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+z'); await idle(); await wait(250) }
  const redo = async () => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+Shift+z'); await idle(); await wait(250) }
  const col = '[data-panel-col=settings]'

  await settleSel(A1.uid)
  check(!(await page.locator('text=Editing settings arrives later').count()), 'the "Editing settings arrives later" note is gone')
  const id = await idOf(A1.uid)
  const v0 = await vals(id)

  // slider: commit on release, one undo step
  if (slider) {
    const sl = page.locator(`${col} input[type=range][data-key="${slider.key}"]`)
    const before = await sl.inputValue()
    await sl.focus(); await page.keyboard.press('End'); await idle(); await wait(300)
    const v1 = await vals(id)
    check(v1.settings[slider.key] === String(slider.max), `slider ${slider.key} set to its maximum and read back: ${v1.settings[slider.key]} (max ${slider.max})`)
    await undo()
    const v2 = await vals(id)
    check(v2.settings[slider.key] !== String(slider.max) && (v2.settings[slider.key] ?? String(before)) === (v0.settings[slider.key] ?? String(before)), `Ctrl+Z restores the slider: ${v2.settings[slider.key]} (was ${v0.settings[slider.key] ?? 'default'})`)
    await redo()
    check((await vals(id)).settings[slider.key] === String(slider.max), 'redo re-applies the slider')
    await undo()
  }
  // choice
  if (choice) {
    const s1 = page.locator(`${col} select[data-key="${choice.key}"]`)
    const cur = await s1.inputValue(); const next = choice.choices.find(c => c !== cur)
    await s1.selectOption(next); await idle(); await wait(300)
    check((await vals(id)).settings[choice.key] === next, `choice ${choice.key} -> "${next}" read back`)
    await undo()
    check((await vals(id)).settings[choice.key] !== next, 'Ctrl+Z restores the choice')
  }
  // tick
  if (tick) {
    const cb = page.locator(`${col} input[type=checkbox][data-key="${tick.key}"]`)
    const was = await cb.isChecked(); await cb.click(); await idle(); await wait(300)
    check((await vals(id)).settings[tick.key] === (was ? '0' : '1'), `checkbox ${tick.key} toggled and read back`)
    await undo()
    check(((await vals(id)).settings[tick.key] ?? (was ? '1' : '0')) === (was ? '1' : '0'), 'Ctrl+Z restores the checkbox')
  }
  // colour: swatch picker + tick
  await page.locator('[data-panel-col=colours] [data-sw="3"]').click()
  await page.waitForSelector('[data-testid=colour-picker]')
  await page.screenshot({ path: path.join(shots, 'layout-settings-edit.png') })
  await page.locator('.cp-pre[title="#FF00FF"]').click(); await idle(); await wait(300)
  check((await vals(id)).palette['C_BUTTON_Palette3'] === '#FF00FF', `colour 3 set to #FF00FF: ${(await vals(id)).palette['C_BUTTON_Palette3']}`)
  await page.keyboard.press('Escape'); await wait(200)
  const tick3 = (await vals(id)).palette['C_CHECKBOX_Palette3'] === '1'
  await page.locator('[data-panel-col=colours] [data-tick="3"]').click(); await idle(); await wait(300)
  check(((await vals(id)).palette['C_CHECKBOX_Palette3'] === '1') === !tick3, 'colour 3 tick toggled')
  await undo(); check(((await vals(id)).palette['C_CHECKBOX_Palette3'] === '1') === tick3, 'Ctrl+Z restores the colour 3 tick')
  await undo(); check((await vals(id)).palette['C_BUTTON_Palette3'] !== '#FF00FF', 'Ctrl+Z restores the colour')
  check((await page.locator('[data-panel-col=colours] input[type=range]').count()) >= 1, 'Colours panel has its brightness slider')
  const layerSel = page.locator('[data-panel-col=layer] select').first()
  check((await layerSel.count()) === 1, 'Layer panel has the blending choice')
  const lkey = await layerSel.getAttribute('data-key'); const lopts = await layerSel.locator('option').allInnerTexts()
  const lcur = await layerSel.inputValue(); const lnext = lopts.find(o => o !== lcur)
  await layerSel.selectOption(lnext); await idle(); await wait(300)
  check((await vals(id)).settings[lkey] === lnext, `Layer blending ${lkey} -> "${lnext}" read back`)
  await undo(); check((await vals(id)).settings[lkey] !== lnext, 'Ctrl+Z restores the blending')

  // Layer panel order and the collapsed "More" section
  const lorder = await page.locator('[data-panel-col=layer] [data-ctl], [data-panel-col=layer] [data-testid=fade-in]').evaluateAll(l => l.map(e => e.getAttribute('data-ctl') ?? 'fade'))
  check(lorder[0] === 'T_CHOICE_LayerMethod' && lorder[1] === 'fade' && lorder.indexOf('T_CHOICE_In_Transition_Type') > 1, 'Layer panel order: Blending, Fade in/out, transition types: ' + lorder.slice(0, 5).join(', '))
  check(!lorder.includes('T_SPINCTRL_FreezeEffectAtFrame') && !lorder.includes('T_CHECKBOX_LayerMorph'), 'obscure Layer controls are hidden under "More"')
  await page.locator('[data-panel-col=layer] [data-testid=more-toggle]').click(); await wait(300)
  check((await page.locator('[data-ctl=T_SPINCTRL_FreezeEffectAtFrame] em').innerText()) === 'Off', 'Freeze at frame reads "Off" at its default')
  check((await page.locator('[data-ctl=T_SPINCTRL_FreezeEffectAtFrame] > span').innerText()) === 'Freeze at frame' && (await page.locator('[data-ctl=E_SLIDER_Butterfly_Style], [data-ctl]').first().count()) > 0, 'plain-English labels')
  await page.locator('[data-panel-col=layer] [data-testid=more-toggle]').click()

  // a plain E_ checkbox on an effect that has one
  {
    const names = [...new Set(fx.map(f => f.name))]
    let found = null
    for (const n of names) { const cs = await E(x => window.xl.getEffectControls(x), n); const ck = cs.find(c => c.kind === 'check' && c.key.startsWith('E_')); if (ck) { found = { n, ck }; break } }
    if (!found) check(false, 'an effect with an E_ checkbox exists in the sequence')
    else {
      const t = fx.find(f => f.name === found.n); const tid = await idOf(t.uid)
      await settleSel(t.uid)
      const cb = page.locator(col + ' input[type=checkbox][data-key="' + found.ck.key + '"]')
      const was = await cb.isChecked(); await cb.click(); await idle(); await wait(300)
      check(((await vals(tid)).settings[found.ck.key] ?? (was ? '1' : '0')) === (was ? '0' : '1'), found.n + ' checkbox ' + found.ck.key + ' toggled and read back')
      await undo(); check(((await vals(tid)).settings[found.ck.key] ?? (was ? '1' : '0')) === (was ? '1' : '0'), 'Ctrl+Z restores the checkbox')
      await settleSel(A1.uid)
    }
  }

  // house picture behind the docked preview
  await E(() => { localStorage.setItem('xl.preview3d', '0'); window.dispatchEvent(new Event('xl-preview3d')) }); await page.waitForTimeout(400) // the picture is flat, so it only shows in the 2D view
  await E(() => window.xl.setLayout({ preview: 'docked' })); await wait(1200)
  const pic = page.locator('[data-testid=house-picture]')
  if (await pic.count()) {
    await page.waitForFunction(() => { const i = document.querySelector('[data-testid=house-picture]'); return i && i.complete && i.naturalWidth > 0 }, null, { timeout: 10000 }).catch(() => {})
    const box = await pic.evaluate(i => { const r = i.getBoundingClientRect(), p = i.parentElement.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), nat: i.naturalWidth, vis: getComputedStyle(i).display !== 'none', inside: r.right > p.left && r.left < p.right && r.bottom > p.top && r.top < p.bottom } })
    check(box.nat > 0 && box.vis && box.w > 20 && box.inside, 'house picture is drawn behind the docked preview: ' + JSON.stringify(box))
    await page.locator('.dockprev').screenshot({ path: path.join(shots, 'layout-preview-background.png') })
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-housePicture"]'); await page.waitForTimeout(250); await wait(500)
    check((await page.locator('[data-testid=house-picture]').count()) === 0, 'Layout > Show house picture off hides it')
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-housePicture"]'); await page.waitForTimeout(250); await wait(500)
    check((await page.locator('[data-testid=house-picture]').count()) === 1, 'Layout > Show house picture on shows it again')
    await sel(A1.uid); await wait(400)
  } else console.log('  info  no house picture', JSON.stringify(await E(() => window.xl.getPreviewNodes().then(n => n && { u: n.backgroundUrl, w: n.previewWidth, a: n.backgroundAlpha, p: n.preview }))), 'img tags', await page.locator('img.pvbg').count())
  await E(() => window.xl.setLayout({ preview: 'window' }))
  let pv; for (let i = 0; i < 80 && !pv; i++) { pv = app.windows().find(w => w.url().includes('preview.html')); await wait(250) }
  if (pv) {
    await pv.waitForFunction(() => { const i = document.querySelector('[data-testid=house-picture]'); return i && i.complete && i.naturalWidth > 0 }, null, { timeout: 15000 }).catch(() => {})
    check(await pv.evaluate(() => { const i = document.querySelector('[data-testid=house-picture]'); return !!i && i.naturalWidth > 0 && getComputedStyle(i).display !== 'none' }), 'house picture is drawn in the separate preview window')
  } else check(false, 'preview window opened')
  await wait(500)
  await sel(A1.uid); await wait(500)

  // locked effects are read only
  await E(u => { window.__xl.model.get(u).locked = true; window.__xl.model.touch() }, A1.uid); await wait(500)
  check(await page.locator(`${col} [data-key]`).evaluateAll(l => l.length > 0 && l.every(e => e.disabled)), 'locked effect: every settings control is disabled')
  await E(u => { window.__xl.model.get(u).locked = false; window.__xl.model.touch() }, A1.uid); await wait(500)

  // popped-out window edits
  await page.locator(`${col} [data-panel-pop]`).click()
  let pw; for (let i = 0; i < 60 && !pw; i++) { pw = app.windows().find(w => w.url().includes('panel.html') && decodeURIComponent(w.url()).includes('id=settings')); await wait(250) }
  check(!!pw, 'Effect settings opens in its own window')
  if (pw && slider) {
    await pw.waitForSelector(`input[type=range][data-key="${slider.key}"]`, { timeout: 15000 })
    await pw.locator(`input[type=range][data-key="${slider.key}"]`).focus(); await pw.keyboard.press('End'); await wait(900); await idle()
    check((await vals(id)).settings[slider.key] === String(slider.max), 'slider changed in the popped-out window is written')
    check((await E(([u, k]) => window.__xl.model.valuesOf(u)?.settings[k], [A1.uid, slider.key])) === String(slider.max), 'main window model has the new value')
    await undo(); await wait(900)
    check((await vals(id)).settings[slider.key] !== String(slider.max), 'Ctrl+Z in the main window undoes the window edit')
  }
  if (pw && choice) {
    const cur = await pw.locator(`select[data-key="${choice.key}"]`).inputValue(); const next = choice.choices.find(c => c !== cur)
    await pw.locator(`select[data-key="${choice.key}"]`).selectOption(next); await wait(900); await idle()
    check((await vals(id)).settings[choice.key] === next, 'choice changed in the popped-out window is written')
    await undo(); await wait(500)
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('panel.html'))?.close()); await wait(900)

  // multi-select: each column edits its own effect
  await sel(A1.uid); await E(u => window.__xl.model.select(u, 'toggle'), B1.uid); await wait(800)
  const idB = await idOf(B1.uid), idA = await idOf(A1.uid)
  const aBefore = await vals(idA)
  if (slider) {
    const sb = page.locator(`[data-effect-col="${B1.uid}"] input[type=range][data-key="${slider.key}"]`)
    if (await sb.count()) {
      await sb.focus(); await page.keyboard.press('End'); await idle(); await wait(400)
      check((await vals(idB)).settings[slider.key] === String(slider.max) && (await vals(idA)).settings[slider.key] === aBefore.settings[slider.key], 'multi-select: the second column edits only its own effect')
      await undo()
    } else check(false, 'multi-select column shows the slider (first 6 controls)')
  }
  await page.screenshot({ path: path.join(shots, 'layout-settings-multi.png') })

  // save + reopen keeps it
  await sel(A1.uid); await wait(500)
  const setKey = slider ?? tick
  if (setKey) {
    const target = slider ? String(slider.max) : '1'
    await page.locator(`${col} [data-key="${setKey.key}"]`).focus()
    if (slider) await page.keyboard.press('End'); else await page.locator(`${col} [data-key="${setKey.key}"]`).click()
    await idle(); await wait(300)
    await page.locator('[data-panel-col=colours] [data-sw="4"]').click(); await page.locator('.cp-pre[title="#00FFFF"]').click(); await idle(); await wait(300); await page.keyboard.press('Escape')
    const ok = await E(() => window.__xl.model.save()); check(ok, 'save succeeds')
    await stop(); await wait(1500)
    A = await launch(); ({ app, page } = A)
    const fx2 = await page.evaluate(() => { const o = []; window.__xl.model.rows.forEach(r => r.layers.forEach(l => l.forEach(f => o.push({ id: f.id, name: f.name, s: f.startMs, row: f.row })))); return o })
    const same = fx2.find(f => f.name === type && f.s === A1.s && f.row === A1.row)
    const vv = same ? await page.evaluate(i => window.xl.getEffectValues(i), same.id) : null
    check(!!vv && vv.settings[setKey.key] === target && vv.palette['C_BUTTON_Palette4'] === '#00FFFF', `after save + reopen the edits are still there: ${setKey.key}=${vv?.settings[setKey.key]} colour4=${vv?.palette['C_BUTTON_Palette4']}`)
  }
} catch (e) { console.error(e); fail.push(String(e)) }
await stop()
try { fs.rmSync(show, { recursive: true, force: true }) } catch {}
try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
