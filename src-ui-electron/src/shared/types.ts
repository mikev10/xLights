export interface SequenceInfo { durationMs: number; frameMs: number; frames: number; channels: number; mediaFile: string }
export interface PreviewNodes {
  count: number
  positions: Float32Array            // x,y per node, y up
  channels: Uint32Array              // 0-based first channel per node
  channelsPerNode: Uint8Array
  rgbOffsets?: Uint8Array            // 3 per node: channel offsets of r,g,b
  modelIndex: Uint16Array | Uint32Array
  models: string[]
  /** Each model's "Pixel Size" from the layout (classic default 2), parallel to models. Missing = 2 everywhere. */
  pixelSizes?: number[]
  /** z per node (towards the viewer), for the 3D view. Missing = flat. */
  depths?: Float32Array
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  placeholder: boolean
  /** Preview these nodes belong to ('Default' or a layout group name). */
  preview?: string
  /** xl-media URL of the preview's layout background image; '' when none or the file is missing. Draw it under the nodes. */
  backgroundUrl?: string
  /** 0-100 as in the layout file (100 = unchanged). */
  backgroundBrightness?: number
  /** 0-100 opacity as in the layout file. */
  backgroundAlpha?: number
  /** true = stretch the image over the whole preview; false = draw at natural size. */
  scaleBackgroundImage?: boolean
  /** The layout's preview size in layout units: the image (and node coordinates) span 0..previewWidth x 0..previewHeight. */
  previewWidth?: number
  previewHeight?: number
}
/** Timeline background drawn from an effect's settings + palette (mirrors the core's DrawEffectBackground). Colours are #rrggbb.
 *  ramp: solid colour, height startPct..endPct of the row (On, Twinkle); shimmer = On's shimmer stripes.
 *  gradient: horizontal blend through colors, evenly spaced (Color Wash).
 *  headTail: first headPct percent of the width blends through headColors (thick band), the rest through tailColors (thinner band) (Morph, Fan, Galaxy).
 *  bands: the colors gradient repeated across each [t0,t1] span (t as 0..1 of the effect) (Shockwave cycles or timing marks; Ripple marks).
 *  line: polyline of [t, v] with t and v in 0..1, v=1 at the top (Servo). */
export type EffectPreview =
  | { kind: 'ramp'; color: string; startPct: number; endPct: number; shimmer?: boolean }
  | { kind: 'gradient'; colors: string[] }
  | { kind: 'headTail'; headPct: number; headColors: string[]; tailColors: string[] }
  | { kind: 'bands'; colors: string[]; spans: [number, number][] }
  | { kind: 'line'; color: string; points: [number, number][] }
export interface TimelineEffect {
  id: number; name: string; startMs: number; endMs: number; fadeInMs?: number; fadeOutMs?: number
  locked?: boolean; renderDisabled?: boolean
  /** transition type name; absent when "Fade" (the default) */
  inTransition?: string; outTransition?: string
  preview?: EffectPreview
}
/** All transition type names the core knows (Blending.json), "Fade" being the default. */
export const TRANSITION_TYPES = ['Blend', 'Blinds', 'Blobs', 'Bow Tie', 'Circle Explode', 'Circles', 'Circular Swirl', 'Clock', 'Dissolve', 'Doorway', 'Fade', 'Fold', 'From Middle', 'Pinwheel', 'Shatter', 'Slide Bars', 'Slide Checks', 'Square Explode', 'Star', 'Swap', 'Wipe', 'Zoom'] as const
/** singleColor: #rrggbb when the model is a single-colour string / channel block; effect colours are masked by it. */
export interface TimelineElement { name: string; type: string; layers: TimelineEffect[][]; index?: number; singleColor?: string }
export interface SequenceFile { name: string; path: string }
export interface LoadedShow { dir: string; name: string; models: string[]; sequences: SequenceFile[] }
export interface OpenResult { info: SequenceInfo; hasAudio: boolean; elements: TimelineElement[] | null; capabilities: Capabilities; previews: string[] | null; preview: string }
export interface Capabilities { renderAsync: boolean; previewNodes: boolean; sequenceElements: boolean; previews: boolean; edit: 'real' | 'mock' | 'none' }
export type RenderState = { phase: 'idle' | 'rendering' | 'done' | 'error'; message?: string }

export type LayoutPrefs = {
  effects: 'row' | 'panel'          // default 'row'
  preview: 'window' | 'docked'      // default 'window'
  iconSize: 's' | 'm' | 'l'         // default 'm'  (21 / 28 / 34 px)
  overflow: 'wrap' | 'scroll'       // default 'wrap'
  panels: Record<StaticPanelId, 'docked' | 'window' | 'closed'>   // default all 'docked'
  order: BandId[]                   // left-to-right (or top-to-bottom) order of the docked panels; always holds every id once
}
export type StaticPanelId = 'settings' | 'colours' | 'layer' | 'about'
export type BandId = StaticPanelId | 'preview'
export type PanelId = StaticPanelId | `effect:${number}`
export const STATIC_PANELS: StaticPanelId[] = ['settings', 'colours', 'layer', 'about']
export const PANEL_TITLES: Record<StaticPanelId, string> = { settings: 'Effect settings', colours: 'Colours', layer: 'Layer', about: 'About this effect' }
export const DEFAULT_LAYOUT: LayoutPrefs = {
  effects: 'row', preview: 'window', iconSize: 'm', overflow: 'wrap',
  panels: { settings: 'docked', colours: 'docked', layer: 'docked', about: 'docked' },
  order: ['settings', 'colours', 'layer', 'about', 'preview'],
}

/** Playhead message from the main window to the preview window. */
export interface PlayheadMsg { timeMs: number; playing: boolean }

