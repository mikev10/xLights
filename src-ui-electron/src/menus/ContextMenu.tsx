import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { UiIconName } from '../icons'
import { UiIcon } from '../effects/icon'

export type MenuItem =
  | { sep: true }
  | { id: string; label: string; icon?: UiIconName; shortcut?: string; check?: boolean; disabled?: boolean; later?: boolean; onSelect?: () => void }

/** In-app context menu: fixed position clamped to the window, arrow-key navigation, Escape / click-away to close. */
export function ContextMenu({ x, y, items, onClose, label }: { x: number; y: number; items: MenuItem[]; onClose: () => void; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  const live = items.map((it, i) => ({ it, i })).filter(({ it }) => !('sep' in it) && !it.disabled && !it.later)
  const [focus, setFocus] = useState(live[0]?.i ?? -1)

  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect()
    setPos({ x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) })
  }, [x, y, items.length])
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      const k = live.findIndex(l => l.i === focus)
      if (e.key === 'ArrowDown') { e.preventDefault(); setFocus(live[(k + 1) % live.length].i) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setFocus(live[(k - 1 + live.length) % live.length].i) }
      else if (e.key === 'Home') { e.preventDefault(); setFocus(live[0].i) }
      else if (e.key === 'End') { e.preventDefault(); setFocus(live[live.length - 1].i) }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const it = items[focus]; if (it && !('sep' in it)) run(it) }
    }
    window.addEventListener('pointerdown', down, true); window.addEventListener('keydown', key, true); window.addEventListener('blur', onClose)
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); window.removeEventListener('blur', onClose) }
  })
  const run = (it: Exclude<MenuItem, { sep: true }>) => { if (it.disabled || it.later) return; onClose(); it.onSelect?.() }

  return (
    <div className="ctxmenu" role="menu" aria-label={label} ref={box} style={{ left: pos.x, top: pos.y }} onContextMenu={e => e.preventDefault()}>
      {items.map((it, i) => 'sep' in it ? <div key={i} className="msep" role="separator" /> : (
        <button key={it.id} role={it.check !== undefined ? 'menuitemcheckbox' : 'menuitem'} aria-checked={it.check} data-menu={it.id}
          className={'citem' + (focus === i ? ' focus' : '') + (it.later ? ' later' : '')} disabled={it.disabled || it.later}
          onPointerEnter={() => !it.later && !it.disabled && setFocus(i)} onClick={() => run(it)}>
          {it.check !== undefined ? <span className={'cbox' + (it.check ? ' on' : '')} aria-hidden>{it.check ? '✓' : ''}</span>
            : <span className="cico">{it.icon && <UiIcon name={it.icon} size={16} />}</span>}
          <span className="clabel">{it.label}</span>
          {it.later ? <span className="ltag">Later</span> : it.shortcut && <kbd>{it.shortcut}</kbd>}
        </button>))}
    </div>
  )
}
