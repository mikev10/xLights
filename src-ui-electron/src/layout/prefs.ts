// Layout preferences live in the main process (prefs.json); this is a thin wrapper over window.xl.
import type { LayoutPrefs } from '../shared/types'
export type { LayoutPrefs }
export const ICON_PX = { s: 21, m: 28, l: 34 } as const
export const getLayout = (): Promise<LayoutPrefs> => window.xl.getLayout()
export const setLayout = (patch: Parameters<Window['xl']['setLayout']>[0]): Promise<LayoutPrefs> => window.xl.setLayout(patch)
export const onLayoutChanged = (cb: (p: LayoutPrefs) => void) => window.xl.onLayoutChanged(cb)
export const sendPlayhead = (t: number, playing: boolean) => window.xl.sendPlayhead(t, playing)
export const sendPreviewName = (n: string) => window.xl.sendPreviewName(n)
