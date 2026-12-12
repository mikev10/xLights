import { useEffect, useRef, useState } from 'react'
import { UiIcon } from './effects/icon'
import { PANEL_HELP, type PanelTopic } from './help'

export function HelpButton({ topic }: { topic: PanelTopic }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const h = PANEL_HELP[topic]
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', down); window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key) }
  }, [open])
  return (
    <span className="helpwrap" ref={box}>
      <button className="iconbtn" data-help={topic} title={`Help: ${h.title}`} onClick={() => setOpen(o => !o)}><UiIcon name="Help" size={16} /></button>
      {open && <div className="helpcard" role="dialog" aria-label={h.title}>
        <strong>{h.title}</strong>{h.body.map((p, i) => <p key={i}>{p}</p>)}
      </div>}
    </span>
  )
}
