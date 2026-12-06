# Roadmap

Ticked items are implemented and verified as described beside them. Unticked items are not finished.

## Phase 1: core engine

- [x] Chunked AES-256-GCM encryption with scrypt key, end marker and tamper detection (unit tests)
- [x] Tar packing with long and non-ASCII names, safe extraction (unit tests)
- [x] OCI registry client: token auth, streamed uploads, manifests, cross-origin redirects without leaking auth (tests against a local registry)
- [x] Encrypted catalog with random package tags and version history (tests)
- [x] Silent install runner for exe, msi, bat, cmd, ps1 and system commands, success codes, restart detection (real `install.cmd` test)
- [ ] Elevated install path verified on a real installer with the Windows consent prompt
- [ ] End-to-end publish and install against real Docker Hub

## Phase 2: desktop app

- [x] Store: connect, unlock, search with regex builder, sort, detail panel, install with staged progress (captured from the real build with demonstration data)
- [x] Builder: folder pick and drop, runnable detection, argument presets, details, registry and password, staged publish (captured)
- [x] Settings: language (English, Cantonese, both), theme, motion, sounds, keep files, work folder, saved secrets, reset (captured)
- [x] Success and failure result screens, failure stays until dismissed (captured)
- [x] First-run guide, command palette (Ctrl+Shift+F)
- [x] Narrow window layout down to 360 px with bottom navigation (captured at 390 px)
- [ ] Remove and edit packages from the Builder (engine supports removal; no screen yet)
- [ ] Catalog table in the Builder
- [ ] Interactive tests of the built app (clicks, keyboard, persistence)
- [ ] Full Cantonese coverage of dynamic messages (static labels are translated)

## Phase 3: delivery

- [x] `build.bat` and `build-installer.bat`; Squirrel.Windows installer built locally
- [ ] Release workflow on GitHub Actions publishing the installer
- [ ] Installer verified: install, launch, update, uninstall
- [ ] Website on GitHub Pages with guided walkthroughs
- [ ] PDF edition of the documentation
- [ ] Portable documentation companion

## Phase 4: required product features not yet built

The full list, with the state of each item, is in [docs/FEATURE_INVENTORY.md](docs/FEATURE_INVENTORY.md).
