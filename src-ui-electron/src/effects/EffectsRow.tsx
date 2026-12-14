import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { EffectPic, UiIcon } from './icon'
import { HelpButton } from '../HelpButton'
import { useEffectDrag } from './useEffectDrag'
import { balanceRows } from '../layout/balanceRows'
import { ICON_PX, type LayoutPrefs } from '../layout/prefs'
import type { DropBus } from '../Timeline'

const GAP = 4, PAD = 7

export function EffectsRow({ names, editable, selected, onSelect, bus, prefs, query, setQuery, onOverflow }: {
  names: string[]; editable: boolean; selected: string | null; onSelect: (n: string | null) => void; bus: MutableRefObject<DropBus>
  prefs: LayoutPrefs; query: string; setQuery: (q: string) => void; onOverflow: (o: LayoutPrefs['overflow']) => void
}) {
  const pic = ICON_PX[prefs.iconSize], cell = pic + PAD * 2
  const area = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(1000)
  const { bind, overlay } = useEffectDrag({ editable, selected, onSelect, bus })
  const shown = useMemo(() => names.filter(n => n.toLowerCase().includes(query.trim().toLowerCase())), [names, query])

  useLayoutEffect(() => {
    const el = area.current!; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const perRow = Math.max(1, Math.floor((W + GAP) / (cell + GAP)))
  const rows = prefs.overflow === 'wrap' ? balanceRows(shown.length, perRow) : [shown.length]
  const stretch = rows.length > 1 || shown.length >= perRow * 0.7

  const btn = (n: string) => (
    <button key={n} data-effect={n} title={n} aria-label={n} className={'item' + (selected === n ? ' sel' : '') + (editable ? '' : ' off')} style={{ height: cell }} {...bind(n)}>
      <EffectPic name={n} size={pic} />
    </button>
  )
  let idx = 0
  const scroll = prefs.overflow === 'scroll'
  const by = (dx: number) => scroller.current?.scrollBy({ left: dx, behavior: 'smooth' })
  useEffect(() => { if (scroll && scroller.current) scroller.current.scrollLeft = 0 }, [scroll, prefs.iconSize])

  return (
    <div className="effectsrow" data-size={prefs.iconSize}>
      <label className="search"><UiIcon name="Search" size={16} /><input placeholder="Search effects" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search effects" /></label>
      <HelpButton topic="effects" />
      <div className="efficons" ref={area} style={{ minHeight: cell }}>
        {!editable && <div className="note">Editing is not available in this build of the addon.</div>}
        {shown.length === 0 ? <div className="empty" style={{ height: cell }}>No effect matches "{query}"</div>
          : scroll ? (
            <div className="scrollrow">
              <button className="arrow" aria-label="Scroll left" onClick={() => by(-300)}>&#8249;</button>
              <div className="scroller" ref={scroller} style={{ gridAutoColumns: cell }}>{shown.map(btn)}</div>
              <button className="arrow" aria-label="Scroll right" onClick={() => by(300)}>&#8250;</button>
            </div>
          ) : rows.map((n, r) => {
            const items = shown.slice(idx, idx + n); idx += n
            return <div key={r} className="erow" style={{ gridTemplateColumns: stretch ? `repeat(${n}, minmax(0, 1fr))` : `repeat(${n}, ${cell}px)` }}>{items.map(btn)}</div>
          })}
      </div>
      <button className={'fxfold' + (scroll ? '' : ' open')} data-testid="effects-fold" aria-expanded={!scroll} style={{ height: cell }}
        title={scroll ? 'Show all effects (several rows)' : 'Collapse to one row'} aria-label={scroll ? 'Show all effects' : 'Collapse effects to one row'}
        onClick={() => onOverflow(scroll ? 'wrap' : 'scroll')}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {overlay}
    </div>
  )
}
