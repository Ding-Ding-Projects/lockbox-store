# Handoff

## State on 2026-12-06

Version 0.2.0. Store, Builder (publish, catalog management, web store builder), second destination, accent colour and motion are built.

### Done and verified

- Core engine in `src/core`: encryption, tar, registry client, catalog, install, edit, rollback, download-only, screenshots, hidden catalog tag, second destination (`cheap-lfs.js`), web store generator (`webstore.js`) and accent colour maths (`accent.js`).
- `npm test`: 42 tests pass, including a generated web store run end to end against a fake registry and the accent colour maths.
- `npm run e2e`: 58 checks pass in the real app window (hidden): install queue, catalog edit and remove, screenshots, Add an app, accent presets, picker and rainbow saved, no stray `null` text, the web store builder from palette to a running store with sign-in and network links, and the second destination with fallback install. One earlier run timed out at check 20 and the next three runs passed; treat that as an intermittent poke guy to watch, not as fixed.
- Web store builder: pages, 10 block types, drag-and-drop layers, rich inspector, live preview, undo and redo, templates, import and export; Generate, Test it here and Start with Docker. See `docs/features/builder/web-store.md`.
- Accent colour: presets, a colour field with hue slider and hex box, and a rainbow with speed, direction (forward, backward, bounce), colour range, colourfulness, brightness and smooth or stepped settings. Every colour token follows the accent. See `docs/features/appearance/accent-colour.md`.
- Motion: page transitions, ripples, real switches; Motion off and reduced motion stop all of it.
- Screenshots in `docs/screenshots`: 22 states in light and dark, captured from the real app with labelled demonstration data.
- Design boards in `design/`, including the web store builder and host panel.

### Not verified yet

- Publishing to and installing from real Docker Hub.
- The second destination against the real GitHub service, and copying screenshots to it.
- Start with Docker on a real Docker Desktop install.
- Installing a real vendor installer that needs administrator consent.
- Installing, updating and uninstalling the Squirrel installer.
- Settings History for the accent colour changes (not built).

### Build notes

- npm 11 blocks dependency install scripts. `package.json` approves exactly `electron` and `electron-winstaller` under `allowScripts`.
- `extract-zip` with `yauzl` 2.x exits without finishing on Node.js 26. `package.json` overrides `yauzl` to 3.x.
- `LOCKBOX_E2E=1` and `LOCKBOX_CAPTURE=<folder>` both run with a temporary app data folder, so they never touch real settings or saved secrets. `LOCKBOX_CAPTURE_THEME=dark` captures the dark set.

### Next steps

1. Run a real publish and install against a Docker Hub repository.
2. Verify the installer lifecycle.
3. Work through `docs/FEATURE_INVENTORY.md`.
