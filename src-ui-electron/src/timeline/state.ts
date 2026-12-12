// Per-sequence timeline view state (which timing tracks are "on", hidden rows ...). Kept in localStorage keyed by sequence path.
export const TRACK_COLORS = ['#f59e0b', '#38bdf8', '#a78bfa', '#f472b6', '#34d399', '#fb7185', '#facc15', '#22d3ee']
export interface UiData {
  colors: Record<string, string>  // timing track -> colour, assigned in track order and remembered
  on: string[] | null            // timing tracks whose marks are guide lines + snap targets; null = not chosen yet
  hiddenTracks: string[]         // timing rows hidden by the eye
  hiddenRows: string[]           // model rows hidden
  collapsedLyrics: string[]      // lyric tracks with Words / Mouth shapes collapsed
  collapsedGroups: string[]      // model rows whose submodel/strand rows are collapsed
  audioHidden: boolean
  onlyWithEffects: boolean
}
const EMPTY = (): UiData => ({ colors: {}, on: null, hiddenTracks: [], hiddenRows: [], collapsedLyrics: [], collapsedGroups: [], audioHidden: false, onlyWithEffects: false })

export class TimelineUi {
  data: UiData
  version = 0
  private key: string
  private ls = new Set<() => void>()
  constructor(seqPath: string) {
    this.key = 'xl.tl.' + seqPath.toLowerCase()
    try { this.data = { ...EMPTY(), ...JSON.parse(localStorage.getItem(this.key) ?? '{}') } } catch { this.data = EMPTY() }
  }
  subscribe(f: () => void) { this.ls.add(f); return () => { this.ls.delete(f) } }
  private commit() { this.version++; try { localStorage.setItem(this.key, JSON.stringify(this.data)) } catch { /* quota */ } this.ls.forEach(f => f()) }
  /** First open of a sequence: the first timing track is on, the rest off. */
  initDefault(timingNames: string[]) {
    let changed = false
    if (this.data.on === null) { this.data.on = timingNames.slice(0, 1); changed = true }
    timingNames.forEach((n, i) => { if (!this.data.colors[n]) { this.data.colors[n] = TRACK_COLORS[i % TRACK_COLORS.length]; changed = true } })
    if (changed) this.commit()
  }
  colorOf(n: string) { return this.data.colors[n] ?? TRACK_COLORS[0] }
  isOn(n: string) { return !!this.data.on?.includes(n) }
  setOn(n: string, on: boolean) { const s = new Set(this.data.on ?? []); on ? s.add(n) : s.delete(n); this.data.on = [...s]; this.commit() }
  toggleOn(n: string) { this.setOn(n, !this.isOn(n)) }
  setAllOn(names: string[], on: boolean) { this.data.on = on ? [...names] : []; this.commit() }
  private flip(list: keyof Pick<UiData, 'hiddenTracks' | 'hiddenRows' | 'collapsedLyrics' | 'collapsedGroups'>, n: string, v?: boolean) {
    const s = new Set(this.data[list]); const want = v ?? !s.has(n); want ? s.add(n) : s.delete(n); this.data[list] = [...s]; this.commit()
  }
  toggleTrackHidden(n: string, v?: boolean) { this.flip('hiddenTracks', n, v) }
  setTracksHidden(names: string[], hide: boolean) { this.data.hiddenTracks = hide ? [...names] : []; this.commit() }
  toggleRowHidden(n: string, v?: boolean) { this.flip('hiddenRows', n, v) }
  showAllRows() { this.data.hiddenRows = []; this.data.onlyWithEffects = false; this.commit() }
  toggleLyricCollapsed(n: string, v?: boolean) { this.flip('collapsedLyrics', n, v) }
  toggleGroupCollapsed(n: string, v?: boolean) { this.flip('collapsedGroups', n, v) }
  setAudioHidden(v: boolean) { this.data.audioHidden = v; this.commit() }
  setOnlyWithEffects(v: boolean) { this.data.onlyWithEffects = v; this.commit() }
}
