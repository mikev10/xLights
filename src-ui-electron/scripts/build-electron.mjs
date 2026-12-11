import { build, context } from 'esbuild'
const watch = process.argv.includes('--watch')
const opts = {
  entryPoints: { main: 'electron/main.ts', preload: 'electron/preload.ts' },
  outdir: 'dist-electron', outExtension: { '.js': '.cjs' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node22',
  external: ['electron'], sourcemap: true, logLevel: 'info',
}
if (watch) { const c = await context(opts); await c.watch() } else await build(opts)