/** One editable setting. slider: min/max are SHOWN values; `decimal` = stored as a decimal string of the shown value; `divisor` = stored as the raw integer (shown = raw / divisor). check: '0'/'1'. choice: one of `choices` (any text if freeText; `dynamic` = list depends on the model, unknown here). text: free text (numeric: true = number >= min). */
export interface EffectControl {
  key: string
  label: string
  kind: 'slider' | 'check' | 'choice' | 'text'
  min?: number; max?: number; divisor?: number; decimal?: boolean; numeric?: boolean
  default?: number | string
  choices?: string[]; freeText?: boolean; dynamic?: string
  valueCurveKey?: string
  description?: string
}
export interface EffectValues { settings: Record<string, string>; palette: Record<string, string> }

export interface XlApi {
  startupArgs(): Promise<{ show?: string; sequence?: string }>
  chooseShowFolder(): Promise<string | null>
  loadShow(dir: string): Promise<LoadedShow>
  openSequence(path: string): Promise<OpenResult>
  render(): Promise<boolean>
  getPreviewNodes(name?: string): Promise<PreviewNodes | null>
  setPreviewChoice(name: string): Promise<void>
  getEffectNames(): Promise<string[]>
  getElements(): Promise<TimelineElement[] | null>
  addEffect(el: string, layer: number, name: string, startMs: number, endMs: number): Promise<TimelineEffect | null>
  moveEffect(id: number, el: string, layer: number, startMs: number, endMs: number): Promise<boolean>
  /** New effect on (el, layer) at startMs with the same length, settings and palette as effect `id`; null on overlap/unknown/render running. */
  copyEffect(id: number, el: string, layer: number, startMs: number): Promise<TimelineEffect | null>
  /** Sets the effect's fade-in/out (linear ramps). Clamped: each >= 0, snapped to the frame interval, in + out <= length. Returns the stored values, or null (locked/unknown/render running). */
  setEffectFades(id: number, fadeInMs: number, fadeOutMs: number): Promise<{ fadeInMs: number; fadeOutMs: number } | null>
  /** Controls for an effect type (all 56 have some), or for the shared panels 'Blending' (layer/transition T_ keys), 'Buffer' (B_ keys), 'Color'. */
  getEffectControls(effectName: string): Promise<EffectControl[]>
  /** Raw stored values of one effect: settings keys (E_, B_, T_) and palette keys (C_BUTTON_PaletteN '#RRGGBB', C_CHECKBOX_PaletteN '1'). Absent key = default. null if unknown. */
  getEffectValues(id: number): Promise<EffectValues | null>
  /** Sets one setting. Validated against the controls (unknown key / out of range / not a listed choice / bad number -> false, nothing changes). Also false if locked, unknown id or render running. */
  setEffectSetting(id: number, key: string, value: string): Promise<boolean>
  /** slot 1-8. color '#RRGGBB'; enabled ticks the slot (enabling a slot with no colour gives it a default colour). false on bad slot/colour/locked/unknown. */
  setEffectPalette(id: number, slot: number, p: { color?: string; enabled?: boolean }): Promise<boolean>
  deleteEffect(id: number): Promise<boolean>
  isDirty(): Promise<boolean>
  saveSequence(): Promise<boolean>
  /** Asks where, then copies the sequence file as last saved. Returns the new path, null if cancelled, or { error }. */
  copySequence(path: string): Promise<string | null | { error: string }>
  /** Human-readable reason for the most recent failed saveSequence() ('' if none). */
  lastSaveError(): Promise<string>
  getLayout(): Promise<LayoutPrefs>
  /** patch.panels is merged key by key, so { panels: { colours: 'window' } } leaves the other panels alone */
  setLayout(patch: Partial<Omit<LayoutPrefs, 'panels'>> & { panels?: Partial<LayoutPrefs['panels']> }): Promise<LayoutPrefs>
  onLayoutChanged(cb: (p: LayoutPrefs) => void): () => void
  /** main window -> preview window; at most 60 per second */
  sendPlayhead(timeMs: number, playing: boolean): void
  sendPreviewName(name: string): void
  /** preview window only */
  onPlayhead(cb: (m: PlayheadMsg) => void): () => void
  onPreviewName(cb: (name: string) => void): () => void
  /** Opens panel.html?id=... in its own window (remembers size/position per id; focuses it if already open). For the four static panels it also records panels[id] = 'window'. */
  openPanel(id: PanelId, title: string): Promise<void>
  /** Closes that panel window without any event or preference change (the caller decides where the panel goes). */
  closePanel(id: PanelId): Promise<void>
  /** main window -> that panel window; the latest state per id is kept and replayed when the window finishes loading. At most 30 per second. */
  sendPanelState(id: PanelId, state: unknown): void
  /** panel window only */
  onPanelState(cb: (state: unknown) => void): () => void
  /** panel window only: pull the latest state (use this on mount in addition to onPanelState) */
  getPanelState(): Promise<{ id: PanelId; state: unknown }>
  /** main window: the user closed a panel window with its X. For static panels panels[id] has already been set back to 'docked'. */
  onPanelClosed(cb: (id: PanelId) => void): () => void
  /** panel window -> main window (fade change, close request, ...) */
  panelAction(id: PanelId, action: unknown): void
  onPanelAction(cb: (id: PanelId, action: unknown) => void): () => void
  getPreviewInfo(): Promise<{ info: SequenceInfo | null; name: string }>
  setDirty(dirty: boolean): void
  onCloseRequest(cb: () => void): () => void
  closeDecision(action: 'save' | 'discard' | 'cancel'): Promise<{ closed: boolean; error?: string }>
  getFrames(start: number, count: number): Promise<Uint8Array>
  onRenderState(cb: (s: RenderState) => void): () => void
  audioUrl: string
}
