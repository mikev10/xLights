// Editing checks. Drives the real canvas with real mouse/keyboard events.
import path from 'node:path'

export async function runEdit({ launch, ready, check, shots, show, seq, mode }) {
  const env = mode === 'mock' ? { XL_MOCK_EDIT: '1' } : {}
  const A = await launch(['--show', show, '--sequence', seq], env)
  const { page, app } = A
  const shot = n => page.screenshot({ path: path.join(shots, n) })
  await ready(page)
  const caps = await page.evaluate(() => window.__xl.diag.caps)
  check(caps.edit === mode, `edit capability is "${caps.edit}" (expected ${mode})`)
  const E = (fn, arg) => page.evaluate(fn, arg)
  // helpers running in the page
  const rowIdx = name => E(n => window.__xl.model.rows.findIndex(r => r.name === n), name)
  const fxOf = row => E(r => window.__xl.model.rows[r].layers.flat().map(f => ({ uid: f.uid, name: f.name, s: f.startMs, e: f.endMs, row: f.row, layer: f.layer })), row)
  const pos = (row, layer, ms) => E(a => window.__xlTimeline.pos(a.row, a.layer, a.ms), { row, layer, ms })
  const idle = () => E(() => window.__xl.model.idle())
  const consistent = () => E(async () => { // addon-side state must equal the optimistic UI state
    await window.__xl.model.idle()
    const srv = await window.xl.getElements(); const m = window.__xl.model; let bad = 0
    m.rows.forEach((r, i) => {
      const a = r.layers.map((l, li) => l.map(f => `${li}:${f.name}:${f.startMs}:${f.endMs}`)).flat().sort().join('|')
      const b = srv[i].layers.map((l, li) => l.map(f => `${li}:${f.name}:${f.startMs}:${f.endMs}`)).flat().sort().join('|')
      if (a !== b) bad++
    })
    return bad
  })
  const near = (a, b, tol) => Math.abs(a - b) <= tol

  const colsRow = await rowIdx('Columns'), propsRow = await rowIdx('House Props'), windowsRow = await rowIdx('Windows')
  check(colsRow > 0 && propsRow > 0 && windowsRow > 0, `rows found: Columns=${colsRow} House Props=${propsRow} Windows=${windowsRow}`)
  check((await fxOf(colsRow)).length === 0 && (await fxOf(propsRow)).length === 0, 'test rows start empty')

  // ---- palette: search, icons, help card
  const total = await page.locator('.item').count()
  await page.fill('.search input', 'twin')
  const filtered = await page.locator('.item').count()
  await shot('edit-palette-search.png')
  check(filtered === 1 && total > 40, `palette search: ${total} effects, "twin" -> ${filtered}`)
  await page.fill('.search input', 'zzzz'); check((await page.locator('.item').count()) === 0, 'palette search: no match -> empty state')
  await page.fill('.search input', '')
  const icons = await page.locator('.item img').count()
  check(icons === total, `every palette item has an icon (${icons}/${total})`)
  await page.hover('.item[data-effect="Fire"]'); await page.waitForSelector('.effectcard', { timeout: 3000 })
  const card = await page.locator('.effectcard').innerText()
  check(/flame/i.test(card) && /When to use it/.test(card) && /Tip/.test(card), 'effect help card shows plain-English text (' + card.length + ' chars)')
  await shot('edit-help-effect.png'); await page.mouse.move(700, 300)
  await page.click('[data-help="timeline"]'); await page.waitForSelector('.helpcard')
  const ph = await page.locator('.helpcard').innerText()
  check(/playhead/i.test(ph), 'panel "?" opens a help card'); await shot('edit-help-panel.png'); await page.keyboard.press('Escape')
  check((await page.locator('.helpcard').count()) === 0, 'help card closes on Escape')
  for (const t of ['effects', 'preview']) { await page.click(`[data-help="${t}"]`); check((await page.locator('.helpcard').count()) === 1, `"?" on ${t} panel works`); await page.keyboard.press('Escape') }

  // ---- precise drop
  await E(() => { window.__xl.player.seek(80000) })
  await E(() => { window.__xlTimeline.setZoom(100, 20000); window.__xlTimeline.ensureVisible(6) })
  const tp = await E(() => window.__xl.model.timingPts)
  let k = tp.findIndex((p, i) => p > 23000 && tp[i + 1] - p >= 300 && tp[i + 1] < 27000)
  check(k >= 0, `found a timing gap to drop into: ${tp[k]}..${tp[k + 1]}`)
  const t0 = tp[k], t1 = tp[k + 1], mid = (t0 + t1) / 2
  await page.locator('.item[data-effect="Twinkle"]').scrollIntoViewIfNeeded()
  const item = await page.locator('.item[data-effect="Twinkle"]').boundingBox()
  await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2); await page.mouse.down()
  let p = await pos(colsRow, 0, mid)
  await page.mouse.move(p.x - 200, p.y + 30, { steps: 8 }); await page.mouse.move(p.x, p.y, { steps: 8 })
  let g = await E(() => window.__xlTimeline.ghost())
  check(g && g.valid && near(g.s, t0, 1) && near(g.e, t1, 1) && g.row === colsRow, `ghost snaps to timing marks: ${g && g.s}-${g && g.e} (expected ${t0}-${t1}), label "${g && g.label}"`)
  await shot('edit-drop-ghost.png')
  await page.keyboard.down('Alt'); await page.mouse.move(p.x + 1, p.y, { steps: 2 })
  const ga = await E(() => window.__xlTimeline.ghost())
  check(ga && ga.valid && !near(ga.s, t0, 1) && Math.abs(ga.s - mid) < 40, `Alt disables snap: ghost starts at ${ga && Math.round(ga.s)} (cursor ~${Math.round(mid)})`)
  await page.keyboard.up('Alt')
  // occupied spot is red
  const winFx = (await fxOf(windowsRow))[0]
  await E(a => window.__xlTimeline.setZoom(100, a), winFx.s - 1000); const po2 = await pos(windowsRow, 0, (winFx.s + winFx.e) / 2)

  await page.mouse.move(Math.min(po2.x, 1380), po2.y, { steps: 6 })
  const gr = await E(() => window.__xlTimeline.ghost())
  check(gr && gr.row === windowsRow && gr.valid === false, 'ghost is red over an occupied spot')
  await shot('edit-drop-red.png')
  await E(() => window.__xlTimeline.setZoom(100, 20000)); await page.mouse.move(p.x, p.y, { steps: 4 })
  await page.mouse.up()
  let fx = await fxOf(colsRow)
  check(fx.length === 1 && fx[0].name === 'Twinkle' && near(fx[0].s, t0, 1) && near(fx[0].e, t1, 1), `drop landed at snapped time: ${JSON.stringify(fx[0])}`)
  check(await E(() => !!document.querySelector('.dirtydot')), 'unsaved-changes dot shown after edit')

  // ---- move (time, then row)
  const E1 = fx[0]; const c = (E1.s + E1.e) / 2
  await page.waitForTimeout(400) // the settings band resizes on selection; let the timeline measure itself
  let a = await pos(colsRow, 0, c), b = await pos(colsRow, 0, c + 2000)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 20 }); await page.mouse.up()
  fx = await fxOf(colsRow)
  check(fx.length === 1 && near(fx[0].s - E1.s, 2000, 160) && near(fx[0].e - fx[0].s, E1.e - E1.s, 1), `move in time: +${Math.round(fx[0].s - E1.s)} ms, length kept ${Math.round(fx[0].e - fx[0].s)}`)
  const E2 = fx[0]; a = await pos(colsRow, 0, (E2.s + E2.e) / 2); b = await pos(propsRow, 0, (E2.s + E2.e) / 2)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 20 }); await page.mouse.up()
  check((await fxOf(colsRow)).length === 0 && (await fxOf(propsRow)).length === 1, 'move to another row')
  await shot('edit-moved-selected.png')

  // ---- resize
  const E3 = (await fxOf(propsRow))[0]
  a = await pos(propsRow, 0, E3.e); b = await pos(propsRow, 0, E3.e + 600)
  await page.mouse.move(a.x - 2, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up()
  const E4 = (await fxOf(propsRow))[0]
  check(near(E4.s, E3.s, 1) && near(E4.e - E3.e, 600, 160), `resize right edge: +${Math.round(E4.e - E3.e)} ms, start unchanged`)
  a = await pos(propsRow, 0, E4.s); b = await pos(propsRow, 0, E4.s - 300)
  await page.mouse.move(a.x + 2, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up()
  const E5 = (await fxOf(propsRow))[0]
  check(near(E4.s - E5.s, 300, 160) && near(E5.e, E4.e, 1), `resize left edge: start moved -${Math.round(E4.s - E5.s)} ms`)

  // ---- draw on empty space with a selected palette type
  await page.click('.item[data-effect="Strobe"]')
  a = await pos(colsRow, 0, 21000); b = await pos(colsRow, 0, 22500)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 })
  await shot('edit-draw.png'); await page.mouse.up()
  const drawn = (await fxOf(colsRow))[0]
  check(drawn && drawn.name === 'Strobe' && near(drawn.e - drawn.s, 1500, 250), `drag-to-draw created ${drawn && drawn.name} ${drawn && Math.round(drawn.e - drawn.s)} ms`)
  await page.keyboard.press('Escape')

  // ---- multi-select, delete, undo / redo
  const pf = (await fxOf(propsRow))[0], cf = (await fxOf(colsRow))[0]
  a = await pos(propsRow, 0, (pf.s + pf.e) / 2); await page.mouse.click(a.x, a.y)
  await page.waitForTimeout(150); b = await pos(colsRow, 0, (cf.s + cf.e) / 2); await page.waitForTimeout(150); b = await pos(colsRow, 0, (cf.s + cf.e) / 2)
  await page.keyboard.down('Shift'); await page.mouse.click(b.x, b.y); await page.keyboard.up('Shift')
  check((await E(() => window.__xl.model.selected.size)) === 2, 'shift-click multi-selects 2 effects')
  await shot('edit-multiselect.png')
  const snap = async () => JSON.stringify([await fxOf(propsRow), await fxOf(colsRow)].map(l => l.map(f => [f.name, f.s, f.e])))
  const before = await snap()
  await page.keyboard.press('Delete')
  check((await fxOf(propsRow)).length + (await fxOf(colsRow)).length === 0, 'Delete removes selection')
  await page.keyboard.press('Control+z'); check((await snap()) === before, 'Ctrl+Z restores both effects')
  await page.keyboard.press('Control+y'); check((await fxOf(propsRow)).length + (await fxOf(colsRow)).length === 0, 'Ctrl+Y re-deletes')
  await page.keyboard.press('Control+z'); check((await snap()) === before, 'Ctrl+Z again restores')
  // undo a move and redo it
  await page.waitForTimeout(400); const mv = (await fxOf(propsRow))[0]
  a = await pos(propsRow, 0, (mv.s + mv.e) / 2); b = await pos(propsRow, 0, (mv.s + mv.e) / 2 + 1500)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 10 }); await page.mouse.up()
  const moved = (await fxOf(propsRow))[0]; await page.keyboard.press('Control+z')
  const undone = (await fxOf(propsRow))[0]
  check(moved.s !== mv.s && undone.s === mv.s && undone.e === mv.e, 'undo reverts a move')
  await page.keyboard.press('Control+Shift+z'); check((await fxOf(propsRow))[0].s === moved.s, 'Ctrl+Shift+Z redoes it')
  check((await consistent()) === 0, 'addon-side state matches UI after all edits (optimistic updates acknowledged)')

  // ---- debounced background re-render + responsiveness
  const r0 = await E(() => window.__xl.renders)
  await E(() => { window.__tm = { max: 0, last: performance.now() }; setInterval(() => { const n = performance.now(); window.__tm.max = Math.max(window.__tm.max, n - window.__tm.last); window.__tm.last = n }, 50) })
  await page.mouse.move(a.x, a.y); a = await pos(propsRow, 0, (moved.s + moved.e) / 2)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 40, a.y, { steps: 5 }); await page.mouse.up()
  await page.waitForSelector('[data-testid=rendering]', { state: 'attached', timeout: 20000 })
  check(true, '"Rendering..." indicator appeared after the edit settled')
  await page.waitForFunction(n => window.__xl.renders > n, r0, { timeout: 90000, polling: 250 })
  const tm = await E(() => window.__tm.max)
  check(tm < 1000, `UI stayed responsive during background re-render (max timer gap ${Math.round(tm)} ms)`)
  await page.waitForFunction(() => !document.querySelector('[data-testid=rendering]'), null, { timeout: 90000 }).catch(() => {})
  check((await page.locator('[data-testid=rendering]').count()) === 0, 'indicator cleared when the re-render finished')
  const rn = await E(() => window.__xl.renders)

  // ---- drag performance: 60-step drag, rAF frame gaps
  const pf2 = (await fxOf(propsRow))[0]
  a = await pos(propsRow, 0, (pf2.s + pf2.e) / 2); b = { x: a.x + 300, y: a.y }
  await E(() => { window.__gaps = []; window.__stop = false; let last = performance.now(); const f = t => { window.__gaps.push(t - last); last = t; if (!window.__stop) requestAnimationFrame(f) }; requestAnimationFrame(f) })
  await page.mouse.move(a.x, a.y); await page.mouse.down()
  const t0m = Date.now(); await page.mouse.move(b.x, b.y, { steps: 60 }); const dragMs = Date.now() - t0m
  await page.mouse.up(); await page.waitForTimeout(150)
  const gaps = await E(() => { window.__stop = true; return window.__gaps })
  const sorted = [...gaps].sort((x, y) => x - y), max = sorted.at(-1), p95 = sorted[Math.floor(sorted.length * 0.95)]
  check(max < 120 && p95 < 40, `60-step drag: ${gaps.length} frames in ${dragMs} ms, p95 gap ${p95.toFixed(1)} ms, max ${max.toFixed(1)} ms`)

  // ---- save
  const dirtyBefore = await E(() => window.xl.isDirty())
  await page.bringToFront(); await page.keyboard.press('Control+s')
  await page.waitForFunction(() => !window.__xl.model.dirty, null, { timeout: 120000 }).catch(async err => { // dump the state so a stuck save is diagnosable
    const st = await E(async () => { const m = window.__xl.model; return { dirty: m.dirty, saving: m.saving, busy: m.busy, lastError: m.lastError, hasSavePromise: !!m.savePromise, addonDirty: await window.xl.isDirty(), saveErr: await window.xl.lastSaveError(), rendering: !!document.querySelector('[data-testid=rendering]'), focus: document.hasFocus(), vis: document.visibilityState } }).catch(e => ({ evalFailed: String(e) }))
    console.log('  STUCK SAVE', JSON.stringify(st)); throw err
  })
  await page.waitForFunction(() => !document.querySelector('.dirtydot') && !document.title.startsWith('\u25CF'), null, { timeout: 5000 }).catch(() => {})
  check(dirtyBefore && !(await E(() => window.xl.isDirty())) && (await page.locator('.dirtydot').count()) === 0, 'Ctrl+S saves: dirty flag and title-bar dot cleared')
  check(!(await page.title()).startsWith('\u25CF'), 'window title has no dirty marker after save: ' + (await page.title()))

  // ---- close confirm modal (in-app, not a native dialog)
  const q = (await fxOf(propsRow))[0]; await E(a => window.__xlTimeline.setZoom(100, a), q.s - 3000); a = await pos(propsRow, 0, (q.s + q.e) / 2); b = await pos(propsRow, 0, (q.s + q.e) / 2 - 500)
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up()
  await page.waitForFunction(() => document.title.startsWith('\u25CF'), null, { timeout: 5000 }).catch(() => {})
  check((await page.title()).startsWith('\u25CF'), 'window title shows the unsaved marker: ' + (await page.title()))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await page.waitForSelector('.modal', { timeout: 5000 }); await shot('edit-close-modal.png')
  check(true, 'closing with unsaved edits shows the in-app confirm modal')
  await page.click('.modal button:has-text("Keep editing")'); check((await page.locator('.modal').count()) === 0, '"Keep editing" dismisses it and the window stays open')
  const exited = new Promise(r => app.process().once('exit', r))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
  await page.waitForSelector('.modal'); await page.click('.modal button:has-text("Discard changes")').catch(() => {})
  const ok = await Promise.race([exited.then(() => true), new Promise(r => setTimeout(() => r(false), 15000))])
  check(ok, 'Discard changes closes the app cleanly')
  if (!ok) { try { process.kill(A.pid) } catch {} }
  console.log(`  info  re-renders completed: ${rn}`)
}
