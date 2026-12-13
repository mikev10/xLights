// Every verify script that edits or saves works on its own temp copy of XL_SHOW, so a failed run can never leave the shared scratch show changed.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
export function privateShow(src) {
  if (!src) throw new Error('Set XL_SHOW to a COPY of a show folder (never the real one)')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-show-'))
  for (const f of fs.readdirSync(src)) { const p = path.join(src, f); if (fs.statSync(p).isFile() && !/\.modernui\.bak$/.test(f)) fs.copyFileSync(p, path.join(dir, f)) }
  process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* still open elsewhere */ } })
  return dir
}
