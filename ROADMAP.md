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
- [x] Remove and edit packages from the Builder, with rollback to earlier versions
- [x] Catalog table in the Builder with search, regex builder, selection, bulk remove and CSV/JSON export
- [x] End-to-end test of the real app window (`npm run e2e`): unlock, queue install, Installed tab, edit, remove
- [ ] Keyboard-only and persistence checks of the built app
- [x] Store: select several packages, install as a queue, download only
- [x] Store: Installed and Updates tabs with Update all and local install history
- [ ] Full Cantonese coverage of dynamic messages (static labels are translated)
- [x] Drop helper beside every folder and file path box, with Browse kept (hand-written list, red-then-green test, real drag and drop in e2e, captured)
- [x] Data folders: choose the profile and save folders with checked moves, restart handling, local Git history with search and restore, and an optional private backup (unit tests, real restarts in e2e, captured)
- [x] Scheduled settings: language, theme, motion, sounds, funny levels, dialog emoji, accent and app name by time window, Home Assistant switch or settings address, saved settings untouched (unit tests, 20 e2e checks against a local server, captured)
- [x] Dim sum release code names: each release takes the next unused dish with a published photo from the public catalog, recorded in its notes with a link to the public photo; shown on the About tile, in the changelog viewer and on the website; a release with no resolvable dish ships with its version alone (unit tests, e2e, captured)
- [x] Dim sum surprise: about one launch in ten, a dish from the public dim sum photo catalog (names and published `catalog-v1` photos only, cached with its revision) slides in without taking focus and leaves by itself; skipped on first run, updates, busy dialogs and School mode; the Settings switch slides back on and says it cannot be turned off; name-only card when the photo is unavailable (unit tests, e2e, captured)
- [x] School mode: one switch shared with the other Ding Ding Projects apps through `%LOCALAPPDATA%\DingDing\SharedPresentation\school-mode-v1.json`, picked up live; English and plain messages while on; Cantonese, side-by-side, funny-level and personal wording controls taken out of the page, the palette, menus, notifications and changelog; renamable with the shipped name hidden afterwards; shared PIN or password kept as a salted check value in Windows Credential Manager; honest speed-bump note (unit tests, e2e, captured)
- [x] Quick add: every Settings pointer carries its entry in place, sharing the Settings row's stored key (hand-written list, unit and e2e tests, captured)
- [x] Funny levels: English and Cantonese sliders 1 to 5 with independent resets style every message in voice only, plus a dialog emoji switch (unit and e2e tests, captured)
- [x] Visual builder: file cards with installer detection, argument chips, a Test run with live output and verdict
- [x] Options builder for each installer type (Inno Setup, NSIS, MSI, WiX Burn, InstallShield, Advanced Installer, Squirrel) plus vendor switches
- [x] Docker quick sign-in, assisted catalog creation and a repository picker
- [x] Second destination: encrypted copies of packages and the catalog as release files in a verified private GitHub repository, with install fallback (unit and end-to-end tests against a local stand-in)
- [ ] Second destination verified against the real GitHub service
- [x] Full catalog encryption: password-derived catalog tag that looks like a package tag, no labels or annotations, padded layer sizes, wrong-password detection, migration from the older fixed tag
- [x] Install only: close anything the installer starts when it finishes (all installer types, also when elevated)
- [x] Rich option controls: folder and file browsers with common locations, token editors with on/off toggles and suggestions
- [x] Screenshots: up to 8 per app, metadata removed, encrypted and padded; gallery and viewer in the Store; editing in the Builder and edit dialog
- [x] Add an app from the Store or the Builder catalog; Edit this app and New version from an app's Store page
- [x] Web store builder: pages, 10 block types, drag-and-drop layers, rich inspector, live preview with the real catalog, undo and redo, import and export, templates
- [x] Web store hosting: generated server, Dockerfile and compose file, passcode sign-in, verified downloads, Test it here and Start with Docker with network links
- [x] Accent colour: presets, a colour field with hue slider and hex box, and an animated rainbow with speed, direction (forward, backward, bounce), colour range (full, warm, cool or chosen), colourfulness, brightness and smooth or stepped settings; every colour token follows the accent
- [x] History of accent colour changes in Settings, with Restore and Clear history
- [x] Visual redesign: aurora backdrop, glass surfaces, sliding rail glow, Store hero with counted figures, tilting package cards, Settings tile grid, Builder step markers; design boards generated from the same styles
- [x] Redesign the remaining screens (install result, install queue, dialogs, web store builder, narrow phone layout) to the same visual layer
- [x] Motion: page transitions, ripples, list entrances and real switches, all stopped by Motion off or reduced motion
- [x] Screenshots refreshed in light and dark themes
- [x] Web store started with Docker on a real Docker Desktop install (opt-in e2e step `LOCKBOX_E2E_DOCKER=1`, passed on Docker Engine 29.9.3)
- [x] Screenshots copied to the second destination

