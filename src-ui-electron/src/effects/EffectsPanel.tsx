import { useMemo, type MutableRefObject } from 'react'
import { EffectPic, UiIcon } from './icon'
import { useEffectDrag } from './useEffectDrag'
import { HelpButton } from '../HelpButton'
import type { DropBus } from '../Timeline'

export function EffectsPanel({ names, editable, selected, onSelect, bus, query, setQuery }: {
  names: string[]; editable: boolean; selected: string | null; onSelect: (n: string | null) => void; bus: MutableRefObject<DropBus>
  query: string; setQuery: (q: string) => void
}) {
  const { bind, overlay } = useEffectDrag({ editable, selected, onSelect, bus })
  const shown = useMemo(() => names.filter(n => n.toLowerCase().includes(query.trim().toLowerCase())), [names, query])
  return (
    <aside className="effectspanel">
      <div className="panelhead"><span>Effects</span><span className="count">{shown.length}</span><span className="grow" /><HelpButton topic="effects" /></div>
      <label className="search"><UiIcon name="Search" size={16} /><input placeholder="Search effects" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search effects" /></label>
      {!editable && <div className="note">Editing is not available in this build of the addon.</div>}
      <div className="tiles">
        {shown.map(n => (
          <button key={n} data-effect={n} title={n} className={'item tile' + (selected === n ? ' sel' : '') + (editable ? '' : ' off')} {...bind(n)}>
            <EffectPic name={n} size={34} /><span>{n}</span>
          </button>
        ))}
        {shown.length === 0 && <div className="empty">No effect matches "{query}"</div>}
      </div>
      {overlay}
    </aside>
  )
}
