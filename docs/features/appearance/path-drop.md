# Drop helper beside every folder and file box

[Back to Appearance](README.md)

Every box that takes a folder or file path has a drop helper right beside it. Drop one folder (or
one file, for a file box) from File Explorer onto the helper and the path is filled in. Browse and
typing still work; Browse is the keyboard and screen-reader route.

## The boxes

| Box | Takes | Notes |
| --- | --- | --- |
| Builder, installer folder | a folder | the folder is scanned as if typed |
| Builder, command to run | a file | must be inside the installer folder; stored relative to it |
| Settings, work folder | a folder | now also has a Browse button |
| Web store builder, Host tab, folder | a folder | |
| Install options, folder values (install location) | a folder | |
| Install options, file values (transforms) | a `.mst` file | stored relative to the installer folder |
| Install options, log file values | a `.log` or `.txt` file | |

`window.PATH_BOXES` in `src/renderer/path-drop.js` is the hand-written list of these boxes.

## How it behaves

- **Idle:** a dashed outline that says what it takes, "Drop a folder" or "Drop a file".
- **Dragging over:** it lifts in the accent colour. Its size is held while the pointer is over it,
  so it never shrinks out from under the pointer.
- **Accepted:** green, with "Path set:" and the path, announced to screen readers.
- **Refused:** red, with the reason, and the box keeps its old value. Reasons: more than one item,
  nothing dropped, no path on this computer, the path does not exist, a file on a folder box, a
  folder on a file box, the wrong extension, or a file to run outside the installer folder.

The real path comes from Electron's `webUtils.getPathForFile` in the preload, and the main process
(`path:check`) confirms the path exists and whether it is a folder before anything is set. Nothing
else about the item is read.

A drop on the helper never reaches the window-wide personal wording drop: the helper takes its own
drag and drop events. A drop anywhere else never changes a path; the old whole-row drop on the
installer folder was removed. Motion follows the Motion setting and reduced motion, and every state
is in words, never colour alone. A narrow window stacks the box, Browse and the helper.

## Verification

- `test/path-drop.test.js`: every path box in the page and in the run-time builders is on the list,
  and each is given its helper; the helper stops its events. It was seen to fail with a box removed
  from the list and with a helper removed from the code, then to pass once restored.
- `npm run e2e`: a real drag and drop through Chromium's `Input.dispatchDragEvent` with real paths
  on the work folder helper: a file is refused with the reason and the box and setting unchanged; a
  wording JSON file dropped on the helper does not load as personal wording; a folder is accepted,
  fills the box and saves the work folder. Every listed box on screen has its helper.
- Screenshots: `docs/screenshots/path-drop-*.png`, `path-drop-ok-*.png`, `phone-path-drop-*.png`.
