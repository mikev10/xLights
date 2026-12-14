import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import { privateShow } from './private-show.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const show = privateShow(process.env.XL_SHOW), seq = path.join(show, 'Baby Shark EDM 2025.xsq')
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-pvtest-'))
const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
const app = await electron.launch({ args: [root, '--show', show, '--sequence', seq, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env } })
try {
  const page = await app.firstWindow()
  await page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  await page.evaluate(() => window.xl.setLayout({ effects: 'row', preview: 'docked' })); await page.waitForTimeout(1200)
  await page.locator('.dockprev').screenshot({ path: path.join(root, 'screenshots', 'pv-docked-idle.png') })
  await page.evaluate(() => window.xl.setLayout({ preview: 'window' })); await page.waitForTimeout(2500)
  const pv = app.windows().find(w => w.url().includes('preview.html'))
  await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find(x => x.webContents.getURL().includes('preview.html')); b.setSize(1300, 760); b.center() }); await pv.waitForTimeout(900)
  const first = await pv.evaluate(() => window.__xlPreview.view())
  check(first.three && first.depth > 0, `opens in 3D; the layout is ${Math.round(first.depth)} units deep`)
  await pv.screenshot({ path: path.join(root, 'screenshots', 'pv-3d-idle.png') })
  await pv.click('[data-testid="preview-3d"]'); await pv.waitForTimeout(500)
  await pv.screenshot({ path: path.join(root, 'screenshots', 'pv-idle.png') })
  // idle evenness: brightest pixel anywhere vs the unlit grey
  const idle = await pv.evaluate(() => { const c = document.querySelector('canvas'), g = c.getContext('webgl2'); const px = new Uint8Array(c.width * c.height * 4); window.__xlPreview.forceDraw(); return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => { g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, px); let max = 0, tint = 0; for (let i = 0; i < px.length; i += 4) { max = Math.max(max, px[i], px[i + 1], px[i + 2]); tint = Math.max(tint, Math.abs(px[i] - px[i + 2])) } r({ max, tint }) }))) })
  check(idle.max <= 42 && idle.max >= 30 && idle.tint <= 1, `idle: no spot brighter than the unlit grey (brightest ${idle.max} of 255, colour tint ${idle.tint})`)
  const v0 = await pv.evaluate(() => window.__xlPreview.view())
  await pv.mouse.move(900, 400); await pv.mouse.wheel(0, -600); await pv.waitForTimeout(150)
  const v1 = await pv.evaluate(() => ({ ...window.__xlPreview.view(), dot: window.__xlPreview.dot().pxPerUnit, label: document.querySelector('.pvzoom').textContent }))
  check(v0.zoom === 1 && v1.zoom > 2 && /%/.test(v1.label), `wheel zooms in: ${v1.zoom.toFixed(2)}x, label ${v1.label}, lights scale with it (${v1.dot.toFixed(1)} px per unit)`)
  await pv.mouse.move(600, 400); await pv.mouse.down(); await pv.mouse.move(450, 330, { steps: 8 }); await pv.mouse.up()
  const v2 = await pv.evaluate(() => window.__xlPreview.view())
  check(Math.round(v2.panX - v1.panX) === -150 && Math.round(v2.panY - v1.panY) === -70, `drag moves the picture with the pointer (${Math.round(v2.panX - v1.panX)}, ${Math.round(v2.panY - v1.panY)})`)
  await pv.evaluate(() => window.__xl) ; await page.evaluate(() => window.__xl.player.seek(62000)); await pv.waitForTimeout(900)
  await pv.screenshot({ path: path.join(root, 'screenshots', 'pv-zoomed.png') })
  await pv.click('[aria-label="Zoom out"]'); const v3 = await pv.evaluate(() => window.__xlPreview.view())
  await pv.click('[aria-label="Show the whole house"]'); const v4 = await pv.evaluate(() => window.__xlPreview.view())
  check(v3.zoom < v2.zoom && v4.zoom === 1 && v4.panX === 0 && v4.panY === 0, 'buttons: zoom out works and "show the whole house" resets')
  await pv.mouse.move(700, 300); await pv.mouse.wheel(0, -300); await pv.mouse.dblclick(700, 300); const v5 = await pv.evaluate(() => window.__xlPreview.view())
  check(v5.zoom === 1 && v5.panX === 0, 'double-click resets')
  // keyboard in 2D: + and - zoom, arrows move, 0 fits
  await pv.keyboard.press('+'); await pv.keyboard.press('+'); const k1 = await pv.evaluate(() => window.__xlPreview.view())
  await pv.keyboard.press('-'); const k2 = await pv.evaluate(() => window.__xlPreview.view())
  await pv.keyboard.press('ArrowRight'); await pv.keyboard.press('ArrowDown'); const k3 = await pv.evaluate(() => window.__xlPreview.view())
  await pv.keyboard.press('0'); const k4 = await pv.evaluate(() => window.__xlPreview.view())
  check(Math.abs(k1.zoom - 1.5625) < 0.01 && Math.abs(k2.zoom - 1.25) < 0.01 && k3.panX < k2.panX && k3.panY < k2.panY && k4.zoom === 1 && k4.panX === 0, `keys: + twice ${k1.zoom.toFixed(2)}x, - ${k2.zoom.toFixed(2)}x, arrows move the view, 0 fits`)
  // 3D: drag turns, Shift+drag moves, the choice is remembered
  await pv.click('[data-testid="preview-3d"]'); await pv.waitForTimeout(500)
  const t0 = await pv.evaluate(() => window.__xlPreview.view())
  await pv.mouse.move(600, 350); await pv.mouse.down(); await pv.mouse.move(480, 300, { steps: 8 }); await pv.mouse.up()
  const t1 = await pv.evaluate(() => window.__xlPreview.view())
  await pv.keyboard.down('Shift'); await pv.mouse.move(600, 350); await pv.mouse.down(); await pv.mouse.move(640, 380, { steps: 4 }); await pv.mouse.up(); await pv.keyboard.up('Shift')
  const t2 = await pv.evaluate(() => ({ ...window.__xlPreview.view(), saved: localStorage.getItem('xl.preview3d') }))
  check(t0.three && t1.yaw !== t0.yaw && t1.pitch !== t0.pitch && t1.panX === t0.panX && Math.round(t2.panX - t1.panX) === 40 && t2.yaw === t1.yaw && t2.saved === '1', `3D: drag turns the view (yaw ${t1.yaw.toFixed(2)}, pitch ${t1.pitch.toFixed(2)}), Shift+drag moves it, choice saved`)
  const q0 = await pv.evaluate(() => window.__xlPreview.view()); await pv.keyboard.press('ArrowLeft'); await pv.keyboard.press('Shift+ArrowLeft'); const q1 = await pv.evaluate(() => window.__xlPreview.view())
  check(q1.yaw !== q0.yaw && q1.panX > q0.panX, 'keys in 3D: an arrow turns the view, Shift+arrow moves it')
  await pv.waitForTimeout(300); await pv.screenshot({ path: path.join(root, 'screenshots', 'pv-3d-turned.png') })
  const lit3 = await pv.evaluate(() => window.__xlPreview.readPixels().lit)
  check(lit3 > 2000, `3D view draws the lit show (${lit3} lit pixels)`)
  await pv.mouse.dblclick(700, 300)
  const t3 = await pv.evaluate(() => window.__xlPreview.view()); check(t3.yaw === 0 && t3.zoom === 1 && t3.panX === 0, '3D: double-click goes back to the starting view')
  await pv.waitForTimeout(300); await pv.screenshot({ path: path.join(root, 'screenshots', 'pv-3d-lit.png') })
  const perf = await pv.evaluate(() => new Promise(res => { const gaps = []; let last = performance.now(), n = 0; const el = document.querySelector('.preview')
    const tick = t => { gaps.push(t - last); last = t; for (let k = 0; k < 4; k++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: n % 20 < 10 ? -40 : 40, clientX: 600, clientY: 300, bubbles: true, cancelable: true })); if (++n < 60) requestAnimationFrame(tick); else res({ worst: Math.max(...gaps.slice(2)), avg: gaps.slice(2).reduce((a, b) => a + b, 0) / (gaps.length - 2) }) }
    requestAnimationFrame(tick) }))
  check(perf.worst < 34 && perf.avg < 20, `zooming keeps up with the screen: average frame ${perf.avg.toFixed(1)} ms, worst ${perf.worst.toFixed(1)} ms`)
} catch (e) { console.error(e); fail.push(String(e)) }
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {}); try { app.process().kill() } catch {}
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
