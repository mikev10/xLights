import { useEffect, useRef, useState } from 'react'
import { ContextMenu, type MenuItem } from './ContextMenu'

export interface BarMenu { id: string; label: string; /** letter for Alt+letter */ key: string; items: MenuItem[] }

/** File / Edit / View ... along the top. Click or Alt+letter opens a menu; while one is open, hovering or Left/Right moves to its neighbour. */
export function MenuBar({ menus }: { menus: BarMenu[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const btns = useRef<Record<string, HTMLButtonElement | null>>({})
  const skip = useRef(false) // the press that closes an open menu must not reopen it on click
  const ref = useRef({ open, menus }); ref.current = { open, menus }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const { open, menus } = ref.current
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.length === 1) {
        const m = menus.find(x => x.key === e.key.toLowerCase()); if (m) { e.preventDefault(); setOpen(m.id) }
      } else if (open && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault(); e.stopPropagation()
        const i = menus.findIndex(x => x.id === open); setOpen(menus[(i + (e.key === 'ArrowRight' ? 1 : menus.length - 1)) % menus.length].id)
      }
    }
    window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true)
  }, [])
  const cur = menus.find(m => m.id === open), r = cur && btns.current[cur.id]?.getBoundingClientRect()
  return (
    <nav className="menubar" aria-label="Main menu">
      {menus.map(m => (
        <button key={m.id} ref={el => { btns.current[m.id] = el }} className={'mbtn' + (open === m.id ? ' on' : '')} data-menubar={m.id} aria-haspopup="menu" aria-expanded={open === m.id}
          onPointerEnter={() => { if (ref.current.open && ref.current.open !== m.id) setOpen(m.id) }}
          onPointerDown={() => { skip.current = ref.current.open === m.id }}
          onClick={() => { if (skip.current) { skip.current = false; return } setOpen(m.id) }}>
          {m.label}
        </button>))}
      {cur && r && <ContextMenu key={cur.id} x={r.left} y={r.bottom + 2} items={cur.items} label={cur.label + ' menu'}
        onClose={() => setOpen(o => (o === cur.id ? null : o))} />}
    </nav>
  )
}
