# Modern UI backlog

Mike adds items as he thinks of them. Work them in order, unless one can safely run alongside what is in progress.
Status: `todo`, `doing`, `done (not committed)`, `done`.

| # | Item | Status | Notes |
|---|------|--------|-------|
| 1 | Drag and drop panels, no lag, clear where it drops | done (not committed) | Header grip, green drop bar, label by the pointer. Test: `scripts/verify-drag.mjs`. Not yet: preview in the "effects on the left" layout, per-effect columns, drag out to a window. |
| 2 | House preview dots the same size as classic xLights, in the new style | done (not committed) | Light width = the model's Pixel Size in layout units (classic 2D rule), never under 1 screen pixel; glow drawn outside it. Bridge now reports `pixelSizes`. |
| 3 | House preview rendering and controls in its own window | doing | Mike adds details as he goes. Parts done so far: items 2, 5, 6, 7. |
| 5 | Move the house preview around and zoom in and out, like classic | done (not committed) | Wheel zooms at the pointer, drag moves, double-click or the fit button resets; zoom buttons bottom right. Test: `scripts/verify-preview.mjs`. |
| 6 | Idle colours uneven: some lights brighter than others | done (not committed) | Overlapping lights no longer add up; unlit lights are one neutral grey; smallest light is 1.6 screen px (classic allows 1 px, which looked uneven). |
| 7 | 3D house preview, as in classic (stakes were bunched up in the flat view) | done (not committed) | 2D/3D switch, opens in 3D, choice remembered. Drag turns, Shift+drag / middle / right drag moves, wheel zooms. House picture shows in 2D only. Not yet: classic's saved camera viewpoints. |
| 4 | Length of an effect dropped on the timeline, and quick ways to make it shorter or longer | done (not committed) | Agreed 2026-12-13. Drop fills to the next effect, else stops at the next timing mark (1 s when no track is on), not the end of the song. Wheel while dragging = one timing mark per notch. Shift+Right / Shift+Left after the drop. Step is 0.25 s with no timing track on. Test: `scripts/verify-length.mjs`. |
| 8 | Menu bar: File, Edit, View, Playback, Help | done (not committed) | Only working actions. New: Save a copy, previous / next timing mark (Ctrl+Left / Right), Home, shortcuts list, unsaved-changes prompt before closing or switching. Test: `scripts/verify-menu.mjs`. Old Layout button removed; its options are in View. Not yet: true Save As (needs the bridge to save under a new name); Tools / Import / Audio / Settings menus wait for their features. |
| 9 | Open the real show folder safely (working copy), not only the test sequence | todo | Suggested next. |
| 10 | Saved camera views for the 3D preview, like classic | todo | |
| 11 | Effects row: collapse to one row, expand to all rows | done (not committed) | Arrow button at the right end of the row; same setting as View > Effects row. Remembered between sessions. Checked in `scripts/verify-layout.mjs`. |

## Carried over, not yet approved
- Re-render only the changed time range after an edit.

## Layout changes asked for along the way (2026 show folder)
- Cane 7 resized for the bedroom window: scale 0.683 x 0.598 (82% of the first size).
- Star 1-8 set to layout group "Unassigned" so they show in no preview; models and sequence rows kept.

## Housekeeping
- `scripts/verify.mjs` still expects the old test layout (for example "Halloween, 5717 nodes"); the test copy now holds the Christmas 2026 layout. Update the expected numbers.
- Old copies of the bridge (`native/xlights_node.node.old-*`) are left behind when the file is in use; delete them when no app window is open.
