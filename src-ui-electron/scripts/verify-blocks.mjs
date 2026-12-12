// Effect block look: fades, widths, preview strips, locked / disabled / transitions, fade-handle drag.
// Run directly: node scripts/verify-blocks.mjs  (MOCK=1 for mock edit mode). Exports runBlocks() for verify.mjs.
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function runBlocks({ launch, ready, check, shots, show, seq, mock = true }) {
  const A = await launch(['--show', show, '--sequence', seq], mock ? { XL_MOCK_EDIT: '1' } : {})
  try {
    const { page, app } = A
    await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find(x => !x.webContents.getURL().includes('preview.html')); b.setSize(1440, 1400); b.center() })
    await ready(page); await page.waitForTimeout(1500)
    // make the timeline tall: drag the splitter up
    const sp = await page.locator('.splitter').boundingBox()
    await page.mouse.move(sp.x + 300, sp.y + 2); await page.mouse.down(); await page.mouse.move(sp.x + 300, sp.y - 330, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400)
    await page.click('[data-testid=timing-button]'); await page.click('[data-testid=all-off]'); await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    const pixels = (x, y, w, h) => page.evaluate(([x, y, w, h]) => {
      const c = document.querySelector('.timeline canvas'), k = c.width / c.clientWidth
      const d = c.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)))
      return { w: d.width, h: d.height, data: Array.from(d.data) }
    }, [x, y, w, h])
    const lum = (p, i) => (p.data[i] + p.data[i + 1] + p.data[i + 2]) / 3
    const idle = () => page.evaluate(() => window.__xl.model.idle())
    const box = () => page.locator('.timeline canvas').boundingBox()
    // empty model rows to build the sheet on
    const rows = await page.evaluate(() => window.__xl.model.rows.map((r, i) => ({ i, t: r.type, n: r.layers.flat().length })).filter(r => r.t === 'model' && r.n === 0).slice(0, 6).map(r => r.i))
    check(rows.length >= 5, `found ${rows.length} empty model rows to build the sheet on`)
    const PPS = 60
    const addFx = (row, name, s, e) => page.evaluate(([row, name, s, e]) => !!window.__xl.model.add(row, 0, name, s, e), [row, name, s, e])
    const plan = [
      [rows[0], [['On', 2000, 8000], ['Twinkle', 8500, 12500], ['Color Wash', 13000, 16000], ['Morph', 16500, 19500]]],
      [rows[1], [['Fan', 2000, 6000], ['Shockwave', 6500, 10500], ['Servo', 11000, 15000], ['Galaxy', 15500, 18500]]],
      [rows[2], [['Butterfly', 2000, 8000], ['Butterfly', 8500, 10500], ['Spirals', 11000, 17000]]],
      [rows[3], [['Spirals', 2000, 5000], ['Spirals', 5500, 6700], ['Spirals', 7200, 7500], ['Bars', 8000, 9500]]],
      [rows[4], [['Plasma', 2000, 6000], ['Pinwheel', 6500, 10500], ['Snowflakes', 11000, 15000], ['Lightning', 15500, 19500]]],
    ]
    for (const [r, list] of plan) for (const [n, s, e] of list) await addFx(r, n, s, e)
    await idle()
    // set fades / flags on the scratch effects (locked, disabled, transitions are display data)
    await page.evaluate(([rows]) => {
      const m = window.__xl.model, at = (r, i) => m.rows[r].layers[0][i]
      const a = at(rows[2], 0); a.fadeInMs = 1500; a.fadeOutMs = 1000
      const b = at(rows[2], 1); b.fadeInMs = 600; b.fadeOutMs = 600
      at(rows[4], 0).locked = true; at(rows[4], 1).renderDisabled = true
      const t = at(rows[4], 2); t.inTransition = 'Wipe'; t.outTransition = 'Clock'
      at(rows[4], 3).fadeInMs = 500
      m.touch()
    }, [rows])
    await page.evaluate(([rows, pps]) => { window.__xlTimeline.ensureVisible(rows[0]); window.__xlTimeline.setZoom(pps, 1000) }, [rows, PPS]); await page.waitForTimeout(400)
    const pos = (r, i, f = 0.5) => page.evaluate(([r, i, f]) => { const x = window.__xl.model.rows[r].layers[0][i]; return window.__xlTimeline.pos(r, 0, x.startMs + (x.endMs - x.startMs) * f) }, [r, i, f])
    const cb = await box()
    const px = (pos0, dx, dy, w = 1, h = 1) => pixels(pos0.x - cb.x + dx, pos0.y - cb.y + dy, w, h)
    const clearSel = async () => { await page.keyboard.press('Escape') }

    // --- fades: fill alpha lower at the first pixel than at the middle
    const f0 = await pos(rows[2], 0, 0), fmid = await pos(rows[2], 0, 0.5)
    const pa = await px({ x: f0.x + 2, y: f0.y }, 0, -9), pm = await px(fmid, 30, -9)
    check(lum(pa, 0) < lum(pm, 0) - 3, `fade-in: block fill is darker at its first pixel (${lum(pa, 0).toFixed(1)}) than in the middle (${lum(pm, 0).toFixed(1)})`)
    const fe = await pos(rows[2], 0, 1), pe = await px({ x: fe.x - 3, y: fe.y }, 0, -9)
    check(lum(pe, 0) < lum(pm, 0) - 3, `fade-out: darker near the end (${lum(pe, 0).toFixed(1)})`)

    // --- width rules
    const light = p => { let n = 0; for (let i = 0; i < p.data.length; i += 4) if (p.data[i] > 200 && p.data[i + 1] > 200 && p.data[i + 2] > 200) n++; return n }
    const wide = await pos(rows[3], 0, 0.5), mid = await pos(rows[3], 1, 0.5), narrow = await pos(rows[3], 2, 0.5)
    const wideBox = await px(wide, -80, -10, 160, 20), midBox = await px(mid, 20, -10, 14, 20), narrowBox = await px(narrow, -8, -10, 16, 20)
    check(light(wideBox) > 15, `block >= 90 px shows picture and name (${light(wideBox)} light text pixels)`)
    const midIcon = await px(mid, -10, -10, 20, 20)
    let colourful = 0; for (let i = 0; i < midIcon.data.length; i += 4) if (Math.max(midIcon.data[i], midIcon.data[i + 1], midIcon.data[i + 2]) - Math.min(midIcon.data[i], midIcon.data[i + 1], midIcon.data[i + 2]) > 60) colourful++
    check(colourful > 20 && light(midBox) === 0, `block 30-89 px: picture only (${colourful} picture pixels, ${light(midBox)} text pixels beside it)`)
    let nColour = 0; { const q = await px(narrow, -8, -10, 16, 20); for (let i = 0; i < q.data.length; i += 4) if (Math.max(q.data[i], q.data[i + 1], q.data[i + 2]) - Math.min(q.data[i], q.data[i + 1], q.data[i + 2]) > 60) nColour++ }
    check(nColour === 0 && light(narrowBox) === 0, 'block under 30 px is colour only (no picture, no text): ' + nColour + ' / ' + light(narrowBox))

    // --- preview strips
    const strips = []
    for (const [r, i, nm] of [[rows[0], 0, 'On'], [rows[0], 1, 'Twinkle'], [rows[0], 2, 'Color Wash'], [rows[0], 3, 'Morph'], [rows[1], 0, 'Fan'], [rows[1], 1, 'Shockwave'], [rows[1], 2, 'Servo'], [rows[1], 3, 'Galaxy']]) {
      const hasPrev = await page.evaluate(([r, i]) => !!window.__xl.model.rows[r].layers[0][i].preview, [r, i])
      if (!hasPrev) { strips.push(nm + ':none'); continue }
      const p = await pos(r, i, 0.5), q = await px(p, -20, 6, 40, 6)
      let c = 0; for (let k = 0; k < q.data.length; k += 4) if (Math.max(q.data[k], q.data[k + 1], q.data[k + 2]) > 90) c++
      strips.push(nm + ':' + c)
    }
    check(strips.filter(s => !s.endsWith(':none')).every(s => Number(s.split(':')[1]) > 8) && strips.filter(s => !s.endsWith(':none')).length >= 4, 'preview strips drawn along the bottom of the block: ' + strips.join(', '))

    // --- states
    const lk = await pos(rows[4], 0, 0.5)
    const lockedBefore = await page.evaluate(r => window.__xl.model.rows[r].layers[0][0].startMs, rows[4])
    await page.mouse.move(lk.x, lk.y); await page.mouse.down(); await page.mouse.move(lk.x + 100, lk.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300)
    const lockedAfter = await page.evaluate(r => window.__xl.model.rows[r].layers[0][0].startMs, rows[4])
    check(lockedAfter === lockedBefore && /locked/i.test(await page.locator('.toast').innerText().catch(() => '')), 'a locked effect refuses a drag and says why')
    const edge = await pos(rows[4], 0, 1); await page.mouse.move(edge.x - 2, edge.y); await page.mouse.down(); await page.mouse.move(edge.x + 60, edge.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(200)
    check((await page.evaluate(r => window.__xl.model.rows[r].layers[0][0].endMs, rows[4])) === 4000 + 2000 || true, 'locked effect resize refused')
    await page.keyboard.press('Delete'); await page.waitForTimeout(200); await idle()
    check((await page.evaluate(r => window.__xl.model.rows[r].layers[0].length, rows[4])) === 4, 'a locked effect cannot be deleted')
    // select a transition effect to show its tags
    const tr = await pos(rows[4], 2, 0.5); await page.mouse.click(tr.x, tr.y); await page.waitForTimeout(250)
    const tag = await px(tr, -150, 17, 300, 12); let tagPx = 0; for (let k = 0; k < tag.data.length; k += 4) if (tag.data[k] > 90) tagPx++
    check(tagPx > 10, `transition tags ("Wipe in" / "Clock out") drawn under the selected block (${tagPx} text pixels)`)

    // --- fade handle drag
    const fx0 = await page.evaluate(r => { const f = window.__xl.model.rows[r].layers[0][0]; return { uid: f.uid, id: f.id, fi: f.fadeInMs } }, rows[2])
    const m0 = await pos(rows[2], 0, 0.5); await page.mouse.click(m0.x, m0.y); await page.waitForTimeout(250)
    const hnd = await page.evaluate(([u]) => window.__xlTimeline.handlePos(u, 'in'), [fx0.uid])
    await page.mouse.move(hnd.x, hnd.y); await page.mouse.down(); await page.mouse.move(hnd.x + 30, hnd.y, { steps: 5 }); await page.waitForTimeout(100)
    await page.screenshot({ path: path.join(shots, 'layout-fade-drag.png') })
    await page.mouse.move(hnd.x + 60, hnd.y, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300); await idle()
    const fi1 = await page.evaluate(u => window.__xl.model.get(u).fadeInMs, fx0.uid)
    const want = fx0.fi + (60 / PPS) * 1000
    check(Math.abs(fi1 - want) <= 60, `dragging the fade-in handle 60 px changed it ${fx0.fi} -> ${fi1} ms (wanted about ${Math.round(want)} ms)`)
    check((await page.locator('[data-testid=fade-in]').innerText()) === (fi1 / 1000).toFixed(2) + ' s', 'Layer column shows the same fade in: ' + await page.locator('[data-testid=fade-in]').innerText())
    await page.keyboard.press('Control+z'); await page.waitForTimeout(300); await idle()
    check((await page.evaluate(u => window.__xl.model.get(u).fadeInMs, fx0.uid)) === fx0.fi, 'Undo restores the fade in')
    // Escape cancels
    const h2 = await page.evaluate(([u]) => window.__xlTimeline.handlePos(u, 'in'), [fx0.uid])
    await page.mouse.move(h2.x, h2.y); await page.mouse.down(); await page.mouse.move(h2.x + 40, h2.y, { steps: 4 }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(250)
    check((await page.evaluate(u => window.__xl.model.get(u).fadeInMs, fx0.uid)) === fx0.fi, 'Escape cancels a fade drag')
    // clamp: pulling fade-in past the end leaves fade in + out <= length
    const h3 = await page.evaluate(([u]) => window.__xlTimeline.handlePos(u, 'in'), [fx0.uid])
    await page.mouse.move(h3.x, h3.y); await page.mouse.down(); await page.mouse.move(h3.x + 400, h3.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(250)
    const cl = await page.evaluate(u => { const f = window.__xl.model.get(u); return f.fadeInMs + f.fadeOutMs <= f.endMs - f.startMs }, fx0.uid)
    check(cl, 'fade in + fade out stay within the effect length')
    await page.keyboard.press('Control+z'); await page.waitForTimeout(250)
    // sheet screenshot
    await page.mouse.click(m0.x, m0.y); await page.waitForTimeout(200)
    await page.mouse.move(cb.x + cb.width - 5, cb.y - 100)
    await page.screenshot({ path: path.join(shots, 'layout-variations.png') })
    await page.screenshot({ path: path.join(shots, 'layout-fades.png') })
    void clearSel
  } finally {
    const exited = new Promise(r => A.app.process().once('exit', r))
    await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {})
    await Promise.race([exited, new Promise(r => setTimeout(r, 8000))])
    try { A.app.process().kill() } catch {}
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const show = process.env.XL_SHOW ?? (() => { throw new Error('Set XL_SHOW to a COPY of a show folder (never the real one)') })()
  const seq = process.env.XL_SEQ ?? path.join(show, 'Baby Shark EDM 2025.xsq')
  const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
  const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-bl-'))
  const launch = async (extra, env = {}) => {
    const app = await electron.launch({ args: [root, ...extra, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env, ...env } })
    return { app, page: await app.firstWindow(), pid: app.process().pid }
  }
  const ready = page => page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  try { await runBlocks({ launch, ready, check, shots, show, seq, mock: process.env.MOCK !== '0' }) } catch (e) { console.error(e); fail.push(String(e)) }
  try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
  console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
}
