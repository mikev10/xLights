# Modern sequencer window: design

Date: 2026-12-11. Status: awaiting Mike's approval.
Mock-ups: https://claude.ai/artifact/GeugYTM6eqR3bR6ACXjbxi

## Why

Mike finds the current xLights sequencer dated and awkward: he dislikes the icons, adding
effects lags and is hard to drop in an exact spot, the look and feel is old, there is no
in-app help in plain English, and it can feel sluggish. This design covers the sequencing
window of the new Electron + React app on his fork (`modern-ui` branch).

## Goals

- A modern, flat, dark look in the spirit of Vercel and Supabase.
- A layout like a video editor (Final Cut, Premiere): tools on top, timeline underneath.
- All-new icons in one consistent colour-picture style.
- Effects that drop exactly where the user sees they will drop, with no lag.
- Plain-English help on every panel and every effect.

## Not in this round

- Editing an effect's settings (sliders are shown but only defaults are applied).
- Layout/setup/controller screens; only the sequencing window.
- GPU rendering, shader effects, background images.

## Would count as failure

- Drag or drop that stutters or lands somewhere other than the ghost showed.
- Uneven wrapped rows of effect icons.
- Any write into the real show folder during testing.

## Decided by Mike

- **Look:** near-black background, thin one-pixel borders, simple type, one accent colour.
- **Icons:** colour pictures (filled, shaded, glowing), not line icons. Each effect icon
  should show what the effect really does. 56 effect icons and 41 toolbar, window and
  row icons are drawn; see the "Effect icons, full set" and "Toolbar and row icons" boards.
  Mike has accepted the effect set "for now"; individual icons may be revisited.
- **Effects placement is a choice**, switchable from a Layout menu:
  - a row along the top, above the settings (Layout D), or
  - a panel on the left (Layouts A to C).
- **House preview is a choice:** inside the window, or in its own window (Mike usually
  uses its own window, full screen).
- **Effects row behaviour:**
  - has a search box;
  - when the window is too narrow it wraps (default) or scrolls sideways (option);
  - wrapped rows are balanced: the fewest rows that fit, with the icons shared equally
    and each row stretched to full width (rows differ by at most one icon);
  - picture size is small, medium or large.
- **Settings area:** columns across the top above the grid: effect settings, colours,
  layer blending and fades. With the effects row on top there is room for a fourth
  column, "About this effect".

## Claude's calls (correct any of these)

- Accent colour is green (#3ecf8e); font is Geist.
- Default layout on first run: effects row on top, wrap on, medium pictures, house
  preview in its own window. The app remembers changes.
- When several effects are selected, the settings columns switch to one column per
  effect (Layout C). Mike has not confirmed he wants this.
- Effect blocks on the timeline are muted colour-coded by family, with the effect name.
- Dropping: a ghost block with a time readout; snaps to timing marks, neighbouring
  effect edges and the playhead; Alt turns snapping off; the ghost turns red where a
  drop is not allowed. Dragging on an empty row draws the selected effect.
- Help: a "?" on each panel header and a card per effect with what it does, when to use
  it and one tip. Text lives in one file.
- Edits show immediately; the render catches up in the background with a small
  "Rendering" indicator. Save makes a one-time `.modernui.bak` copy first.
- Icons ship as individual SVG files generated from the drawing scripts.

## How it gets built

Three ways were considered:

1. **Restyle the existing shell in place (chosen).** The editing behaviour already
   built and tested against a stand-in (drag with ghost, move, resize, undo, save
   prompt) is kept; the new look, icons and layouts are applied on top, then it is
   connected to the real editing calls already in the addon.
2. **Rebuild the UI from scratch to the mock-ups.** Cleaner code, but throws away
   working, tested behaviour for no visible gain.
3. **Adopt a component library and theme it.** Faster for forms and menus, but the
   timeline, preview and icon row are custom anyway, and a library pulls the look
   toward its defaults.

## Left to the builder

- Exact spacing, hover and focus states, animation timings.
- How the effect family colours are assigned.
- Keyboard shortcuts beyond the ones already built (Delete, Ctrl+Z, Ctrl+Y, Ctrl+S).

## Checks before calling it done

- The existing automated run passes with the real editing calls, on a copy of the show.
- Screenshots of each layout at wide and narrow window sizes match the mock-ups.
- Drag performance stays at one frame per screen refresh during a long drag.
