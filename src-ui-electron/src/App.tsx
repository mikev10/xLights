import { useCallback, useEffect, useRef, useState } from 'react'
import type { LoadedShow, OpenResult, PreviewNodes, RenderState, SequenceFile } from './shared/types'
import { Player, fmtTime } from './playback'
import { Preview } from './Preview'
import { Timeline } from './Timeline'

type Stage = 'welcome' | 'pick' | 'working' | 'ready' | 'error'

function useTime(player: Player | null) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!player) return
    let last = 0
    const un = player.subscribe(() => { const n = performance.now(); if (n - last > 60 || !player.playing) { last = n; setN(x => x + 1) } })
    return un
  }, [player])
  return player ? player.timeMs : 0
}

function Transport({ player }: { player: Player }) {
  const t = useTime(player)
  const dur = player.durationMs
  return (
    <div className="transport">
      <button className="icon" onClick={() => player.seek(0)} title="Rewind">⏮</button>
      <button className="icon primary" onClick={() => player.toggle()} title="Play / pause (Space)">{player.playing ? '⏸' : '▶'}</button>
      <span className="time">{fmtTime(t)}</span>
      <input className="scrub" type="range" min={0} max={dur} step={player.info.frameMs} value={t}
        onChange={e => player.seek(+e.target.value)} />
      <span className="time dim">{fmtTime(dur)}</span>
    </div>
  )
}

