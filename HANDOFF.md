# Handoff

## State on 2026-12-06

Version 0.1.0. First working build.

### Done and verified

- Core engine in `src/core`: encryption (`crypto.js`), tar (`tar.js`), registry client (`registry.js`), catalog and install flow (`lockbox.js`), install runner (`runner.js`).
- `npm test`: 10 tests pass, including a publish, list, download and install cycle against a local registry that follows Docker Hub's token flow, and a real silent `install.cmd` run.
- Electron app in `src/main.js`, `src/preload.js`, `src/renderer/`. Context isolation, sandbox, strict content security policy, no remote content.
- Screenshots in `docs/screenshots` were captured from the real app in an off-screen capture mode (`LOCKBOX_CAPTURE=<folder>`), with demonstration data that is labelled inside each image. The packaged build was also launched in this mode and rendered correctly.
- `build-installer.bat` produced a Squirrel.Windows installer (`LockboxStoreSetup.exe`, `RELEASES`, full nupkg) on Windows 11 with Node.js 26.

### Not verified yet

- Publishing to and installing from real Docker Hub.
- Installing a real vendor installer, including one that needs administrator consent.
- Clicking through the running app (only rendering is verified).
- Installing, updating and uninstalling the Squirrel installer.
- The GitHub Actions release and website workflows have not run yet at the time of writing.

### Build notes

- npm 11 blocks dependency install scripts. `package.json` approves exactly `electron` and `electron-winstaller` under `allowScripts`.
- `extract-zip` with `yauzl` 2.x exits without finishing on Node.js 26, which broke both the Electron download and packaging. `package.json` overrides `yauzl` to 3.x, which fixes both.

### Next steps

1. Run a real publish and install against a Docker Hub repository.
2. Add the remove and edit screens and the catalog table to the Builder.
3. Verify the installer lifecycle.
4. Work through `docs/FEATURE_INVENTORY.md`.
