# Modern Sequencer UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the approved look, icons and switchable layouts to the Electron/React sequencer and connect its editing to the real addon calls.

**Architecture:** Keep the existing shell and its editing logic (`src/editing.ts`). Add a theme layer, generated SVG icons, a persisted layout preference, an effects row/panel, settings columns, and a second Electron window for the house preview. The main process owns preferences and the preview window; the renderer only reads/writes them through preload.

**Tech Stack:** Electron 45, React, TypeScript, Vite, Playwright (`scripts/verify.mjs`), C N-API addon (`node-addon/addon.cpp`).

**Spec:** `docs/superpowers/specs/2026-12-11-modern-sequencer-ui-design.md` (mock-ups linked inside).

## Global Constraints

- Work only in `C:\Users\Mike\src\xLights` on branch `modern-ui`. Never push to `upstream`.
- Test only on the copy in the scratchpad `show` folder. Never write under `C:\Users\Mike\Documents\xLights`.
- No network at runtime: fonts and icons are bundled files.
- Accent `#3ecf8e`; background `#0a0a0a`; borders `#262626`; text `#ededed`; muted `#a1a1a1`; font Geist.
- Effect settings are display-only this round (defaults applied).
- In-app dialogs only; no native/JS alert or confirm.
- Stop only processes you started. Commits are made by the lead after verification.

## Review Focus

1. Window narrower than one icon row: rows must stay balanced (differ by at most 1), never 22/22/12.
2. Search with zero matches: row shows an empty state, layout does not collapse.
3. Preview window closed by the user with the X: preference flips back to docked and the docked preview reappears.
4. Edit made while a render is running: queued, applied after, UI and addon end in the same state.
5. Save failing (file read-only or in use): in-app error, dirty flag stays set, nothing lost.

## Shared contract (both agents)

```ts
// src/shared/types.ts
export type LayoutPrefs = {
  effects: 'row' | 'panel';          // default 'row'
  preview: 'window' | 'docked';      // default 'window'
  iconSize: 's' | 'm' | 'l';         // default 'm'  (21 / 28 / 34 px)
  overflow: 'wrap' | 'scroll';       // default 'wrap'
};
// preload: window.xl
getLayout(): Promise<LayoutPrefs>
setLayout(patch: Partial<LayoutPrefs>): Promise<LayoutPrefs>   // persists in prefs.json, applies preview placement
onLayoutChanged(cb: (p: LayoutPrefs) => void): () => void       // fires in every window
sendPlayhead(timeMs: number, playing: boolean): void            // main window -> preview window, <= 60/s
sendPreviewName(name: string): void
```

---

### Task 1: Icon files (lead)

**Files:** Create `src-ui-electron/tools/icons/*` (the drawing scripts), `src-ui-electron/src/icons/effects/*.svg` (56), `src-ui-electron/src/icons/ui/*.svg` (41), `src-ui-electron/src/icons/index.ts`.

**Produces:** `effectIcon(name: string): string` (URL; falls back to `effects/_fallback.svg`), `uiIcon(name: UiIconName): string`. File names are the kebab-cased names (`single-strand.svg`, `vu-meter.svg`, `back-to-start.svg`).

- [ ] Generate each SVG as a standalone file with only the gradients it references.
- [ ] `npm run build` passes; one icon renders in the app.

### Task 2: Real editing and preview window (agent "bridge")

**Files:** Modify `electron/bridge.ts`, `electron/main.ts`, `electron/preload.ts`, `scripts/verify.mjs`; create `src/previewWindow.tsx`, `preview.html`.

**Produces:** the shared contract above; `bridge.ts` reports `edit: 'real'` when the addon exposes the edit calls.

- [ ] Real-mode verify: add, move, resize, delete, undo/redo, save on a fresh copy; reopen and confirm the saved effect; `.modernui.bak` exists; preview frame data changes after an edit.
- [ ] Preview window: opens when `preview === 'window'`, shows the same preview and playhead as the main window, remembers size/position, closing it sets `preview: 'docked'`.
- [ ] Save failure returns an error the renderer can show; test with a read-only copy.
- [ ] `npm run verify` passes.

### Task 3: Theme, layouts, effects row, columns (agent "shell")

**Files:** Modify `src/App.tsx`, `src/styles.css`, `src/Timeline.tsx`, `src/help.ts`; create `src/theme.css`, `src/layout/LayoutMenu.tsx`, `src/layout/balanceRows.ts`, `src/effects/EffectsRow.tsx`, `src/effects/EffectsPanel.tsx`, `src/settings/SettingsColumns.tsx`, `src/Toolbar.tsx`; bundle Geist via `@fontsource/geist`.

