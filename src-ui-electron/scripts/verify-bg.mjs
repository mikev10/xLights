// Checks the preview background image route: a temp COPY of XL_SHOW gets a Default background png; the app must report an xl-media URL that serves it.
import { _electron as electron } from 'playwright'
import { electronExe } from './electron-exe.mjs'
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'
import { fileURLToPath } from 'node:url'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = process.env.XL_SHOW ?? (() => { throw new Error('Set XL_SHOW to a COPY of a show folder (never the real one)') })()
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-bg-'))
const show = path.join(tmp, 'show'); fs.mkdirSync(show)
for (const f of ['xlights_rgbeffects.xml', 'xlights_networks.xml', 'Baby Shark EDM 2025.xsq']) fs.copyFileSync(path.join(src, f), path.join(show, f))
// 1x1 red png
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')
fs.writeFileSync(path.join(show, 'bg.png'), png)
let x = fs.readFileSync(path.join(show, 'xlights_rgbeffects.xml'), 'utf8')
x = x.replace(/<backgroundImage [^>]*\/>/, '').replace(/<settings>/, `<settings><backgroundImage value="${path.join(show, 'bg.png')}"/>`)
fs.writeFileSync(path.join(show, 'xlights_rgbeffects.xml'), x)
const fail = []; const check = (ok, m) => { console.log(ok ? '  ok  ' : '  FAIL', m); if (!ok) fail.push(m) }
const ud = path.join(tmp, 'ud'); fs.mkdirSync(ud)
fs.writeFileSync(path.join(ud, 'prefs.json'), JSON.stringify({ layout: { preview: 'docked' } }))
const app = await electron.launch({ args: [root, '--show', show, '--sequence', path.join(show, 'Baby Shark EDM 2025.xsq'), '--user-data', ud], cwd: root, executablePath: electronExe() })
const pid = app.process().pid
try {
  const page = await app.firstWindow()
  await page.waitForFunction(() => window.__xl?.status === 'ready', null, { timeout: 180000, polling: 250 })
  const r = await page.evaluate(async () => {
    const n = await window.xl.getPreviewNodes('Default')
    const o = { url: n.backgroundUrl, b: n.backgroundBrightness, a: n.backgroundAlpha, w: n.previewWidth, h: n.previewHeight, leak: 'backgroundImage' in n }
    if (n.backgroundUrl) {
      const res = await fetch(n.backgroundUrl); o.status = res.status; o.type = res.headers.get('content-type'); o.len = (await res.arrayBuffer()).byteLength
      o.img = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(-1); i.src = n.backgroundUrl })
    }
    const other = await window.xl.getPreviewNodes('Christmas (no stars)')
    o.otherUrl = other?.backgroundUrl
    return o
  })
  console.log(JSON.stringify(r))
  check(!!r.url && r.url.startsWith('xl-media://'), 'backgroundUrl is an xl-media URL')
  check(r.status === 200 && r.type === 'image/png' && r.len === png.length, 'route serves the png (200, image/png, same size)')
  check(r.img === 1, 'image decodes in the renderer (CSP allows it)')
  check(!r.leak, 'file path not exposed to the renderer')
  check(r.b >= 0 && r.b <= 100 && r.a >= 0 && r.a <= 100 && r.w > 0 && r.h > 0, 'brightness/alpha/preview size present')
  check(r.otherUrl === '', 'preview without a background gets empty url')
} finally {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.close())).catch(() => {})
  await new Promise(r => setTimeout(r, 3000)); try { process.kill(pid) } catch {}
  fs.rmSync(tmp, { recursive: true, force: true })
}
console.log(fail.length ? 'FAIL' : 'PASS'); process.exit(fail.length ? 1 : 0)
