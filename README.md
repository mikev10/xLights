# xLights, with an experimental modern interface

This is an **unofficial personal fork** of [xLights](https://github.com/xLightsSequencer/xLights), the free, open-source sequencer for holiday light shows. It is not part of the official xLights release and is not supported by the xLights team.

What is different here: the `modern-ui` branch adds a new desktop interface, built with Electron and React, on top of the unchanged xLights core. The goal is a cleaner, faster sequencer screen that reads and writes the same show folders and sequences as classic xLights.

**Status: work in progress.** It can open a show, play a sequence, and do everyday effect editing. It does not replace classic xLights yet. Try it only on a **copy** of your show folder.

![The sequencer: effects along the top, settings panels, and the timeline](docs/modern-ui/sequencer.png)

## What works today

- **Open and play** a show folder and its sequences, with the audio waveform, timing tracks and lyric tracks.
- **Timeline editing:** drag effects in from the effects row, move, resize, copy, paste, duplicate and delete them, with undo and redo. Effects snap to the timing tracks you switch on.
- **Effect length made easy:** a dropped effect stops at the next effect or timing mark. Roll the mouse wheel while dragging to make it longer or shorter, or use Shift+Left / Shift+Right afterwards.
- **Editable settings** for every effect, plus colours, layer blending and fades, in panels above the timeline.
- **House preview in 2D or 3D,** docked or in its own window. Wheel to zoom, drag to move or turn, and keyboard shortcuts for the same.
- **Rearrangeable panels:** drag a panel by its header; a bright bar shows where it will land. Any panel can also open in its own window.
- **Menu bar** (File, Edit, View, Playback, Help) and a built-in list of keyboard shortcuts.
- **Plain-English help** for every effect and panel.
- **Safe saving:** a backup of the original sequence is kept next to the file the first time you save.

| 3D house preview | Dragging a panel | View menu |
|---|---|---|
| ![3D house preview](docs/modern-ui/preview-3d.png) | ![Dragging a panel, with the drop bar](docs/modern-ui/panel-drag.png) | ![The View menu](docs/modern-ui/menu.png) |

## Not there yet

- Layout editing, controller setup and uploads, import, and the tools menus. Use classic xLights for those.
- Save As under a new name (there is "Save a copy").
- Re-rendering only the part of the song that changed.
- macOS and Linux builds. So far it has only been built and run on Windows.

The running list of planned and finished items is in [`src-ui-electron/BACKLOG.md`](src-ui-electron/BACKLOG.md).

## How it is put together

| Folder | What it is |
|---|---|
| `src-core/` | The xLights core, unchanged from upstream, so updates from the official project merge cleanly. |
| `node-addon/` | A small native bridge that lets the new interface call the core (open, render, edit, save). |
| `src-ui-electron/` | The new interface: Electron main process, React front end, and Playwright checks. |

## Building and running (Windows)

These notes are rough and assume you can already build xLights' core with CMake.

1. Build the bridge: configure the CMake build with `-DXL_BUILD_NODE_ADDON=ON`, plus `-DNODE_INC=<Node.js include folder>` and `-DNODE_LIB=<node_api.lib>`, then build the `xlights_node` target. Visual Studio C++ build tools, Ninja and ISPC are needed.
2. In `src-ui-electron/`:

   ```
   npm install
   npm run sync-native
   npm run build
   npm start -- --show "C:\path\to\a COPY of your show folder"
   ```

3. Checks: `npm run verify` and `npm run verify:ui`, with `XL_SHOW` set to a copy of a show folder. The checks refuse to run without it, so they can never touch a real show.

## Credits and license

xLights is the work of the [xLights team and contributors](https://github.com/xLightsSequencer/xLights). All credit for the sequencer core, the effects and the file formats goes to them. For the official program, downloads and help, go to [xlights.org](https://xlights.org).

This fork is distributed under the same license as xLights, the GNU General Public License version 3. See [`License.txt`](License.txt). The original project's README files (`README.txt`, `README.windows`, `README.osx`, `README.linux`) are kept as they are.
