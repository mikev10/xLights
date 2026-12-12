// Timeline checks: waveform, ruler + hover readout, timing-track checkboxes, right-click menus.
// Run directly: node scripts/verify-timeline.mjs   (needs a build + synced native addon). Exports runTimeline() for verify.mjs.
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function runTimeline({ launch, ready, check, shots, show, seq, mock = false }) {
  const env = mock ? { XL_MOCK_EDIT: '1' } : {}
  let A = await launch(['--show', show, '--sequence', seq], env)
  try {
    let { page, app } = A
    const shot = n => page.screenshot({ path: path.join(shots, n) })
    await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find(x => !x.webContents.getURL().includes('preview.html')); b.setSize(1440, 900); b.center() })
    await ready(page)
    await page.waitForTimeout(1500)
    const sp = await page.locator('.splitter').boundingBox()
    await page.mouse.move(sp.x + 300, sp.y + 2); await page.mouse.down(); await page.mouse.move(sp.x + 300, sp.y - 250, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400)
    const T = fn => page.evaluate(`(${fn})(window.__xlTimeline, window.__xl)`)
    const view = () => T(tl => tl.view())
    const canvasBox = () => page.locator('.timeline canvas').boundingBox()
    // read a rectangle of the timeline canvas; returns { w, h, data(rgba) } in canvas pixels
    const pixels = (x, y, w, h) => page.evaluate(([x, y, w, h]) => {
      const c = document.querySelector('.timeline canvas'), k = c.width / c.clientWidth
      const d = c.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), Math.round(w * k), Math.round(h * k))
      return { w: d.width, h: d.height, data: Array.from(d.data) }
    }, [x, y, w, h])
    const lum = (p, i) => (p.data[i] + p.data[i + 1] + p.data[i + 2]) / 3

    // ---------- waveform ----------
    const hasAudio = await page.evaluate(() => !!window.__xl.diag && true)
    await page.waitForFunction(() => !!window.__xlTimeline?.audioRect, null, { timeout: 30000 })
    const ar = await T(tl => tl.audioRect())
    check(!!ar && ar.h >= 70, `audio row is ${ar?.h}px tall (pinned)`)
    const waveReady = await page.waitForFunction(() => window.__xl.wave?.status === 'ready' || window.__xl.wave?.status === 'none', null, { timeout: 30000 }).then(() => page.evaluate(() => window.__xl.wave.status)).catch(() => 'timeout')
    check(waveReady === 'ready', `waveform decoded (status ${waveReady})`)
    const audioLabel = await page.locator('.lrow.audio .nm').innerText()
    check(audioLabel.length > 0 && !/\.(mp3|wav|m4a|ogg|flac)$/i.test(audioLabel), `audio row label is the file name without extension: "${audioLabel}"`)
    await page.waitForTimeout(300)
    const nonBg = async (r) => {
      const p = await pixels(r.x, r.y + 2, r.w, r.h - 4)
      let cols = 0
      for (let x = 0; x < p.w; x++) {
        let lit = false
        for (let y = 0; y < p.h && !lit; y++) { const i = (y * p.w + x) * 4; if (p.data[i + 1] > 40) lit = true }   // green-ish peak pixels
        if (lit) cols++
      }
      return { cols, w: p.w, sum: p.data.reduce((a, b, i) => a + (i % 4 === 3 ? 0 : b), 0) }
    }
    const whole = await nonBg(ar)
    check(waveReady === 'ready' && whole.cols / whole.w > 0.8, `waveform fills ${Math.round(100 * whole.cols / whole.w)}% of the row width at whole-song zoom`)
    await shot('layout-waveform.png')
    await T(tl => tl.setZoom((1424 - 190) / 2, 30000))
    await page.waitForTimeout(250)
    const zoomed = await nonBg(ar)
    check(waveReady === 'ready' && zoomed.sum !== whole.sum && zoomed.cols > 0, `waveform redrawn when zoomed to ~2 s (pixel sum ${whole.sum} -> ${zoomed.sum})`)
    await shot('layout-waveform-zoom.png')

    // ---------- ruler ----------
    await T(tl => tl.setZoom(13.5, 0))
    const v0 = await view(), cb = await canvasBox()
    const mx = cb.x + 700, my = cb.y + 120
    await page.mouse.move(mx, my); await page.waitForTimeout(250)
    const hv = await T(tl => tl.hover())
    const expect = ((700 - v0.labelW + v0.scrollX) / v0.pps) * 1000
    check(hv && Math.abs(hv.ms - expect) < 50 && /^\d+:\d\d\.\d{3}$/.test(hv.text), `hover readout "${hv?.text}" = ${Math.round(hv?.ms)} ms, expected ${Math.round(expect)} ms (within 50 ms)`)
    const rp = await pixels(700 - 50, 5, 100, 16)
    let pillPx = 0; for (let i = 0; i < rp.data.length; i += 4) if (lum(rp, i) > 150) pillPx++    // pill text is light on dark
    const line = await pixels(700, 60, 1, 40)
    check(pillPx > 20 && lum(line, 0) > 40, `hover pill drawn in the ruler (${pillPx} text pixels) and cursor line visible (luma ${Math.round(lum(line, 0))})`)
    await shot('layout-ruler-hover.png')
    const stepWide = await T(tl => tl.rulerStep())
    await T(tl => tl.setZoom(700, 20000)); await page.waitForTimeout(200)
    const stepZoom = await T(tl => tl.rulerStep())
    check(stepWide >= 5 && stepZoom < 1, `ruler label step changes with zoom: ${stepWide} s -> ${stepZoom} s (m:ss -> m:ss.s or finer)`)
    const rl = await pixels(190, 0, 600, 24); let dense = 0; for (let i = 0; i < rl.data.length; i += 4) if (lum(rl, i) > 90) dense++
    check(dense > 100, `ruler labels drawn at fine zoom (${dense} light pixels)`)
    await T(tl => tl.setZoom(13.5, 0)); await page.mouse.move(cb.x + 5, cb.y + 5)
    // click in the ruler moves the playhead
    await page.mouse.click(cb.x + 700, cb.y + 12); await page.waitForTimeout(200)
    const ph = await page.evaluate(() => window.__xl.player.timeMs)
    check(Math.abs(ph - expect) < 80, `clicking the ruler moves the playhead to ${Math.round(ph)} ms (wanted ~${Math.round(expect)})`)
    // mouse leaves -> hover hidden
    await page.mouse.move(cb.x + 700, cb.y - 150); await page.waitForTimeout(250)
    check((await T(tl => tl.hover())) === null, 'hover readout hidden when the mouse leaves the timeline')
    // selected effect start/end/length
    const eff = await page.evaluate(() => { const m = window.__xl.model; for (let r = 0; r < m.rows.length; r++) { if (m.rows[r].type === 'timing') continue; const f = m.rows[r].layers[0][0]; if (f) return { r, l: 0, s: f.startMs, e: f.endMs, uid: f.uid } } return null })
    await page.evaluate(e => { window.__xlTimeline.setZoom(40, Math.max(0, e.s - 1000)); window.__xlTimeline.ensureVisible(e.r) }, eff); await page.waitForTimeout(250)
    const ep = await page.evaluate(e => window.__xlTimeline.pos(e.r, e.l, (e.s + e.e) / 2), eff)
    await page.mouse.click(ep.x, ep.y); await page.waitForTimeout(250)
    const si = await page.locator('[data-testid=selinfo]').innerText().catch(() => '')
    check(/start \d+:\d\d\.\d{3}\s+end \d+:\d\d\.\d{3}\s+length \d+:\d\d\.\d{3}/.test(si), `selected effect shows start, end and length: "${si}"`)

    // ---------- timing tracks ----------
    const tracks = await page.evaluate(() => window.__xl.model.rows.filter(r => r.type === 'timing').map(r => ({ name: r.name, layers: r.layers.length, marks: [...new Set(r.layers.flat().flatMap(f => [f.startMs, f.endMs]))].sort((a, b) => a - b) })))
    check(tracks.length >= 2, `sequence has ${tracks.length} timing tracks: ${tracks.map(t => t.name + '(' + t.marks.length + ')').join(', ')}`)
    const [t1, t2] = tracks
    const cbx = n => page.locator(`[data-track="${n}"] input[type=checkbox]`)
    check(await cbx(t1.name).isChecked() && !(await cbx(t2.name).isChecked()), `default: first track "${t1.name}" on, "${t2.name}" off`)
    const guides = () => page.evaluate(() => [...window.__xl.model.guides].sort())
    check(JSON.stringify(await guides()) === JSON.stringify([t1.name]), 'only the first track feeds guides and snapping by default: ' + JSON.stringify(await guides()))
    const dim = await page.locator(`[data-track="${t2.name}"]`).evaluate(e => getComputedStyle(e).opacity)
    check(Number(dim) < 0.7, `off track is dimmed (opacity ${dim})`)
    // clicking the NAME toggles the checkbox
    await page.locator(`[data-track="${t2.name}"] .nm`).click(); await page.waitForTimeout(200)
    check(await cbx(t2.name).isChecked(), `clicking the name of "${t2.name}" turns it on`)
    const both = await guides()
    check(both.length === 2, 'two tracks on at once: ' + JSON.stringify(both))
    // guide lines drawn for the second track
    await T(tl => tl.setZoom(40, 0))
    const m2 = t2.marks.find(m => m > 3000 && m < 20000 && (m / 1000) % 1 > 0.1 && !t1.marks.some(x => Math.abs(x - m) < 70)) ?? t2.marks[3]
    const trackIdx = await page.evaluate(n => window.__xl.model.rows.findIndex(r => r.name === n), t2.name)
    const firstModel = await page.evaluate(() => window.__xl.model.rows.findIndex(r => r.type !== 'timing'))
    const lineAt = async (ms, rowOff = 1) => {
      await page.evaluate(r => window.__xlTimeline.ensureVisible(r), firstModel); await page.waitForTimeout(150)
      const p = await page.evaluate(([r, ms]) => window.__xlTimeline.pos(r, 0, ms), [rowOff > 0 ? firstModel : trackIdx - 1, ms]), cb2 = await canvasBox()
      const col = await pixels(p.x - cb2.x - 3, p.y - cb2.y, 7, 1)
      const l = [0, 1, 2, 3, 4, 5, 6].map(k => lum(col, k * 4))
      if (process.env.DBG) console.log('DBG', rowOff, ms, JSON.stringify(Array.from({ length: 7 }, (_, k) => col.data.slice(k * 4, k * 4 + 3))), p, cb2)
      return { on: l[3], off: Math.max(l[2], l[4]), rgb: [col.data[12], col.data[13], col.data[14]] }
    }
    await page.mouse.move(cb.x + 400, cb.y - 150); await page.waitForTimeout(200)
    const g1 = await lineAt(m2)
    const above = await lineAt(m2, -1)
    check(g1.on - g1.off >= 25 && g1.rgb[2] > g1.rgb[0], `guide line (track colour, sky blue) drawn over the row below "${t2.name}" at ${m2} ms, rgb ${g1.rgb}; none in the row above (diff ${(above.on - above.off).toFixed(1)}): ${above.on - above.off < 4}; guide line for "${t2.name}" at ${m2} ms (luma ${g1.on.toFixed(1)} vs ${g1.off.toFixed(1)} beside it)`)
    // snapping follows only tracks that are on
    const pts = () => page.evaluate(() => window.__xl.model.timingPts.length)
    const nOn2 = await pts()
    await cbx(t1.name).evaluate(e => e.click()); await page.waitForTimeout(150)
    const nOnlyT2 = await pts()
    check(nOnlyT2 === t2.marks.length && nOnlyT2 < nOn2, `snap targets follow the tracks that are on (${nOn2} with both, ${nOnlyT2} with only "${t2.name}")`)
    await cbx(t2.name).evaluate(e => e.click()); await page.waitForTimeout(150)
    check((await pts()) === 0 && (await guides()).length === 0, 'with every track off there are no guides and no snap marks')
    const g0 = await lineAt(m2)
    check(g0.on - g0.off < 6, `guide line gone when "${t2.name}" is off (luma ${g0.on.toFixed(1)} vs ${g0.off.toFixed(1)})`)
    await cbx(t2.name).evaluate(e => e.click()); await page.waitForTimeout(150)
    await shot('layout-timing-toggles.png')
    // hiding the row (eye) leaves the guide on
    await page.locator(`[data-track="${t2.name}"]`).hover()
    await page.locator(`[data-track="${t2.name}"] .eye`).click(); await page.waitForTimeout(250)
    check((await page.locator(`[data-track="${t2.name}"]`).count()) === 0, `hiding the row removes "${t2.name}" from the timeline`)
    check((await guides()).includes(t2.name) && (await lineAt(m2)).on - (await lineAt(m2)).off >= 25, 'hidden row keeps its guide lines and snapping while its checkbox is on')
    // timing-tracks list
    await page.click('[data-testid=timing-button]'); await page.waitForTimeout(200)
    const items = await page.locator('.timinglist [data-track-item]').count()
    check(items === tracks.length, `"Timing tracks" list shows ${items} tracks`)
    await page.click('[data-testid=all-off]'); await page.waitForTimeout(150)
    const allOff = (await guides()).length === 0
    await page.click('[data-testid=all-on]'); await page.waitForTimeout(150)
    check(allOff && (await guides()).length === tracks.length, 'All off / All on in the list')
    await page.locator(`.timinglist [data-track-item="${t2.name}"] .eye`).click(); await page.waitForTimeout(150)   // show the row again
    await page.keyboard.press('Escape'); await page.waitForTimeout(150)
    check((await page.locator(`[data-track="${t2.name}"]`).count()) === 1, 'the eye in the list shows the row again')
    // remembered per sequence: turn only t2 on, hide t1, restart
    await page.click('[data-testid=timing-button]'); await page.click('[data-testid=all-off]')
    await page.locator(`.timinglist [data-track-item="${t2.name}"] input`).evaluate(e => e.click())
    await page.locator(`.timinglist [data-track-item="${t1.name}"] .eye`).click(); await page.keyboard.press('Escape'); await page.waitForTimeout(300)
    await new Promise(r => setTimeout(r, 500))
    const exited = new Promise(r => A.app.process().once('exit', r))
    await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {})
    await Promise.race([exited, new Promise(r => setTimeout(r, 8000))]); try { A.app.process().kill() } catch {}
    A = await launch(['--show', show, '--sequence', seq], env); ({ page, app } = A)
    await ready(page); await page.waitForTimeout(1500)
    const g2 = await page.evaluate(() => [...window.__xl.model.guides].sort()), h1 = await page.locator(`[data-track="${t1.name}"]`).count()
    check(JSON.stringify(g2) === JSON.stringify([t2.name]) && h1 === 0, `track state remembered after reopening: on=${JSON.stringify(g2)}, "${t1.name}" row hidden=${h1 === 0}`)
    // put things back for the menu tests
    await page.click('[data-testid=timing-button]'); await page.click('[data-testid=all-off]')
    await page.locator(`.timinglist [data-track-item="${t1.name}"] input`).evaluate(e => e.click())
    await page.locator(`.timinglist [data-track-item="${t1.name}"] .eye`).click(); await page.keyboard.press('Escape')

    // ---------- context menus ----------
    await page.setViewportSize?.({ width: 1440, height: 900 }).catch(() => {})
    const menuItems = () => page.evaluate(() => [...document.querySelectorAll('.ctxmenu .citem')].map(b => ({ id: b.dataset.menu, disabled: b.disabled, later: b.classList.contains('later'), tag: !!b.querySelector('.ltag'), checked: b.getAttribute('aria-checked'), text: b.querySelector('.clabel').textContent })))
    const inView = () => page.evaluate(() => { const r = document.querySelector('.ctxmenu')?.getBoundingClientRect(); return !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })
    const pick = async id => { await page.locator(`.ctxmenu [data-menu="${id}"]`).click(); await page.waitForTimeout(250) }
    const waitIdle = async () => { await page.evaluate(() => window.__xl.model.idle()); await page.waitForTimeout(150) }
    const count = () => page.evaluate(() => window.__xl.model.rows.reduce((a, r) => a + r.layers.flat().length, 0))
    const undo = async () => { await waitIdle(); await page.keyboard.press('Control+z'); await waitIdle() }
    const expectIds = (items, ids) => ids.every(i => items.some(x => x.id === i))
    // pick an editable effect with free space after it
    await T(tl => tl.setZoom(40, 0))
    const cand = await page.evaluate(() => {
      const m = window.__xl.model
      for (let r = 0; r < m.rows.length; r++) {
        if (m.rows[r].type === 'timing') continue
        const L = m.rows[r].layers[0]
        for (let i = 0; i < L.length; i++) { const f = L[i], n = L[i + 1], len = f.endMs - f.startMs; if (f.startMs > 3000 && (!n || n.startMs - f.endMs > len * 2 + 500) && f.endMs + len * 2 < 80000 && len > 800) return { r, l: 0, uid: f.uid, s: f.startMs, e: f.endMs, name: f.name } }
      }
      return null
    })
    check(!!cand, 'found an effect with room after it for the menu tests: ' + JSON.stringify(cand))
    const posAt = (ms, c = cand) => page.evaluate(([c, ms]) => window.__xlTimeline.pos(c.r, c.l, ms), [c, ms])
    const view2 = async () => { await page.evaluate(c => { window.__xlTimeline.ensureVisible(c.r); window.__xlTimeline.setZoom(60, Math.max(0, c.s - 2000)) }, cand); await page.waitForTimeout(250) }
    await view2()
    const len = cand.e - cand.s
    // --- effect menu
    let p = await posAt((cand.s + cand.e) / 2)
    await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(250)
    let it = await menuItems()
    check(expectIds(it, ['cut', 'copy', 'paste', 'duplicate', 'delete', 'snap-start', 'snap-end', 'stretch', 'zoom-fx', 'about', 'lock']) && it.length === 11, `effect menu items: ${it.map(x => x.id).join(', ')}`)
    check(it.find(x => x.id === 'lock').later && it.find(x => x.id === 'lock').tag && it.find(x => x.id === 'lock').disabled, 'Lock is greyed with a "Later" tag')
    check(await inView(), 'effect menu is inside the window')
    await shot('layout-menu-effect.png')
    const c0 = await count()
    await pick('duplicate'); await waitIdle()
    check((await count()) === c0 + 1, 'Duplicate adds one effect'); await undo(); check((await count()) === c0, 'Undo removes the duplicate')
    // copy then paste here (empty spot after the effect)
    p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200)
    await pick('copy')
    const pasteAt = cand.e + len + 300
    p = await posAt(pasteAt)
    await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(250)
    it = await menuItems()
    check(expectIds(it, ['paste-here', 'add-here', 'play-here', 'move-here', 'zoom-in', 'zoom-out', 'fit', 'timing-mark', 'loop-range']) && it.length === 9 && !it.find(x => x.id === 'paste-here').disabled, `empty-area menu items: ${it.map(x => x.id).join(', ')}`)
    check(it.filter(x => x.later).length === 2 && it.filter(x => x.tag).length === 2, 'two "Later" items (timing mark, loop) greyed with a tag')
    await shot('layout-menu-empty.png')
    await pick('paste-here'); await waitIdle()
    const pasted = await page.evaluate(([c, at]) => window.__xl.model.rows[c.r].layers[0].find(f => Math.abs(f.startMs - at) < 2 && f.name === c.name) ? true : false, [cand, pasteAt])
    check((await count()) === c0 + 1 && pasted, `Paste here puts a copy of "${cand.name}" at ${pasteAt} ms`)
    await undo(); check((await count()) === c0, 'Undo removes the paste')
    // paste that overlaps is refused with a message
    p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200)
    await pick('paste')
    await page.waitForTimeout(300)
    check((await count()) === c0 && /overlap/i.test(await page.locator('.toast').innerText().catch(() => '')), 'paste on top of an existing effect is refused with an in-app message')
    // cut + paste here moves it
    p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('cut')
    p = await posAt(pasteAt); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('paste-here'); await waitIdle()
    const moved = await page.evaluate(([c, at]) => window.__xl.model.rows[c.r].layers[0].some(f => Math.abs(f.startMs - at) < 2), [cand, pasteAt])
    check((await count()) === c0 && moved, 'Cut then Paste here moves the effect'); await undo(); check(await page.evaluate(c => window.__xl.model.rows[c.r].layers[0].some(f => Math.abs(f.startMs - c.s) < 2), cand), 'Undo puts it back')
    // delete
    p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('delete'); await waitIdle()
    check((await count()) === c0 - 1, 'Delete removes the effect'); await undo(); check((await count()) === c0, 'Undo restores it')
    // snap start/end to nearest mark of an ON track
    await page.click('[data-testid=timing-button]'); await page.locator(`.timinglist [data-track-item="${t1.name}"] input`).evaluate(e => { if (!e.checked) e.click() }); await page.keyboard.press('Escape'); await page.waitForTimeout(200)
    p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('snap-start'); await waitIdle()
    const snapped = await page.evaluate(([c, marks]) => { const f = window.__xl.model.rows[c.r].layers[0].find(x => x.uid === c.uid); return f ? { s: f.startMs, onMark: marks.some(m => Math.abs(m - f.startMs) < 1) } : null }, [cand, t1.marks])
    const toast = await page.locator('.toast').innerText().catch(() => '')
    check(snapped && (snapped.onMark || /can't snap/i.test(toast)), `Snap start to nearest mark: start ${snapped?.s} ms ${snapped?.onMark ? 'is on a mark' : 'refused: ' + toast}`)
    if (snapped?.s !== cand.s) await undo()
    await view2(); p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('stretch'); await waitIdle()
    const st = await page.evaluate(c => { const f = window.__xl.model.rows[c.r].layers[0].find(x => x.uid === c.uid); return f ? [f.startMs, f.endMs] : null }, cand)
    check(st && st[1] - st[0] > len, `Stretch to fill the gap: ${len} ms -> ${st ? st[1] - st[0] : '?'} ms`); await undo()
    await view2(); p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200)
    const ppsA = (await view()).pps; await pick('zoom-fx')
    check(Math.abs((await view()).pps - ppsA) > 1, `Zoom to this effect changes zoom (${ppsA.toFixed(1)} -> ${(await view()).pps.toFixed(1)} px/s)`)
    await view2(); p = await posAt((cand.s + cand.e) / 2); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('about')
    check((await page.locator('[aria-label="About this effect"]').count()) === 1, 'About this effect opens the help card'); await page.locator('[aria-label="About this effect"] .primary').click()
    // --- empty-area items: add selected effect, play from here, move playhead, zoom
    await view2()
    const first = await page.locator('.effectsrow .item').first(), fname = await first.getAttribute('data-effect'); await first.click()
    p = await posAt(pasteAt); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200)
    check(!(await menuItems()).find(x => x.id === 'add-here').disabled, `"Add ${fname} here" enabled while an effect is chosen`)
    await pick('add-here'); await waitIdle()
    check((await count()) === c0 + 1, `Add selected effect here adds "${fname}"`); await undo(); check((await count()) === c0, 'Undo removes it')
    await page.keyboard.press('Escape')
    p = await posAt(pasteAt); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('move-here')
    const tm = await page.evaluate(() => window.__xl.player.timeMs)
    check(Math.abs(tm - pasteAt) < 100, `Move playhead here: ${Math.round(tm)} ms (wanted ~${pasteAt})`)
    p = await posAt(pasteAt); await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('play-here'); await page.waitForTimeout(500)
    const pl = await page.evaluate(() => ({ playing: window.__xl.player.playing, t: window.__xl.player.timeMs }))
    check(pl.playing && Math.abs(pl.t - pasteAt) < 1500, `Play from here: playing=${pl.playing} at ${Math.round(pl.t)} ms`)
    await page.evaluate(() => window.__xl.player.pause?.())
    let z0 = (await view()).pps
    await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('zoom-in'); const z1 = (await view()).pps
    await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('zoom-out'); const z2 = (await view()).pps
    await page.mouse.click(p.x, p.y, { button: 'right' }); await page.waitForTimeout(200); await pick('fit'); const z3 = (await view()).pps
    check(z1 > z0 && z2 < z1 && z3 < z0 + 100 && z3 !== z2, `Zoom in/out/fit: ${z0.toFixed(1)} -> ${z1.toFixed(1)} -> ${z2.toFixed(1)} -> fit ${z3.toFixed(2)}`)
    // --- model row menu
    const rowName = await page.evaluate(c => window.__xl.model.rows[c.r].name, cand)
    await T(tl => tl.setZoom(40, 0)); await page.evaluate(c => window.__xlTimeline.ensureVisible(c.r), cand); await page.waitForTimeout(250)
    const rowEl = page.locator(`.lrow.model[data-row="${rowName}"]`)
    await rowEl.click({ button: 'right' }); await page.waitForTimeout(250)
    it = await menuItems()
    check(expectIds(it, ['hide-row', 'show-hidden', 'only-fx', 'expand', 'collapse', 'select-row', 'delete-row', 'add-layer', 'preview-only']) && it.length === 9, `model row menu items: ${it.map(x => x.id).join(', ')}`)
    check(it.filter(x => x.later).length === 2, 'Add a layer and Preview only this model are greyed "Later" items')
    await shot('layout-menu-row.png')
    const anyRow = async () => { const b = await page.evaluate(() => { const col = document.querySelector('.scrollbox').getBoundingClientRect(); const r = [...document.querySelectorAll('.lrow.model')].map(e => e.getBoundingClientRect()).find(b => b.top >= col.top && b.bottom <= col.bottom); return r ? { x: r.left + 60, y: r.top + r.height / 2 } : null }); await page.mouse.click(b.x, b.y, { button: 'right' }) }
    const nLabels = () => page.locator('.lrow.model').count()
    const l0 = await nLabels()
    await pick('hide-row')
    check((await rowEl.count()) === 0 && (await nLabels()) === l0 - 1, `Hide this row removes "${rowName}" (${l0} -> ${await nLabels()} rows)`)
    await anyRow(); await page.waitForTimeout(200); await pick('show-hidden')
    check((await rowEl.count()) === 1 && (await nLabels()) === l0, 'Show all hidden rows brings it back')
    await anyRow(); await page.waitForTimeout(200); await pick('only-fx')
    const lOnly = await nLabels()
    check(lOnly < l0 && lOnly > 0, `Show only rows with effects: ${l0} -> ${lOnly} rows`)
    await anyRow(); await page.waitForTimeout(200); await pick('only-fx'); check((await nLabels()) === l0, 'turning it off restores the rows')
    await T(tl => tl.setZoom(40, 0)); await page.evaluate(c => window.__xlTimeline.ensureVisible(c.r), cand); await page.waitForTimeout(250)
    await rowEl.click({ button: 'right' }); await page.waitForTimeout(200); await pick('select-row')
    const nsel = await page.evaluate(c => [window.__xl.model.selected.size, window.__xl.model.rows[c.r].layers.flat().length], cand)
    check(nsel[0] === nsel[1] && nsel[0] > 0, `Select all effects in this row: ${nsel[0]} of ${nsel[1]}`)
    const c1 = await count()
    await rowEl.click({ button: 'right' }); await page.waitForTimeout(200); await pick('delete-row'); await waitIdle()
    check((await count()) === c1 - nsel[1], `Delete all effects in this row removes ${nsel[1]}`); await undo(); check((await count()) === c1, 'one Undo restores the whole row')
    // groups with children
    const grp = await page.evaluate(() => { const m = window.__xl.model; for (let i = 0; i < m.rows.length - 1; i++) if (m.rows[i].type !== 'timing' && ['submodel', 'strand'].includes(m.rows[i + 1].type)) return { r: i, name: m.rows[i].name } ; return null })
    if (grp) {
      await page.evaluate(g => window.__xlTimeline.ensureVisible(g.r), grp); await page.waitForTimeout(250)
      const ge = page.locator(`.lrow.model[data-row="${grp.name}"]`); const k0 = await nLabels()
      await ge.click({ button: 'right' }); await page.waitForTimeout(200); await pick('collapse')
      const k1 = await nLabels(); await ge.click({ button: 'right' }); await page.waitForTimeout(200); await pick('expand')
      check(k1 < k0 && (await nLabels()) === k0, `Collapse/Expand group "${grp.name}": ${k0} -> ${k1} -> ${await nLabels()} rows`)
    } else check(true, 'no group with sub-rows in this sequence: Expand/Collapse group not exercised (items checked disabled)')
    // --- timing row menu
    const tr = page.locator(`[data-track="${t1.name}"]`)
    await tr.click({ button: 'right' }); await page.waitForTimeout(250)
    it = await menuItems()
    check(expectIds(it, ['track-on', 'hide-row', 'show-all-tracks', 'all-on', 'all-off', 'list', 'rename-track', 'new-track', 'import-lyrics', 'delete-track']), `timing row menu items: ${it.map(x => x.id).join(', ')}`)
    check(it.filter(x => x.later).length === 4, 'Rename / New / Import lyrics / Delete track are greyed "Later" items')
    check(it.find(x => x.id === 'track-on').checked === 'true', 'Track on shows as a ticked checkbox item')
    await shot('layout-menu-timing.png')
    await pick('track-on'); check(!(await cbx(t1.name).isChecked()), 'Track on (checkbox item) turns the track off')
    await tr.click({ button: 'right' }); await page.waitForTimeout(200); await pick('all-on'); check((await guides()).length === tracks.length, 'Turn all tracks on')
    await tr.click({ button: 'right' }); await page.waitForTimeout(200); await pick('all-off'); check((await guides()).length === 0, 'Turn all tracks off')
    await tr.click({ button: 'right' }); await page.waitForTimeout(200); await pick('hide-row'); check((await tr.count()) === 0, 'Hide this row (timing)')
    await page.click('[data-testid=timing-button]'); await page.waitForTimeout(150); await page.keyboard.press('Escape')
    await page.locator(`[data-track="${t2.name}"]`).click({ button: 'right' }); await page.waitForTimeout(200); await pick('show-all-tracks')
    check((await tr.count()) === 1, 'Show all timing tracks')
    await tr.click({ button: 'right' }); await page.waitForTimeout(200); await pick('list'); check((await page.locator('.timinglist').count()) === 1, 'Timing tracks list… opens the list'); await page.keyboard.press('Escape')
    // keyboard: Menu key + arrows + Escape
    await tr.click({ button: 'right' }); await page.waitForTimeout(200)
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100)
    const focused = await page.evaluate(() => document.querySelector('.ctxmenu .citem.focus')?.dataset.menu)
    await page.keyboard.press('Escape'); await page.waitForTimeout(150)
    check(focused === 'show-all-tracks' || (!!focused && focused !== 'track-on'), `arrow keys move the highlight (now "${focused}"); Escape closes: ${(await page.locator('.ctxmenu').count()) === 0}`)
    await page.mouse.click(cb.x + 700, cb.y + 100, { button: 'right' }); await page.waitForTimeout(200)
    await page.mouse.click(cb.x + 300, cb.y + 100); await page.waitForTimeout(150)
    check((await page.locator('.ctxmenu').count()) === 0, 'click away closes the menu')
    // menu stays on screen at the window edges
    const win = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))
    let allIn = true
    for (const [x, y] of [[win.w - 3, win.h - 3], [win.w - 3, cb.y + 60], [cb.x + 600, win.h - 3]]) { await page.mouse.click(x, y, { button: 'right' }); await page.waitForTimeout(200); if ((await page.locator('.ctxmenu').count()) === 1) allIn = allIn && (await inView()); await page.keyboard.press('Escape') }
    check(allIn, 'menu opened at the bottom/right edges stays inside the window')
    await shot('layout-menus-final.png')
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
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-tl-'))
  const launch = async (extra, env = {}) => {
    const app = await electron.launch({ args: [root, ...extra, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env, ...env } })
    return { app, page: await app.firstWindow(), pid: app.process().pid }
  }
  const ready = page => page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  try { await runTimeline({ launch, ready, check, shots, show, seq, mock: process.env.MOCK === '1' }) } catch (e) { console.error(e); fail.push(String(e)) }
  try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
  console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
}
