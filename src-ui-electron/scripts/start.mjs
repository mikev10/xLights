import { spawn } from 'node:child_process'
import { electronExe } from './electron-exe.mjs'
const p = spawn(electronExe(), ['.', ...process.argv.slice(2)], { stdio: 'inherit' })
p.on('exit', c => process.exit(c ?? 0))
