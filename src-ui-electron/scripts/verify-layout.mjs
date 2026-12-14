// Layout checks: balanced effect rows, search, layout switching and persistence, settings columns.
// Run directly: node scripts/verify-layout.mjs   (needs a build). Exports runLayout() for verify.mjs.
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import { privateShow } from './private-show.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

export async function runLayout({ launch, ready, check, shots, show, seq }) {
  const env = { XL_MOCK_EDIT: '1' }
  let A = await launch(['--show', show, '--sequence', seq], env)
  const out = []
  try {
    let { page, app } = A
    const shot = n => page.screenshot({ path: path.join(shots, n) })
    const size = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const b = BrowserWindow.getAllWindows().find(x => !x.webContents.getURL().includes('preview.html')); b.setSize(w, h); b.center() }, [w, h]).then(() => page.waitForTimeout(500))
    await ready(page)
    const rowsOf = () => page.evaluate(() => [...document.querySelectorAll('.erow')].map(r => r.children.length))
    const total = await page.locator('.item').count()

    // balanced rows at three window widths (default layout: row + wrap + medium)
    for (const [w, h, name] of [[1440, 900, 'row-wide'], [900, 800, 'row-900'], [700, 800, 'row-narrow']]) {
      await size(w, h)
      const r = await rowsOf(), vw = await page.evaluate(() => innerWidth)
      const sum = r.reduce((a, b) => a + b, 0)
      check(r.length >= 1 && sum === total && Math.max(...r) - Math.min(...r) <= 1, `balanced rows at ${vw}px wide: ${JSON.stringify(r)} (${total} effects)`)
      const overflow = await page.evaluate(() => { const a = document.querySelector('.efficons'); return a.scrollWidth - a.clientWidth })
      check(overflow <= 1, `no horizontal overflow of the effect rows at ${vw}px (${overflow})`)
      await shot(`layout-${name}.png`)
    }
    await size(1440, 900)

    // search + empty state
    const h0 = (await page.locator('.effectsrow').boundingBox()).height
    await page.fill('.effectsrow .search input', 'twin')
    const hits = await page.locator('.effectsrow .item').allTextContents(), names = await page.locator('.effectsrow .item').evaluateAll(e => e.map(x => x.dataset.effect))
    check(names.length === 1 && names[0] === 'Twinkle', `search "twin" leaves ${JSON.stringify(names)}`)
    await page.fill('.effectsrow .search input', 'zzzz')
    const empty = await page.locator('.effectsrow .empty').innerText(), h1 = (await page.locator('.effectsrow').boundingBox()).height
    check(/No effect matches/.test(empty) && h1 >= 36 && h1 <= h0, `zero-match state: "${empty}" (row height ${Math.round(h1)} px, was ${Math.round(h0)})`)
    await shot('layout-row-empty.png')
    await page.fill('.effectsrow .search input', '')

    // picture sizes
    for (const [k, px] of [['s', 21], ['m', 28], ['l', 34]]) {
      await page.click('[data-menubar="view"]'); await page.click(`[data-menu="layout-iconSize-${k}"]`); await page.waitForTimeout(250)
      const w = await page.locator('.effectsrow .item img').first().evaluate(i => i.width)
      const r = await rowsOf(); check(w === px && Math.max(...r) - Math.min(...r) <= 1, `picture size ${k}: ${w}px, rows ${JSON.stringify(r)}`)
    }
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-iconSize-m"]'); await page.waitForTimeout(250)

    // layout menu radios
    await page.click('[data-menubar="view"]')
    const radios = await page.locator('.ctxmenu [data-menu^="layout-"]:not([data-menu="layout-housePicture"])').count(), on = await page.locator('.ctxmenu [data-menu^="layout-"]:not([data-menu="layout-housePicture"])[aria-checked=true]').count()
    check(radios === 9 && on === 4, `layout menu: ${radios} options, ${on} active (one per group)`)
    await shot('layout-menu.png'); await page.keyboard.press('Escape')

    // settings columns (row layout): four equal columns, 40px headers
    const cols = await page.evaluate(() => [...document.querySelectorAll('.cols .col')].map(c => ({ w: Math.round(c.getBoundingClientRect().width), h: c.querySelector('.colhead').getBoundingClientRect().height, t: c.querySelector('.colhead span').textContent })))
    check(cols.length === 4 && Math.max(...cols.map(c => c.w)) - Math.min(...cols.map(c => c.w)) <= 2 && cols.every(c => c.h === 40), `four settings columns ${JSON.stringify(cols.map(c => c.t + ':' + c.w))}, headers 40px`)
    // select one effect -> "<Effect> on <Model>", About text
    const cr = await page.evaluate(() => window.__xl.model.rows.findIndex(r => r.name === 'Columns'))
    const mk = (i, n) => page.evaluate(([r, i, n]) => { const m = window.__xl.model; return !!m.add(r, 0, n, 21000 + i * 2000, 22500 + i * 2000) }, [cr, i, n])
    check(await mk(0, 'Twinkle'), 'added an effect for the settings test')
    await page.waitForTimeout(150)
    const head1 = await page.locator('.cols .col').first().locator('.colhead span').first().innerText()
    const about = await page.locator('.cols .col').nth(3).innerText()
    check(head1 === 'Twinkle on Columns' && /Random lights blink/.test(about) && /To add it/.test(about), `selected effect heads column 1: "${head1}"; About column explains it`)
    await shot('layout-settings-one.png')
    // multi-select: one column per effect, then "+N more"
    for (let i = 1; i < 6; i++) await mk(i, ['Strobe', 'Fire', 'Bars', 'Fill', 'Wave'][i - 1])
    await page.evaluate(() => { const m = window.__xl.model; const f = m.rows.flatMap(r => r.layers.flat()).filter(x => x.row === m.rows.findIndex(r => r.name === 'Columns')); m.selected.clear(); f.slice(0, 2).forEach(x => m.selected.add(x.uid)); m.select(f[1].uid, 'toggle'); m.select(f[1].uid, 'toggle') })
    await page.waitForTimeout(150)
    const two = await page.locator('.cols.multi .col').count(); await shot('layout-multi-2.png')
    await page.evaluate(() => { const m = window.__xl.model; const f = m.rows.flatMap(r => r.layers.flat()).filter(x => x.row === m.rows.findIndex(r => r.name === 'Columns')); m.selected.clear(); f.forEach(x => m.selected.add(x.uid)); m.select(f[0].uid, 'toggle'); m.select(f[0].uid, 'toggle') })
    await page.waitForTimeout(150)
    const six = await page.locator('.cols.multi .col:not(.more)').count(), more = await page.locator('.cols.multi .col.more').innerText().catch(() => '')
    check(two === 2 && six === 4 && /\+2 more/.test(more), `multi-select: 2 selected -> ${two} columns; 6 selected -> ${six} columns + "${more}"`)
    await shot('layout-multi-6.png')
    await page.evaluate(() => window.__xl.model.select(null))

    // scroll option: one line, arrows
    await size(700, 800)
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-overflow-scroll"]'); await page.waitForTimeout(250); await page.waitForTimeout(300)
    const sc = await page.evaluate(() => ({ rows: document.querySelectorAll('.erow').length, arrows: document.querySelectorAll('.arrow').length, over: (s => s.scrollWidth > s.clientWidth)(document.querySelector('.scroller')) }))
    check(sc.rows === 0 && sc.arrows === 2 && sc.over, `scroll mode at 700px: ${JSON.stringify(sc)}`)
    const before = await page.locator('.scroller').evaluate(e => e.scrollLeft); await page.click('.arrow[aria-label="Scroll right"]'); await page.waitForTimeout(600)
    check((await page.locator('.scroller').evaluate(e => e.scrollLeft)) > before, 'right arrow scrolls the row')
    await shot('layout-row-scroll.png')
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-overflow-wrap"]'); await page.waitForTimeout(250)
    // the button at the end of the row collapses it to one row and expands it again
    const fh = () => page.evaluate(() => ({ h: document.querySelector('.effectsrow').getBoundingClientRect().height, rows: document.querySelectorAll('.erow').length, one: !!document.querySelector('.scrollrow') }))
    const f0 = await fh(); await page.click('[data-testid=effects-fold]'); await page.waitForTimeout(250); const f1 = await fh()
    await page.click('[data-testid=effects-fold]'); await page.waitForTimeout(250); const f2 = await fh()
    check(f0.rows > 1 && f1.one && f1.h < f0.h - 30 && f2.rows === f0.rows && f2.h === f0.h, `fold button: ${f0.rows} rows ${Math.round(f0.h)}px -> one row ${Math.round(f1.h)}px -> ${f2.rows} rows`)
    await page.click('[data-testid=effects-fold]'); await page.waitForTimeout(250); await page.screenshot({ path: path.join(shots, 'effects-one-row.png') }); await page.click('[data-testid=effects-fold]'); await page.waitForTimeout(250)
    await size(1440, 900)

    // panel layout + persistence across restart
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-preview-docked"]'); await page.waitForTimeout(250); await page.waitForTimeout(300)
    const dh0 = await page.locator('.dockprev .preview canvas').evaluate(c => Math.round(c.getBoundingClientRect().height))
    check(dh0 >= 50, 'docked preview is ' + dh0 + ' px tall at 1440x900 (row + docked)')
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-effects-panel"]'); await page.waitForTimeout(250); await page.waitForTimeout(300)
    const tiles = await page.evaluate(() => { const g = getComputedStyle(document.querySelector('.tiles')).gridTemplateColumns.split(' ').length; const t = document.querySelector('.tile').getBoundingClientRect(); const p = document.querySelector('.effectspanel').getBoundingClientRect(); return { g, th: Math.round(t.height), pw: Math.round(p.width) } })
    check(tiles.g === 4 && tiles.th === 68 && tiles.pw === 320, `effects panel: ${tiles.pw}px wide, ${tiles.g} columns, ${tiles.th}px tiles`)
    check((await page.locator('.dockprev .preview canvas').count()) === 1 && (await page.locator('.stack section').count()) === 4, 'panel + docked preview: preview with transport and one stacked settings panel')
    await size(1440, 900)
    const dh = await page.locator('.dockprev .preview canvas').evaluate(c => Math.round(c.getBoundingClientRect().height))
    check(dh >= 300, 'docked preview is ' + dh + ' px tall at 1440x900 (panel + docked)')
    await shot('layout-panel-docked.png')
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-preview-window"]'); await page.waitForTimeout(250); await page.waitForTimeout(300)
    const three = await page.locator('.cols[data-cols="3"] .col').count()
    check(three === 3, `panel + own-window preview: ${three} settings columns`)
    await shot('layout-panel-preview-window.png')
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="layout-iconSize-l"]'); await page.waitForTimeout(250)
    await page.waitForTimeout(600)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {})
    await new Promise(r => setTimeout(r, 1500))
    A = await launch(['--show', show, '--sequence', seq], env)
    ;({ page, app } = A)
    await ready(page)
    const after = await page.evaluate(async () => ({ panel: !!document.querySelector('.effectspanel'), cols: document.querySelectorAll('.cols[data-cols="3"] .col').length, saved: JSON.stringify(await window.xl.getLayout?.()) }))
    check(after.panel && /"effects":"panel"/.test(after.saved) && /"iconSize":"l"/.test(after.saved), 'layout choices survive a restart: ' + after.saved)
  } finally {
    const exited = new Promise(r => A.app.process().once('exit', r))
    await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {})
    await Promise.race([exited, new Promise(r => setTimeout(r, 8000))])
    try { A.app.process().kill() } catch {}
  }
}

