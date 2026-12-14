// Panel drag and drop: reorder docked panels by their header, clear drop marker, no re-render while dragging, order survives a restart.
// Run: XL_SHOW=<copy of a show> node scripts/verify-drag.mjs   (needs a build)
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import { privateShow } from './private-show.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const show = privateShow(process.env.XL_SHOW)
const seq = process.env.XL_SEQ ?? path.join(show, 'Baby Shark EDM 2025.xsq')
const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-drag-'))
const launch = async () => { const app = await electron.launch({ args: [root, '--show', show, '--sequence', seq, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env, XL_MOCK_EDIT: '1' } }); return { app, page: await app.firstWindow() } }
const ready = page => page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
const kill = async A => { const ex = new Promise(r => A.app.process().once('exit', r)); await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {}); await Promise.race([ex, new Promise(r => setTimeout(r, 8000))]); try { A.app.process().kill() } catch {} }
let A = await launch()
try {
  let { page, app } = A
  await ready(page)
  await page.evaluate(() => window.xl.setLayout({ effects: 'row', preview: 'docked', panels: { settings: 'docked', colours: 'docked', layer: 'docked', about: 'docked' } }))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => !/preview\.html|panel\.html/.test(x.webContents.getURL())).setSize(1440, 900))
  await page.waitForTimeout(600)
  const order = () => page.evaluate(() => [...document.querySelectorAll('[data-dropzone] > [data-drag-id]')].map(e => e.dataset.dragId))
  const head = id => page.locator(`[data-drag-id="${id}"] [data-drag-handle]`).first()
  const box = async id => page.locator(`[data-drag-id="${id}"]`).boundingBox()
  check(JSON.stringify(await order()) === '["settings","colours","layer","about","preview"]', 'default order: ' + (await order()).join(', '))

  const fit = await page.evaluate(() => { const r = document.querySelector('[data-drag-id="preview"]').getBoundingClientRect(), h = document.querySelector('[data-drag-id="preview"] .panelhead'); return { w: Math.round(r.width), right: Math.round(r.right), vw: innerWidth, headOver: h.scrollWidth - h.clientWidth, band: Math.round(document.querySelector('.band').getBoundingClientRect().width), cols: Math.round(document.querySelector('.cols').getBoundingClientRect().width) } })
  check(fit.right <= fit.vw && fit.headOver <= 0, 'house preview fits inside the window: ' + JSON.stringify(fit))
  // drag About to the front, checking the marker and the label mid-drag
  const h = await head('about').boundingBox(), first = await box('settings')
  await page.mouse.move(h.x + 60, h.y + 20); await page.mouse.down()
  await page.evaluate(() => { window.__mut = 0; window.__mo = new MutationObserver(m => { window.__mut += m.length }); window.__mo.observe(document.querySelector('.app'), { subtree: true, childList: true, attributes: true, characterData: true }) })
  await page.mouse.move(h.x + 40, h.y + 30, { steps: 3 })
  const tx = first.x + first.width * 0.25
  await page.mouse.move(tx, h.y + 60, { steps: 25 }); await page.waitForTimeout(80)
  const mid = await page.evaluate(() => { const m = document.querySelector('.dropmark'), g = document.querySelector('.panelghost'); const r = m?.getBoundingClientRect(); return { mark: !!m && !m.classList.contains('same'), x: r && Math.round(r.left), h: r && Math.round(r.height), w: r && r.width, text: g?.innerText, src: document.querySelector('[data-drag-id="about"]').classList.contains('dragsrc'), glow: m && getComputedStyle(m).boxShadow !== 'none' } })
  const muts = await page.evaluate(() => { window.__mo.disconnect(); return window.__mut })
  check(mid.mark && Math.abs(mid.x - first.x) <= 2 && mid.h >= 100 && mid.w === 4 && mid.glow, `drop bar at the left edge of the first panel, ${mid.h}px tall, glowing (x ${mid.x} vs ${Math.round(first.x)})`)
  check(/About this effect/.test(mid.text) && /before Effect settings/.test(mid.text), `label by the pointer says where it lands: "${mid.text.replace(/\n/g, ' | ')}"`)
  check(mid.src, 'the panel being moved is dimmed')
  check(muts <= 3, `the app itself did not re-render while dragging (${muts} DOM changes inside the app)`)
  await page.screenshot({ path: path.join(shots, 'drag-panel-mid.png') })
  await page.mouse.up(); await page.waitForTimeout(250)
  check(JSON.stringify(await order()) === '["about","settings","colours","layer","preview"]', 'after the drop: ' + (await order()).join(', '))
  check((await page.locator('.dropmark, .panelghost').count()) === 0 && !(await page.evaluate(() => document.body.classList.contains('panelmove'))), 'marker and ghost are gone after the drop')

  // the house preview moves too: drag it between Colours and Layer
  const ph = await head('preview').boundingBox(), lay = await box('layer')
  await page.mouse.move(ph.x + 40, ph.y + 20); await page.mouse.down(); await page.mouse.move(lay.x + 20, ph.y + 50, { steps: 20 }); await page.waitForTimeout(60)
  const t2 = await page.locator('.panelghost').innerText()
  await page.screenshot({ path: path.join(shots, 'drag-preview-mid.png') })
  await page.mouse.up(); await page.waitForTimeout(300)
  check(/before Layer/.test(t2) && JSON.stringify(await order()) === '["about","settings","colours","preview","layer"]', `house preview dropped before Layer: ${(await order()).join(', ')}`)
  const widths = await page.evaluate(() => [...document.querySelectorAll('.cols > .col')].map(c => Math.round(c.getBoundingClientRect().width)))
  check(Math.max(...widths) - Math.min(...widths) <= 2 && (await page.locator('.dockprev canvas').count()) === 1, `columns stay equal (${widths.join('/')}) and the preview still draws`)

  // no-op, far away and Escape leave things alone
  const before = JSON.stringify(await order())
  const sh = await head('settings').boundingBox()
  await page.mouse.move(sh.x + 60, sh.y + 20); await page.mouse.down(); await page.mouse.move(sh.x + 90, sh.y + 40, { steps: 5 }); await page.waitForTimeout(50)
  const same = await page.locator('.panelghost').innerText(); await page.mouse.up()
  await page.mouse.move(sh.x + 60, sh.y + 20); await page.mouse.down(); await page.mouse.move(700, 800, { steps: 10 }); await page.waitForTimeout(50)
  const away = await page.evaluate(() => ({ t: document.querySelector('.panelghost').innerText, hidden: document.querySelector('.dropmark').style.display === 'none' })); await page.mouse.up()
  await page.mouse.move(sh.x + 60, sh.y + 20); await page.mouse.down(); await page.mouse.move(1000, sh.y + 40, { steps: 10 }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(200)
  check(/Stays where it is/.test(same) && /leave it where it is/.test(away.t) && away.hidden && JSON.stringify(await order()) === before, 'dropping in place, far away, or pressing Escape changes nothing')

  // speed: 300 pointer moves during a drag
  await page.mouse.move(sh.x + 60, sh.y + 20); await page.mouse.down(); await page.mouse.move(sh.x + 80, sh.y + 40, { steps: 3 })
  const perf = await page.evaluate(() => new Promise(res => { const gaps = []; let last = performance.now(), n = 0, i = 0
    const tick = t => { gaps.push(t - last); last = t; for (let k = 0; k < 5; k++, i++) window.dispatchEvent(new PointerEvent('pointermove', { clientX: 100 + (i * 7) % 1200, clientY: 200 })); if (++n < 60) requestAnimationFrame(tick); else res({ worst: Math.max(...gaps.slice(2)), avg: gaps.slice(2).reduce((a, b) => a + b, 0) / (gaps.length - 2) }) }
    requestAnimationFrame(tick) }))
  await page.keyboard.press('Escape'); await page.mouse.up()
  check(perf.worst < 34 && perf.avg < 20, `dragging keeps up with the screen: average frame ${perf.avg.toFixed(1)} ms, worst ${perf.worst.toFixed(1)} ms over 60 frames`)

  // stacked panels (effects on the left + docked preview): vertical reorder
  await page.evaluate(() => window.xl.setLayout({ effects: 'panel' })); await page.waitForTimeout(500)
  const s0 = await order(); const lh = await head(s0[0]).boundingBox(), lastB = await box(s0[s0.length - 1])
  await page.mouse.move(lh.x + 60, lh.y + 15); await page.mouse.down(); await page.mouse.move(lh.x + 70, lastB.y + lastB.height - 5, { steps: 20 }); await page.waitForTimeout(60)
  const vm = await page.evaluate(() => { const r = document.querySelector('.dropmark').getBoundingClientRect(); return { w: Math.round(r.width), h: r.height, t: document.querySelector('.panelghost').innerText } })
  await page.screenshot({ path: path.join(shots, 'drag-stack-mid.png') })
  await page.mouse.up(); await page.waitForTimeout(300)
  const s1 = await order()
  check(vm.h === 4 && vm.w > 200 && /after/.test(vm.t) && s1[s1.length - 1] === s0[0], `stacked panels: horizontal bar ${vm.w}px wide, "${vm.t.replace(/\n/g, ' | ')}", order ${s1.join(', ')}`)
  await page.evaluate(() => window.xl.setLayout({ effects: 'row' })); await page.waitForTimeout(400)
  const want = JSON.stringify(await order())

  await kill(A); await new Promise(r => setTimeout(r, 1200))
  A = await launch(); ({ page, app } = A); await ready(page); await page.waitForTimeout(500)
  check(JSON.stringify(await order()) === want, 'the order survives a restart: ' + (await order()).join(', '))
} catch (e) { console.error(e); fail.push(String(e)) } finally { await kill(A) }
try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
