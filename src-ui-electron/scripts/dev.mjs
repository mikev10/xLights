import { spawn } from 'node:child_process'
import { createServer } from 'vite'
const server = await createServer(); await server.listen()
const url = server.resolvedUrls.local[0]
spawn('node', ['scripts/build-electron.mjs', '--watch'], { stdio: 'inherit', shell: true })
await new Promise(r => setTimeout(r, 1500))
const { electronExe } = await import('./electron-exe.mjs'); const electron = electronExe()
const p = spawn(electron, ['.', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, VITE_DEV_SERVER_URL: url } })
p.on('exit', () => process.exit(0))