/** Task 8: close / pop out panels. Runs on a fresh launch with the same user data dir as runLayout. */
export async function runPanels({ launch, ready, check, shots, show, seq }) {
  const env = { XL_MOCK_EDIT: '1' }
  let A = await launch(['--show', show, '--sequence', seq], env)
  const PX = ['settings', 'colours', 'layer', 'about']
  const wait = ms => new Promise(r => setTimeout(r, ms))
  try {
    let { page, app } = A
    await ready(page)
    const reset = () => page.evaluate(() => window.xl.setLayout({ effects: 'row', preview: 'docked', panels: { settings: 'docked', colours: 'docked', layer: 'docked', about: 'docked' } }))
    await reset(); localStorageClear(page)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => !x.webContents.getURL().includes('preview.html') && !x.webContents.getURL().includes('panel.html')).setSize(1440, 900))
    await wait(500)
    const fx = await page.evaluate(() => { const o = []; window.__xl.model.rows.forEach(r => r.layers.forEach(l => l.forEach(f => o.push({ uid: f.uid, name: f.name, start: f.startMs })))); return o })
    const distinct = []; for (const f of fx) if (!distinct.some(d => d.name === f.name) && distinct.length < 4) distinct.push(f)
    const sel = uid => page.evaluate(u => { const m = window.__xl.model; m.select(u, 'set') }, uid)
    const toggle = uid => page.evaluate(u => window.__xl.model.select(u, 'toggle'), uid)
    const none = () => page.evaluate(() => window.__xl.model.select(null))
    const cols = () => page.locator('[data-panel-col]').count()
    const widths = () => page.evaluate(() => [...document.querySelectorAll('[data-panel-col]')].map(e => Math.round(e.getBoundingClientRect().width)))
    const menu = async fn => { await page.click('[data-menubar="view"]'); await fn(); if (await page.locator('.ctxmenu').count()) await page.keyboard.press('Escape'); await wait(250) }
    const panelWin = id => app.windows().find(w => w.url().includes('panel.html') && decodeURIComponent(w.url()).includes('id=' + id))
    const waitWin = async id => { for (let i = 0; i < 60 && !panelWin(id); i++) await wait(250); return panelWin(id) }
    const prefs = () => page.evaluate(() => window.xl.getLayout())
    await sel(distinct[0].uid); await wait(600)
    await page.screenshot({ path: path.join(shots, 'layout-default-1440.png') })

    // close and restore every panel; remaining columns share the width
    check((await cols()) === 4, 'four docked panels to start')
    for (const id of PX) {
      await page.click(`[data-panel-col="${id}"] [data-panel-close]`); await wait(300)
      const w = await widths(), total = w.reduce((a, b) => a + b, 0)
      check((await cols()) === 3 && Math.max(...w) - Math.min(...w) <= 2 && total > 900, `close ${id}: 3 columns share the width equally (${w.join('/')})`)
      check((await prefs()).panels[id] === 'closed', `${id} is closed in the saved layout`)
      await page.click('[data-menubar="view"]')
      check((await page.locator(`[data-menu="panel-${id}"]`).getAttribute('aria-checked')) === 'false', `Layout menu: ${id} unticked`)
      await page.click(`[data-menu="panel-${id}"]`); await page.waitForTimeout(250); await wait(300)
      check((await cols()) === 4 && (await prefs()).panels[id] === 'docked', `Layout menu brings ${id} back`)
    }
    // close all four: band collapses, timeline grows
    const tlH0 = await page.locator('.tlpanel').evaluate(e => Math.round(e.getBoundingClientRect().height))
    for (const id of PX) { await page.click(`[data-panel-col="${id}"] [data-panel-close]`); await wait(150) }
    await page.click('.dockprev [data-panel-close]'); await wait(400)
    const tlH1 = await page.locator('.tlpanel').evaluate(e => Math.round(e.getBoundingClientRect().height))
    check((await page.locator('.band').count()) === 0 && tlH1 > tlH0 + 100, `all panels closed: settings band gone, timeline ${tlH0} -> ${tlH1} px tall`)
    await page.screenshot({ path: path.join(shots, 'layout-panels-closed.png') })
    await menu(async () => { await page.click('[data-menu="panel-all"]'); await page.waitForTimeout(250) })
    check((await cols()) === 4 && (await page.locator('.dockprev').count()) === 1, 'Show all panels restores the four panels and the preview')
    // preview panel buttons: close hides, menu brings it back
    await page.click('.dockprev [data-panel-close]'); await wait(300)
    check((await page.locator('.dockprev').count()) === 0, 'House preview X hides the docked preview')
    await page.click('[data-menubar="view"]'); await page.click('[data-menu="panel-preview"]'); await page.waitForTimeout(250); await wait(300)
    check((await page.locator('.dockprev').count()) === 1, 'House preview comes back from the Layout menu')

    await sel(distinct[0].uid); await wait(400)
    await page.click('[data-panel-col="colours"] [data-panel-pop]')
    const cw = await waitWin('colours'); check(!!cw, 'Colours opens in its own window')
    await page.click('[data-panel-col="layer"] [data-panel-pop]')
    const lw = await waitWin('layer')
    await wait(500)
    check((await cols()) === 2 && (await prefs()).panels.colours === 'window', 'docked Colours column disappears while it is in a window')
    await page.click('[data-menubar="view"]')
    check(/in window/.test(await page.locator('[data-menu="panel-colours"]').innerText()), 'Layout menu notes "in window"'); await page.keyboard.press('Escape')
    await wait(300); await sel(distinct[0].uid); await wait(700)
    const startOf = async () => (await lw.locator('.ctl', { hasText: 'Starts' }).innerText()).replace(/\s+/g, ' ')
    const s1 = await startOf()
    await sel(distinct[1].uid); await wait(900)
    const s2 = await startOf()
    check(s1 !== s2, `Layer window follows the selection (${s1} -> ${s2})`)
    await none(); await wait(700)
    check(/No effect selected/.test(await cw.innerText('[data-testid=pw-body]')), 'Colours window follows: nothing selected')
    await sel(distinct[0].uid); await wait(700)
    check(/Brightness/.test(await cw.innerText('[data-testid=pw-body]')), 'Colours window follows: effect selected again')
    await cw.screenshot({ path: path.join(shots, 'layout-panel-window.png') })
    // closing the window with its X docks the panel back
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('panel.html') && decodeURIComponent(w.webContents.getURL()).includes('id=colours')).close())
    await wait(300); await sel(distinct[0].uid); await wait(700)
    check((await prefs()).panels.colours === 'docked' && (await cols()) === 3, 'closing the Colours window docks it back')
    await page.click('[data-panel-col="layer"] [data-panel-pop]').catch(() => {})
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().includes('panel.html') && decodeURIComponent(w.webContents.getURL()).includes('id=layer'))?.close())
    await wait(300); await sel(distinct[0].uid); await wait(700)
    check((await prefs()).panels.layer === 'docked', 'Layer window closed with its X is docked again')

    // pinned per-effect window
    await sel(distinct[0].uid); await toggle(distinct[1].uid); await toggle(distinct[2].uid); await wait(500)
    check((await page.locator('[data-effect-col]').count()) === 3, 'three effects selected: three per-effect columns')
    await page.click(`[data-effect-col="${distinct[0].uid}"] [data-panel-pop]`)
    const ew = await waitWin('effect:' + distinct[0].uid); check(!!ew, 'per-effect column pops out into its own window')
    await wait(600)
    const t1 = await ew.innerText('[data-testid=pw-title]')
    check(/Pinned/.test(await ew.innerText('.panelwin')) && t1.startsWith(distinct[0].name), `pinned window shows "${t1}" with a Pinned tag`)
    await sel(distinct[3].uid); await wait(900)
    const t2 = await ew.innerText('[data-testid=pw-title]')
    check(t2 === t1, 'selecting another effect leaves the pinned window on its effect')
    await ew.screenshot({ path: path.join(shots, 'layout-panel-window-pinned.png') })
    // deleting the effect closes the window
    await sel(distinct[0].uid); await wait(300)
    await page.evaluate(() => window.__xl.model.deleteSelected()); await wait(1200)
    check(!panelWin('effect:' + distinct[0].uid), 'deleting the pinned effect closes its window')

    // arrangement survives a restart
    await sel(distinct[1].uid)
    await page.click('[data-panel-col="colours"] [data-panel-pop]'); await waitWin('colours')
    await page.click('[data-panel-col="about"] [data-panel-close]'); await wait(500)
    await page.evaluate(() => window.xl.setLayout({ effects: 'row' }))
    await wait(300); await sel(distinct[0].uid); await wait(700)
    const gone = new Promise(r => app.process().once('exit', r))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => !/(panel|preview)\.html/.test(x.webContents.getURL())).close())
    await page.click('text=Discard changes', { timeout: 5000 }).catch(() => {})
    await Promise.race([gone, wait(8000)]); await wait(1000)
    A = await launch(['--show', show, '--sequence', seq], env)
    ;({ page, app } = A)
    await ready(page)
    const w2 = await waitWin('colours')
    const pr = await prefs()
    check(pr.panels.colours === 'window' && pr.panels.about === 'closed' && pr.panels.layer === 'docked' && !!w2, `panel arrangement survives a restart (${JSON.stringify(pr.panels)}, Colours window reopened: ${!!w2})`)
    if (w2) { await sel(distinct[1].uid); await wait(900); check(/Brightness/.test(await w2.innerText('[data-testid=pw-body]')), 'reopened Colours window gets its state') }
    check((await cols()) === 2, 'restart: two docked columns (settings, layer)')
    await reset()
  } finally {
    const exited = new Promise(r => A.app.process().once('exit', r))
    await A.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())).catch(() => {})
    await Promise.race([exited, new Promise(r => setTimeout(r, 8000))])
    try { A.app.process().kill() } catch {}
  }
}
const localStorageClear = page => page.evaluate(() => localStorage.setItem('xl.previewHidden', '0'))

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const show = privateShow(process.env.XL_SHOW)
  const seq = process.env.XL_SEQ ?? path.join(show, 'Baby Shark EDM 2025.xsq')
  const shots = path.join(root, 'screenshots'); fs.mkdirSync(shots, { recursive: true })
  const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-lay-'))
  const launch = async (extra, env = {}) => {
    const app = await electron.launch({ args: [root, ...extra, '--user-data', ud], cwd: root, executablePath: electronExe(), env: { ...process.env, ...env } })
    return { app, page: await app.firstWindow(), pid: app.process().pid }
  }
  const ready = page => page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  try { await runLayout({ launch, ready, check, shots, show, seq }); await runPanels({ launch, ready, check, shots, show, seq }) } catch (e) { console.error(e); fail.push(String(e)) }
  try { fs.rmSync(ud, { recursive: true, force: true }) } catch {}
  console.log(fail.length ? 'FAIL ' + fail.length : 'PASS'); process.exit(fail.length ? 1 : 0)
}
