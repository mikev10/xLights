import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { EffectPic } from './icon'
import { helpFor } from '../help'
import type { DropBus } from '../Timeline'

/** Shared behaviour for effect buttons (row and panel): click selects the draw type, press-and-drag drops on the timeline,
 *  hover shows the help card. Drag is pointer-based so it never lags like HTML5 drag-and-drop. */
export function useEffectDrag({ editable, selected, onSelect, bus }: {
  editable: boolean; selected: string | null; onSelect: (n: string | null) => void; bus: MutableRefObject<DropBus>
}) {
  const [tip, setTip] = useState<{ name: string; x: number; y: number } | null>(null)
  const [dragName, setDragName] = useState<string | null>(null)
  const chip = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const bind = (name: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      setTip(null); clearTimeout(timer.current)
      if (!editable) return
      const x0 = e.clientX, y0 = e.clientY; let dragging = false
      const move = (ev: PointerEvent) => {
        if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) { dragging = true; setDragName(name); document.body.classList.add('dragging') }
        if (!dragging) return
        if (chip.current) chip.current.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`
        bus.current.over?.(ev.clientX, ev.clientY, ev.altKey, name)
      }
      const end = (ev: PointerEvent | null) => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('keydown', key)
        document.body.classList.remove('dragging'); setDragName(null)
        if (dragging && ev) bus.current.drop?.(ev.clientX, ev.clientY, ev.altKey, name)
        else if (!dragging) onSelect(selected === name ? null : name)
        bus.current.leave?.()
      }
      const up = (ev: PointerEvent) => end(ev)
      const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { dragging = false; end(null) } }
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('keydown', key)
    },
    onPointerEnter: (e: React.PointerEvent) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
      clearTimeout(timer.current); timer.current = setTimeout(() => setTip({ name, x: r.left, y: r.bottom + 8 }), 350)
    },
    onPointerLeave: () => { clearTimeout(timer.current); setTip(null) },
  })

  const h = tip ? helpFor(tip.name) : null
  const overlay = (
    <>
      {tip && h && <div className="effectcard" style={{ left: Math.max(8, Math.min(tip.x, window.innerWidth - 300)), top: Math.min(tip.y, window.innerHeight - 200) }}>
        <div className="ttl"><EffectPic name={tip.name} size={22} /><strong>{tip.name}</strong></div>
        <p>{h.what}</p><p><em>When to use it:</em> {h.when}</p><p><em>Tip:</em> {h.tip}</p>
      </div>}
      {dragName && <div className="dragchip" ref={chip}><EffectPic name={dragName} size={20} />{dragName}</div>}
    </>
  )
  return { bind, overlay }
}
