// Snapshot the native addon + DLLs from ../bin into ./native (never load from bin directly).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const src = path.resolve(here, '../../bin'), dst = path.resolve(here, '../native')
fs.mkdirSync(dst, { recursive: true })
let n = 0
for (const f of fs.readdirSync(src)) {
  if (!/\.(dll|node)$/i.test(f)) continue
  try { fs.copyFileSync(path.join(src, f), path.join(dst, f)); n++ }
  catch (e) { console.error('skip', f, e.code) }
}
console.log(`synced ${n} files to ${dst}`)