**Consumes:** Task 1 `effectIcon`/`uiIcon`; the shared contract (use a local stub until Task 2 lands).

- [ ] `balanceRows(count: number, perRowMax: number): number[]` with tests: `(56,56)->[56]`, `(56,30)->[28,28]`, `(56,22)->[19,19,18]`, `(56,14)->[14,14,14,14]`, `(1,22)->[1]`, `(0,22)->[]`, `(5,0)->[5]`.
- [ ] Effects row: search box, balanced wrap, sideways scroll option, three sizes, empty state; effects panel for `effects: 'panel'`.
- [ ] Settings columns: effect settings, colours, layer, About (row mode); one column per effect when 2+ are selected.
- [ ] Layout menu with the four choices; toolbar with the new icons; "?" help on every panel.
- [ ] Timeline: effect blocks coloured by family with names; ghost/drop behaviour unchanged.
- [ ] Verify additions: balanced rows at 1440, 900 and 700 px wide; search "twin" leaves Twinkle; zero-match state; layout switch persists across restart; screenshots `screenshots/layout-*.png`.

### Task 3b: Timeline additions approved after the plan was written (agent "shell")

- [ ] Audio row draws the real waveform (peaks in #1f6f4d, average loudness in #3ecf8e), following zoom and scroll.
- [ ] Time ruler with adaptive labelled ticks; a line and time pill that follow the mouse; playhead time pill; selected effect start, end and length.
- [ ] Timing tracks: bars/beats as outlined blocks; lyric tracks as three stacked rows (phrases, words, mouth shapes).
- [ ] Each timing track has a checkbox at the right edge of its label column, next to the grid; clicking the checkbox or the name turns the track on or off (guide lines + snapping). Any number can be on. Off rows are dimmed. Hide/show of the row is separate (eye on hover, and in the "Timing tracks" list). Remembered per sequence.
- [ ] Each timing track has its own colour (in track order: #f59e0b, #38bdf8, #a78bfa, #f472b6, #34d399, #fb7185, #facc15, #22d3ee) used for its checkbox, blocks and guide lines. Lines start at the track's own row and run down through every row below, over effect blocks; never up into the audio row or ruler. First track that is on draws at about 85% opacity, the others about 45%. A lyric track uses one colour for its three rows.

### Task 5: Right-click menus (agent "shell"; addon part agent "bridge")

**Files:** Create `src/menus/ContextMenu.tsx`, `src/menus/menuItems.ts`; modify `src/Timeline.tsx`, `src/editing.ts`. Addon: `node-addon/addon.cpp`, `electron/bridge.ts`.

**Addon produces:** `copyEffect(id, elementName, layerIndex, startMs) -> {id,name,startMs,endMs} | null` (same length, settings and palette as the source; null on overlap/invalid/render running).

One in-app menu component (no native menus), opened by right-click or the Menu key, closed by Escape or click-away, arrow-key navigable. Four menus, items in this order; items marked (later) are shown disabled with a "Later" tag:

- **Timing track row name:** Track on (checkbox) · Hide this row (H) · Show words and mouth shapes (checkbox, lyric tracks only) — Show all timing tracks · Turn all tracks on · Turn all tracks off — Timing tracks list… — Rename track (later) · New timing track (later) · Import lyrics (later) · Delete track (later)
- **Model or group row name:** Hide this row (H) · Show all hidden rows · Show only rows with effects (checkbox) — Expand group · Collapse group — Select all effects in this row (Ctrl+A) · Delete all effects in this row — Add a layer (later) · Preview only this model (later)
- **Effect block:** Cut (Ctrl+X) · Copy (Ctrl+C) · Paste (Ctrl+V) · Duplicate (Ctrl+D) · Delete (Del) — Snap start to nearest mark · Snap end to nearest mark · Stretch to fill the gap — Zoom to this effect · About this effect (F1) — Lock (later)
- **Empty grid or ruler:** Paste here (Ctrl+V) · Add selected effect here — Play from here · Move playhead here — Zoom in (Ctrl +) · Zoom out (Ctrl -) · Fit whole song (Ctrl+0) — Add a timing mark here (later) · Loop this range (later)

- [ ] Every enabled item works and is undoable where it changes the sequence; "nearest mark" uses only timing tracks that are on.
- [ ] Hidden model rows are remembered per sequence and restorable from "Show all hidden rows".
- [ ] Cut/copy/paste/duplicate keep the effect's settings (via `copyEffect`); paste that would overlap is refused with an in-app message.
- [ ] Verify: open each menu, run each enabled item once, undo it; menu never opens off-screen at the window edges.

### Task 6: Effect block look and fades (agent "shell"; addon part agent "bridge")

**Addon produces:** effects carry `fadeInMs`, `fadeOutMs`; `setEffectFades(id, fadeInMs, fadeOutMs) -> {fadeInMs, fadeOutMs} | null` (clamped so the two fit inside the effect, frame-snapped, refused during render and on locked effects).

- [ ] Block content: picture and name together, centred; no line through the block. >= 90px picture + name, 30-89px picture only, < 30px colour only.
- [ ] Fades: the block itself fades (fill about 12% to full, outline about 18% to full over the fade span; mirrored for fade out). No wedges or diagonals. (The engine has no fade curve setting, so no curve line.)
- [ ] Selected block: ring handle at the top edge where each fade ends (at the top corners when there is no fade); drag to change the fade with a seconds pill; clamped, frame-snapped, undoable, Escape cancels. Layer column shows the same values.
- [ ] Verify: fade lowers the block's alpha at its start; dragging the handle changes `fadeInMs` by the matching time and undo restores it; the first frame of a faded effect renders darker than its middle; fades survive save and reopen.

### Task 7: Effect block variations (agent "shell"; addon part agent "bridge")

Approved sheet: canvas board "Effect blocks: all variations".

**Addon produces** on each effect: `locked: boolean`, `renderDisabled: boolean`, `inTransition`, `outTransition` (type name, omitted when "Fade"), and `preview` for effects that paint their own background in xLights (On, Color Wash, Twinkle, Morph, Fan, Servo, Galaxy, Shockwave, Ripple): `{kind, colors: string[], ...}` derived from the same settings each effect's `DrawEffectBackground` uses. Row info gains `singleColor?: string` for single-colour models.

- [ ] Preview strip (9px, along the bottom of the block, picture and name move up): On = colour with start-to-end brightness; Color Wash = palette over time; Twinkle = brightness ramp; Morph = head blend then thinner tail; Fan = colour blocks, head then thinner tail; Servo = position line; Galaxy, Shockwave, Ripple = per what the source draws. On a single-colour model the strip uses the model's colour.
- [ ] Transition other than Fade: small tag under the block ("Wipe in", "Clock out"), shown when the block is wide enough.
- [ ] States: selected = white outline; the one being edited = green outline with handles; start or end edge selected = white bar on that end; locked = faint diagonal stripes + padlock, cannot move, resize or delete; render switched off = grey, dashed outline, name struck through.
- [ ] Drop target dashed green; not allowed dashed red.
- [ ] Verify: screenshot `screenshots/layout-variations.png` built from a scratch sequence containing one of each; locked effect refuses a drag.

### Task 8: Close and pop out panels (agent "bridge" for windows, agent "shell" for content)

Panels: Effect settings, Colours, Layer, About this effect, House preview, and each per-effect column shown when several effects are selected.

**Contract (preload, `window.xl`):**
```ts
type PanelId = 'settings' | 'colours' | 'layer' | 'about' | `effect:${number}`;
openPanel(id: PanelId, title: string): Promise<void>      // opens panel.html?id=... in its own window, remembers size/position per id
closePanel(id: PanelId): Promise<void>
sendPanelState(id: PanelId, state: unknown): void         // main window -> that panel window, latest wins, <= 30/s
onPanelState(cb: (state: unknown) => void): () => void    // panel window only
onPanelClosed(cb: (id: PanelId) => void): () => void      // main window: user closed the panel window with its X
panelAction(id: PanelId, action: unknown): void           // panel window -> main window (e.g. fade change, close request)
onPanelAction(cb: (id: PanelId, action: unknown) => void): () => void
```
`LayoutPrefs` gains `panels: Record<'settings'|'colours'|'layer'|'about', 'docked'|'window'|'closed'>` (default all `'docked'`).

- [ ] Every panel header has two buttons at its right: pop out (uiIcon 'Own window') and close (an X). Per-effect columns have the same two.
- [ ] Close hides the panel; the remaining columns share the width. Closed panels come back from the Layout menu, new section "Panels" with a checkbox per panel, and "Show all panels".
- [ ] Pop out moves the panel into its own window showing the same content, kept in step with the selection; the docked column disappears. Closing that window with its X docks it back. A popped-out per-effect column stays on its effect when the selection changes ("pinned"), and closes if the effect is deleted.
- [ ] State survives a restart (which panels are closed or in windows, and window positions). All panel windows close when the main window closes.
- [ ] Verify: close each panel and restore it; pop out Colours, change the selection, the window follows; pop out one effect column, select another effect, the window still shows the first; close the panel window, the column is back; restart keeps the arrangement.

### Task 4: Integrate and verify (lead)

- [ ] Rebuild, run `npm run verify` myself, view the screenshots against the mock-ups.
- [ ] Commit and push to `origin/modern-ui`.
