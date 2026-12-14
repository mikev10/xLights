// Length of an effect dragged onto the timeline: default length, wheel while dragging, Shift+Left/Right afterwards.
// Run: XL_SHOW=<copy of a show> node scripts/verify-length.mjs   (needs a build)
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import { privateShow } from './private-show.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const show = privateShow(process.env.XL_SHOW), seq = process.env.XL_SEQ ?? path.join(show, 'Baby Shark EDM 2025.xsq')
const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-len-'))
const app = await electron.launch({ args: [root, '--show', show, '--sequence', seq, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env, XL_MOCK_EDIT: '1' } })
try {
  const page = await app.firstWindow()
  await page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  const E = (fn, arg) => page.evaluate(fn, arg)
  const near = (a, b) => Math.abs(a - b) <= 1
  const row = await E(() => window.__xl.model.rows.findIndex(r => r.name === 'Columns'))
  const pos = ms => E(a => window.__xlTimeline.pos(a.row, 0, a.ms), { row, ms })
  const fx = () => E(r => window.__xl.model.rows[r].layers.flat().map(f => ({ s: f.startMs, e: f.endMs })).sort((a, b) => a.s - b.s), row)
  const ghost = () => E(() => window.__xlTimeline.ghost())
  const dragTo = async ms => { const it = await page.locator('.item[data-effect="Twinkle"]').boundingBox(); await page.mouse.move(it.x + it.width / 2, it.y + it.height / 2); await page.mouse.down(); const p = await pos(ms); await page.mouse.move(p.x - 150, p.y + 20, { steps: 6 }); await page.mouse.move(p.x, p.y, { steps: 6 }) }
  check(row > 0 && (await fx()).length === 0, 'test row "Columns" is empty')
  await E(() => { window.__xl.player.seek(80000); window.__xlTimeline.setZoom(100, 20000) }); await E(r => window.__xlTimeline.ensureVisible(r), row)
  const tp = await E(() => window.__xl.model.timingPts)
  const k = tp.findIndex((p, i) => p > 23000 && tp[i + 4] < 28000 && tp[i + 1] - p >= 200)
  check(k >= 0, `timing marks to work with: ${tp.slice(k, k + 5).join(', ')}`)

  // wheel while dragging: one mark per notch, label follows, never under one step
  await dragTo((tp[k] + tp[k + 1]) / 2)
  const g0 = await ghost()
  await page.mouse.wheel(0, -100); const g1 = await ghost(); await page.mouse.wheel(0, -100); const g2 = await ghost()
  await page.screenshot({ path: path.join(shots, 'length-wheel.png') })
  await page.mouse.wheel(0, 100); const g3 = await ghost()
  check(near(g0.s, tp[k]) && near(g0.e, tp[k + 1]) && near(g1.e, tp[k + 2]) && near(g2.e, tp[k + 3]) && near(g3.e, tp[k + 2]) && near(g3.s, tp[k]), `wheel up adds a timing mark per notch, wheel down removes one: ends ${[g0, g1, g2, g3].map(g => g.e).join(' -> ')}`)
  check(g2.label !== g0.label && /s\)/.test(g2.label), `the length shown follows: "${g0.label}" -> "${g2.label}"`)
  const sx = await E(() => window.__xlTimeline.view?.().scrollX ?? null)
  await page.mouse.up(); await page.waitForTimeout(200)
  let f = await fx()
  check(f.length === 1 && near(f[0].s, tp[k]) && near(f[0].e, tp[k + 2]), `dropped with the chosen length: ${f[0]?.s}-${f[0]?.e}`)

  // Shift+Right / Shift+Left after the drop
  await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(100); const a = (await fx())[0]
  await page.keyboard.press('Shift+ArrowLeft'); await page.waitForTimeout(100); const b = (await fx())[0]
  check(near(a.e, tp[k + 4]) && near(b.e, tp[k + 3]) && near(b.s, tp[k]), `Shift+Right twice then Shift+Left: end ${a.e} then ${b.e}`)
  for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowLeft'); await page.waitForTimeout(100); const c = (await fx())[0]
  check(c.e > c.s && near(c.e, tp[k + 1]), `shrinking stops at one step: ${c.s}-${c.e}`)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100); const u = (await fx())[0]
  check(u.e > c.e, 'each step is one undo')

  // growing stops at the next effect; wheel cannot push into it either
  await E(a => window.__xl.model.add(a.row, 0, 'Fire', a.s, a.e), { row, s: tp[k + 6], e: tp[k + 7] })
  await E(r => { const m = window.__xl.model; const f = m.rows[r].layers.flat().sort((a, b) => a.startMs - b.startMs)[0]; m.select(f.uid) }, row); await page.waitForTimeout(100)
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(150); f = await fx()
  check(f.length === 2 && near(f[0].e, tp[k + 6]), `growing stops at the next effect: ${f[0].e} (next starts ${f[1].s})`)

  // no timing track on, nothing after: one second, not the rest of the song; steps are a quarter second
  await E(() => window.__xl.model.setGuides(new Set())); await page.waitForTimeout(100)
  await E(() => window.__xl.player.seek(40000)); await E(() => window.__xlTimeline.setZoom(100, 38000))
  await dragTo(41000); const n0 = await ghost(); await page.mouse.wheel(0, -100); const n1 = await ghost(); await page.mouse.up(); await page.waitForTimeout(150)
  const dur = await E(() => window.__xl.player.durationMs)
  check(near(n0.s, 40000) && near(n0.e, 41000) && Math.abs(n1.e - n0.e - 250) <= 26 && n0.e < dur - 1000, `no timing track on: starts at the playhead, 1 s long (${n0.s}-${n0.e}), one wheel notch adds a quarter second (${n1.e})`)
} catch (e) { console.error(e); fail.push(String(e)) }
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {}); try { app.process().kill() } catch {}
try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