export function App() {
  const [stage, setStage] = useState<Stage>('welcome')
  const [show, setShow] = useState<LoadedShow | null>(null)
  const [seq, setSeq] = useState<SequenceFile | null>(null)
  const [status, setStatus] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [player, setPlayer] = useState<Player | null>(null)
  const [nodes, setNodes] = useState<PreviewNodes | null>(null)
  const [previewName, setPreviewName] = useState('')
  const [open, setOpen] = useState<OpenResult | null>(null)
  const [tlH, setTlH] = useState(280)
  const [error, setError] = useState('')
  const playerRef = useRef<Player | null>(null)

  const fail = (e: unknown) => { setError(String((e as Error)?.message ?? e)); setStage('error') }

  const loadShow = useCallback(async (dir: string) => {
    setStage('working'); setStatus('Loading show…'); setProgress(null)
    try { const s = await window.xl.loadShow(dir); setShow(s); setStage('pick'); return s } catch (e) { fail(e) }
  }, [])

  const openSeq = useCallback(async (f: SequenceFile) => {
    setSeq(f); setStage('working'); setProgress(null)
    playerRef.current?.dispose(); playerRef.current = null; setPlayer(null); setNodes(null)
    try {
      setStatus('Opening sequence…')
      const r = await window.xl.openSequence(f.path)
      setOpen(r)
      setStatus('Rendering…')
      if (!(await window.xl.render())) throw new Error('Render failed')
      setStatus('Loading preview…')
      const n = await window.xl.getPreviewNodes(r.preview || undefined)
      if (!n) throw new Error('Preview not found: ' + r.preview)
      setPreviewName(r.preview)
      const p = new Player(r.info, r.hasAudio ? window.xl.audioUrl : null)
      playerRef.current = p
      setStatus('Loading frames…'); setProgress(0)
      await p.loadFrames(window.xl.getFrames, setProgress)
      const eff = (r.elements ?? []).reduce((a, e) => a + e.layers.reduce((b, l) => b + l.length, 0), 0)
      ;(window as any).__xl = { player: p, status: 'ready',
        diag: { caps: r.capabilities, placeholder: n.placeholder, rows: r.elements?.length ?? 0, effects: eff, nodes: n.count, models: n.models.length, previews: r.previews, preview: r.preview },
        frameNonZero: (fr: number) => { const v = p.frameView(fr); if (!v) return -1; let c = 0; for (let i = 0; i < v.length; i++) if (v[i]) c++; return c } }
      setNodes(n); setPlayer(p); setStage('ready')
    } catch (e) { fail(e) }
  }, [])

  // startup: CLI args
  useEffect(() => {
    (async () => {
      const a = await window.xl.startupArgs()
      if (!a.show) return
      const s = await loadShow(a.show)
      if (s && a.sequence) {
        const want = a.sequence.replace(/\\/g, '/').toLowerCase()
        const f = s.sequences.find(x => x.path.replace(/\\/g, '/').toLowerCase() === want || x.name.toLowerCase() === want)
          ?? { name: a.sequence.split(/[\\/]/).pop()!, path: a.sequence }
        openSeq(f)
      }
    })()
  }, [loadShow, openSeq])

  useEffect(() => window.xl.onRenderState((s: RenderState) => { if (s.phase === 'rendering') setStatus(s.message ?? 'Rendering…') }), [])

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.code === 'Space' && playerRef.current && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); playerRef.current.toggle() } }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])

  const changePreview = async (name: string) => {
    const n = await window.xl.getPreviewNodes(name)
    if (!n) return
    setNodes(n); setPreviewName(name); window.xl.setPreviewChoice(name)
  }

  const chooseFolder = async () => { const d = await window.xl.chooseShowFolder(); if (d) loadShow(d) }

  const startSplit = (e: React.PointerEvent) => {
    const y0 = e.clientY, h0 = tlH
    const move = (ev: PointerEvent) => setTlH(Math.max(80, Math.min(window.innerHeight - 200, h0 + (y0 - ev.clientY))))
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">xLights</div>
        <div className="crumbs">
          <span>{show?.name ?? 'No show'}</span>
          {seq && <><span className="sep">/</span><strong>{seq.name.replace(/\.xsq$/i, '')}</strong></>}
        </div>
        <div className="spacer" />
        {player && stage === 'ready' && <Transport player={player} />}
        <div className="spacer" />
        <button onClick={chooseFolder}>Open show folder</button>
        {show && <select value={seq?.path ?? ''} onChange={e => { const f = show.sequences.find(s => s.path === e.target.value); if (f) openSeq(f) }}>
          <option value="" disabled>Sequence…</option>
          {show.sequences.map(s => <option key={s.path} value={s.path}>{s.name}</option>)}
        </select>}
      </header>

      <main className="main" style={{ gridTemplateRows: stage === 'ready' ? `minmax(0,1fr) 6px ${tlH}px` : '1fr' }}>
        {stage === 'ready' && player && nodes ? (
          <>
            <div className="previewWrap">
              <Preview player={player} nodes={nodes} />
              {open?.previews && <select className="previewPick" value={previewName} onChange={e => changePreview(e.target.value)} title="Preview">
                {open.previews.map(p => <option key={p} value={p}>{p}</option>)}</select>}
            </div>
            <div className="splitter" onPointerDown={startSplit} />
            <Timeline player={player} elements={open?.elements ?? null} />
          </>
        ) : (
          <div className="center">
            {stage === 'welcome' && <div className="card"><h1>Open a show</h1><p>Choose your show folder to list its sequences.</p><button className="primary" onClick={chooseFolder}>Open show folder</button></div>}
            {stage === 'pick' && show && (
              <div className="card wide"><h1>{show.name}</h1><p>{show.models.length} models · pick a sequence</p>
                <ul className="seqlist">{show.sequences.length === 0 && <li className="dim">No .xsq files in this folder or its Sequences subfolder.</li>}
                  {show.sequences.map(s => <li key={s.path}><button onClick={() => openSeq(s)}>{s.name}</button></li>)}</ul></div>)}
            {stage === 'working' && <div className="card"><div className="spinner" /><h2>{status}</h2>
              {progress !== null && <div className="bar"><div style={{ width: `${progress * 100}%` }} /></div>}
              <p className="dim">{status.startsWith('Rendering') ? 'Large sequences can take a while; the window may pause.' : ''}</p></div>}
            {stage === 'error' && <div className="card"><h2>Something went wrong</h2><pre>{error}</pre><button onClick={() => setStage(show ? 'pick' : 'welcome')}>Back</button></div>}
          </div>
        )}
      </main>
    </div>
  )
}
