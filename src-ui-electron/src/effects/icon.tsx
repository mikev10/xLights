import { effectIcon, uiIcon, type UiIconName } from '../icons'

/** Effect names from the addon can differ slightly from the icon set's keys ("Single Strand", "Music"). */
export function iconUrl(name: string): string {
  for (const c of [name, name.replace(/\s+/g, ''), name + ' Effect', name.replace(/\s+/g, '') + 'Effect']) {
    const u = effectIcon(c)
    if (!u.endsWith('_fallback.svg') && !/_fallback/.test(u)) return u
  }
  return effectIcon(name)
}
export function EffectPic({ name, size }: { name: string; size: number }) {
  return <img src={iconUrl(name)} width={size} height={size} alt="" draggable={false} />
}
export function UiIcon({ name, size = 18, className }: { name: UiIconName; size?: number; className?: string }) {
  return <img className={className} src={uiIcon(name)} width={size} height={size} alt="" draggable={false} />
}
