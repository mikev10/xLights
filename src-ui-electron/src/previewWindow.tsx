// Entry point of the separate House Preview window. Shows the same preview as the docked one, driven by
// the playhead the main window sends (window.xl.sendPlayhead). Frames come from the main process.
import './theme.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { Player } from './playback'
import { Preview } from './Preview'
import type { PreviewNodes } from './shared/types'

declare global { interface Window { __xlPreviewWin?: Record<string, unknown> } }

function PreviewWindow() {
  const [state, setState] = useState<{ player: Player; nodes: PreviewNodes } | null>(null)
  const [msg, setMsg] = useState('Waiting for a sequence...')
  const playhead = useRef({ timeMs: 0, playing: false })
  const nameRef = useRef('')
  const gen = useRef(0)
  const playerRef = useRef<Player | null>(null)

  useEffect(() => {
    const status: Record<string, unknown> = { status: 'waiting', name: '', nodes: 0, loadedFrames: 0, timeMs: 0, playheadMsgs: 0 }
    window.__xlPreviewWin = status
    const load = async () => {
      const my = ++gen.current; status.status = 'loading'
      try {
        const { info, name } = await window.xl.getPreviewInfo()
        if (!info) { setMsg('Waiting for a sequence...'); return }
        if (name) nameRef.current = name
        const nodes = await window.xl.getPreviewNodes(nameRef.current || undefined)
        if (!nodes || my !== gen.current) return
        const p = new Player(info, null)
        p.seek(playhead.current.timeMs)
        await p.loadFrames((s, c) => window.xl.getFrames(s, c), pr => { status.loadedFrames = Math.round(pr * info.frames) })
        if (my !== gen.current) { p.dispose(); return }
        playerRef.current?.dispose(); playerRef.current = p
        status.status = 'ready'; status.name = nameRef.current; status.nodes = nodes.count
        status.getFrame = () => p.frame; status.nonZero = () => { const f = p.frameView(p.frame); let n = 0; if (f) for (const v of f) if (v) n++; return n }
        setState({ player: p, nodes })
      } catch (e) { setMsg('Preview unavailable: ' + String(e)); status.status = 'error' }
    }
    load()
    const offName = window.xl.onPreviewName(n => { nameRef.current = n; load() })
    const offRender = window.xl.onRenderState(s => { if (s.phase === 'done') load() })
    const offHead = window.xl.onPlayhead(m => {
      playhead.current = m; status.playheadMsgs = (status.playheadMsgs as number) + 1; status.timeMs = m.timeMs
      playerRef.current?.seek(m.timeMs)
    })
    return () => { offName(); offRender(); offHead(); playerRef.current?.dispose() }
  }, [])

  if (!state) return <div className="pv-msg">{msg}</div>
  return <Preview player={state.player} nodes={state.nodes} />
}

createRoot(document.getElementById('root')!).render(<PreviewWindow />)