## Phase 3: delivery

- [x] `build.bat` and `build-installer.bat`; Squirrel.Windows installer built locally
- [x] Release workflow on GitHub Actions publishing the installer: every push to main publishes a normal release with its own build tag (first one: v0.2.0-build.3)
- [x] Line counts and workflow timing in every release, first seen on v0.2.43; the README Size section and human time estimate are copied from that release
- [x] Installer handles its install, update and uninstall events: Start menu and desktop shortcuts, a `lockbox-store` command on PATH, no window during setup, and removal of both (verified on a fresh Windows 11 virtual machine: docs/evidence/installer-lifecycle-2026-12-07.json)
- [x] Installer verified: the app launches after install on a fresh machine (docs/evidence/self-update-2026-12-07.json)
- [x] Automatic updates built: Settings switch, Check now, Restart to update; each build gets its own version (0.2.<build>)
- [x] Automatic update from one published release to the next: v0.2.12 downloaded and staged v0.2.13 on a fresh machine within a minute (applying it on restart not yet exercised)
- [x] App icon: a white lock on the accent gradient for the window, the executable and the installer
- [ ] App icon: check it on the desktop shortcut and Start menu of an installed copy
- [x] Update coming soon: Settings shows the release build on its way, job by job and step by step, with problems and a console; it never installs anything
- [ ] Update coming soon: watch a real build in the installed app from waiting to published
- [x] Right-click menus: every element has its own menu (right click, Shift+F10, menu key, long press) with a filter field, its own regex builder, live setting controls and the registered shortcuts beside each action
- [ ] Right-click menus: per-element Edit appearance and Lock this element (listed with their reason, not built yet)
- [ ] Filter fields inside drop-down lists
- [x] Changelog viewer: every released version from the real history, commit links checked by build.bat, search with its regex builder, presets, typed dates, calendar, copy and export
- [ ] Changelog viewer: follow the joke-level sliders once they exist
- [x] Rename the app: App name in Settings, every screen and the window title, reset, local Git history of every rename
- [ ] Rename the app: password-protected history manager (search, compare, restore, retention, export)
- [x] Personal wording: JSON file picked in Settings or dropped on the window, validated in full, applied to every shown word, cleared in one action
- [x] Folding search bars, filter rows and the Store statistics, remembered, with a still-on notice and Clear when a folded area still filters
- [x] Info buttons above every Settings control, with explanation, steps, worked example and a sample-only playground
- [x] Info buttons for Store, Builder, notification and changelog controls
- [x] Info buttons inside the wizard, sign-in, create catalog, repository picker, editor and other dialogs
- [x] One shared info button per run-time list (catalog, installed, notifications, repositories, runnable files, install options, argument chips, screenshots, web store lists) and per kind of web store inspector field; toast buttons explained by the notification list guide
- [x] Website on GitHub Pages with guided walkthroughs (live, interaction checked)
- [ ] PDF edition of the documentation
- [ ] Portable documentation companion

## Phase 4: required product features not yet built

The full list, with the state of each item, is in [docs/FEATURE_INVENTORY.md](docs/FEATURE_INVENTORY.md).

- [ ] Installer builder: build Inno Setup, NSIS, WiX MSI, Squirrel.Windows, 7-Zip self-extractor and zip installers from one project, convert existing installers, and prove each output with an install test (blocked on a public way to reuse the shared implementation)

## Web store hosting

- [x] `host.bat`, `host.ps1` and `host.sh` in the store folder: detached mode, live log view, keyboard menu, status, stop and setup
- [x] Update web store keeps the folder's `.env`
- [x] Docker controls: status, restart, stop, logs and remove container
- [x] Your web stores: every generated store with its port, state and links; refused port clashes
- [x] Arrow-key menus and live validation in the store's setup (PowerShell form driven with real keys in a test; the shell form's keys not yet driven by a test)
- [ ] Published container image from the release workflow
- [ ] Host a store on another computer over SSH
- [ ] Tailscale sign-in page beside the store
- [ ] Appliance OS image with VirtualBox, VMware, USB and Raspberry Pi targets
- [ ] AWS hosting behind a load balancer
- [ ] Portable setup wizard for the store
