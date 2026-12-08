# Handoff

## State on 2026-12-07

The visual layer covers every screen, the remaining plain controls were redesigned, and the installer now handles its own lifecycle.

### Done and verified

- Visual layer (`design/system/vivid.css`, identical copy in `src/renderer/vivid.css`) on every screen, now including fields, dropdowns, checkboxes, expandable sections, tags, notes and the demonstration banner. See `docs/features/appearance/visual-layer.md`.
- 25 design boards generated from real screen markup by `node scripts/build-vivid-boards.js`; older boards on the canvas page "Earlier design". The private hosted copy of the canvas was republished.
- Installer lifecycle (`src/core/squirrel.js`): on install and update the app creates Start menu and desktop shortcuts and a `lockbox-store` command in the per-user WindowsApps folder, without opening a window; on uninstall it removes them. Verified on a fresh Windows 11 virtual machine: install 0.2.98, update to 0.2.99, uninstall (`docs/evidence/installer-lifecycle-2026-12-07.json`).
- Automatic updates (`src/core/updates.js`): Settings switch, Check now and Restart to update, fed from the GitHub releases. The release workflow now gives every build its own version (`0.2.<run number>`, tag `v0.2.<run number>`); the first one is v0.2.12 from commit f45c327.
- App icon: a white lock on the accent gradient (`design/system/app-icon.svg`, rendered by `scripts/build-app-icon.js` into `src/assets`), used for the window, the executable and the installer. Checked in a packaged build: the executable carries the icon. Board on the canvas page "App icon".
- Clean-up reminder (`src/core/reminder.js`): at most one note every 3 hours, never a dialog, full reason in both languages; Settings switch, interval and reset.
- Notifications: corner toasts (errors and warnings stay), a notification centre under Alerts with search, filters, bulk mark read, export and delete; deletion goes through the new super confirmation panel (`src/renderer/superconfirm.js`). `npm run e2e`: 70 of 70.
- Update coming soon (`src/core/build-watch.js`, `src/renderer/comingsoon.js`): Settings → Builds on the way reads the release build from the public GitHub record and shows every job and step, problems, a console, an estimate and the contents. It never installs. Checked against the live record from Node; watching it in an installed copy is still to do. See `docs/features/store/update-coming-soon.md`.
- Right-click menus and shortcuts (`src/renderer/contextmenu.js`, `src/renderer/menus.js`, `src/renderer/shortcuts.js`): one shortcut table drives every key and every menu; menus open with right click, Shift+F10, the menu key or a long press and start with a filter field plus their own regex builder. Right click on a package no longer installs it; Install is the first row of its menu. Edit appearance and Lock this element are listed as not built. See `docs/features/menus/context-menus.md`. Unit tests 68/68, e2e 107/107.
- Changelog viewer (`scripts/build-changelog.js`, `src/core/changelog.js`, `src/changelog-data.js`, `src/renderer/changelog.js`): Settings, About and what's new. Regenerate the data with `node scripts/build-changelog.js` in every change so the newest commit is listed; `build.bat` fails if a linked commit is missing. See `docs/features/about/changelog.md`.
- App name (`src/core/local-git.js`, `display-name:set` and `display-name:history` in `src/main.js`, `src/renderer/displayname.js`, `named()` in `src/renderer/i18n.js`): renames shown text only; each rename is committed to `userData/history.git` before settings are written. See `docs/features/about/app-name.md`.
- Personal wording (`src/core/vocabulary.js` validates and compiles, `vocabulary:*` and `sound:system` in `src/main.js`, `src/renderer/wording.js` rewrites shown text and keeps the originals, `src/renderer/personalwording.js` is the tile, the drop and the celebration): the file lives only in `userData/personal-wording.json`. Data, exports and copies keep the original words. See `docs/features/appearance/personal-wording.md`.
- Folding panels (`src/renderer/collapse.js`, `window.Fold`): each search, filter row and the Store hero statistics get a toggle and a still-on notice; state is in localStorage `lockbox.folds.v1`. New areas call `Fold.attach`. See `docs/features/appearance/folding-panels.md`.
- Info buttons (`src/renderer/guides.js` holds the Settings guides, `src/renderer/guides-views.js` the Store, catalog, notification centre and changelog guides plus `window.GUIDE_EXEMPT`, `src/renderer/guides-builder.js` the Publish form and web store builder guides, `src/renderer/guides-dialogs.js` every dialog's guides, `src/renderer/guide.js` renders them, `test/guides.test.js` compares the lists with the Settings, Store and Builder views, the notification centre and every dialog): a new control there needs a guide entry or an exemption with a reason, or the unit test fails. Controls built in script only get a button once a guide targets their id (the observer rescans), and the end-to-end test opens a package so the detail buttons are checked. `guide.js` adds `gi-block` when the parent is a block or column flex container (a hidden parent counts as a block), `gi-end` for `push-end` controls, and opens panels after the nearest block ancestor. Run-time lists carry one guide on the list (`src/renderer/guides-lists.js`, plus the web store lists in `src/renderer/guides-webstore.js`); the web store inspector marks each kind of field with `data-gk`, and a guide with `each: true` attaches to every match (keys `id`, `id__2`, ...). A new inspector field kind needs a `data-gk` marker, a guide, and an entry in the hand-written list in `test/guides.test.js`. Playgrounds must stay pure: no `api` calls. See `docs/features/appearance/info-buttons.md`.
- Drop helpers (`src/renderer/path-drop.js`, `window.PathDrop.attach`, `path:check` in `src/main.js`): every folder and file path box has one; add any new path box to `window.PATH_BOXES` or `test/path-drop.test.js` fails. See `docs/features/appearance/path-drop.md`.
- Quick add (`src/renderer/quick-add.js` is the hand-written list, `data-quick-key` inputs and notification actions in `src/renderer/app.js`): a message that points to Settings carries its entry right there. A new message that mentions Settings fails `test/quick-add.test.js` until it is listed or given a reason. See `docs/features/appearance/quick-add.md`.
- Funny levels (`src/core/voice.js`, `voiceStyle()` in `src/renderer/app.js`, guides in `src/renderer/guides-voice.js`): English and Cantonese sliders 1 to 5 (default 5) with their own resets style every notification, the result screen title and confirmations in voice only; the facts stay word for word. Show emojis in dialogs (on by default) adds a CSS emoji beside each dialog title. See `docs/features/appearance/funny-levels.md`.
- Every destructive action goes through the super confirmation.
- Accent colour history in Settings with restore.
- "Install only" no longer hangs when Windows stops answering the process list (WMI): it gives up after 45 seconds, closes nothing and says so in the install output.
- `npm test`: 50 of 50 pass with the one WMI-based test skipped (see below). `npm run e2e`: 59 of 59.
- Screenshots in `docs/screenshots` recaptured in light and dark.

### Not verified yet

- Applying a downloaded update on restart (v0.2.12 downloaded and staged v0.2.13 on a fresh machine, see docs/evidence/self-update-2026-12-07.json; the app launch was verified in the same run).
- The app icon on the desktop shortcut and Start menu of an installed copy.
- After uninstall, the `app-0.2.99` folder was still present 20 seconds later; Squirrel normally removes it once its processes exit. Not re-checked.
- Publishing to and installing from real Docker Hub; the second destination against the real GitHub service; Start with Docker on Docker Desktop; a real vendor installer that needs administrator consent.
- One unit test that counts processes through WMI hung on the development machine because its WMI service stopped answering; every other test passed.
- Feature inventory: see `docs/FEATURE_INVENTORY.md` for the current counts.
- Commit 81308fd contains one wording problem in its message history that can only be removed by rewriting history; that needs the owner's decision.

### Next steps

1. Exercise Restart to update on a fresh machine and check the icon on the installed shortcuts.
2. Run a real publish and install against a Docker Hub repository.
3. Work through `docs/FEATURE_INVENTORY.md`.

## State on 2026-12-06 (earlier)

Version 0.2.0. Store, Builder (publish, catalog management, web store builder), second destination, accent colour and motion are built.

### Done and verified

- Core engine in `src/core`: encryption, tar, registry client, catalog, install, edit, rollback, download-only, screenshots, hidden catalog tag, second destination (`cheap-lfs.js`), web store generator (`webstore.js`) and accent colour maths (`accent.js`).
- `npm test`: 42 tests pass, including a generated web store run end to end against a fake registry and the accent colour maths.
- `npm run e2e`: 58 checks pass in the real app window (hidden): install queue, catalog edit and remove, screenshots, Add an app, accent presets, picker and rainbow saved, no stray `null` text, the web store builder from palette to a running store with sign-in and network links, and the second destination with fallback install. One earlier run timed out at check 20 and the next three runs passed; treat that as an intermittent failure to watch, not as fixed.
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

## Web store hosting

- `src/webstore/host.bat`, `host.ps1` and `host.sh` are templates copied into every generated store by `generateWebStore` in `src/core/webstore.js`; `host.bat` only forwards to `host.ps1`. PowerShell eats a bare `--option` when it binds parameters, so `host.ps1` reads `$args` instead of a `param` block, and native tools write progress to stderr, so it runs with `$ErrorActionPreference = 'Continue'` and checks exit codes.
- Regenerating into a folder that already holds a store keeps its `.env` (values kept, empty ones filled, extra lines preserved).
- The list of generated stores lives in `webstores.json` in the app's user data folder (`readStores`, `recordStore` in `src/main.js`). Docker actions are `webstore:docker-stop`, `docker-restart`, `docker-down`, `status`, `logs`, `logs-stop`, `stores` and `forget`.
- The Host tab refreshes the stores list in the background after an action; a blocking refresh kept Generate disabled for many seconds when Docker was not running.
- Canvas boards are built from `design/system/screens/*.dom.html`: copy fresh `*.dom.html` captures there before `node scripts/build-vivid-boards.js`.

## Dim sum release code names

- Rules in `src/core/codename.js`; the catalog read is shared with the surprise in `src/dimsum-catalog.js`; `scripts/release-code-name.js` runs in `.github/workflows/release.yml` and writes `src/release-code-name.json` (packaged, ignored by Git) and `code-name.md` for the notes.
- The record of used dishes is the hidden `<!-- dim-sum-code-name: id -->` line in each release's notes. Do not edit or remove it from published releases.
- `scripts/build-changelog.js` reads code names back from release notes; `scripts/build-site.js` reads `latest-release.json`, which the website workflow saves. The website also rebuilds when the Release workflow completes.
- Test and capture runs read a stand-in `release-code-name.json` from their throwaway profile; scenes `codename` and `codename-phone` write one.
- Test and capture runs start from an empty throwaway profile (`%TEMP%\lockbox-capture-<pid>`): Windows reuses process ids, and an inherited profile made the end-to-end run fail now and then. Profiles left behind are removed by a later run once they are a day old.

## Dim sum surprise

- Pure rules in `src/core/dimsum.js` (draw, published-only filter, skip rules, names); the main-process side is `src/dimsum.js` (weekly catalog refresh at an exact commit, photo cache in `userData/dimsum`, one decision per launch); the window side is `src/renderer/dimsum.js`, guide in `src/renderer/guides-dimsum.js`.
- E2E runs never fetch (`fetchImpl` rejects under `LOCKBOX_E2E`); the test seeds `userData/dimsum/catalog.json` and a PNG. Capture runs read the real public catalog. `dimsum:test-launch` exists only in isolated runs.
- Never add a dim sum photo or catalog copy to this repository.
- Scenes `dimsum`, `dimsum-nophoto` and `dimsum-phone`.

## School mode

- Pure rules in `src/core/school.js` (record parse and serialise, names, the 70-byte verifier, effective settings, wrong-answer waits); the main-process side is `src/school.js` (watch, locked writes, IPC); Credential Manager access is `src/win-credentials.js` (PowerShell P/Invoke over standard input). The window side is `src/renderer/school.js`, guides in `src/renderer/guides-school.js`.
- Hidden controls carry `data-cap="cantonese|funny|vocabulary"`; while on they are moved into a document fragment (`window.__hiddenStore`), and `$` in `app.js` and `schedules.js` still finds them there. Plain-English twins carry `data-only-school`. Notes, toasts and changelog entries that mention hidden things are filtered with `lockboxSchool.mentionsHidden`.
- Isolated runs (`LOCKBOX_CAPTURE`, `LOCKBOX_E2E`) use `userData/school-test` and a file stand-in vault, never the real record or Credential Manager.
- Scenes `school-off`, `school-dialog`, `school-on` and `school-phone` set a sample PIN 2468 in the throwaway capture profile.

## Schedules

- Rules and checks are pure functions in `src/core/schedule.js` (window rules, precedence, answer checks); the main-process runner is `src/schedules.js` (asks open sources, keeps the last good answer, one alert per failure, sends the overlay); the window side is `src/renderer/schedules.js` and the guides are in `src/renderer/guides-schedules.js`.
- The renderer keeps `state.base` (saved) and `state.overlay` (from schedules); `state.settings` is their merge. Settings controls always show `state.base`.
- Home Assistant tokens live in the protected secrets file under `homeAssistantToken:<origin>`, never in settings.
- Scenes `schedules`, `schedules-phone` and `schedule-editor` seed sample schedules in the throwaway capture profile.

## Data folders

- Main-process logic lives in `src/folders.js` (snapshot worker, folder checks and moves, history, backup) on top of `src/core/data-folders.js` (checks, verified copies, the pointer file and pending moves), `src/core/profile-repo.js` (the ignore file, commits, history, restore), `src/core/profile-remote.js` (GitHub and GitLab sends) and `src/core/gh-device.js` (the device flow). The window side is `src/renderer/folders.js`; guides are in `src/renderer/guides-folders.js`.
- `profile-location.json` in the default user data folder points at the live profile folder. A waiting move is applied synchronously at start, before `app.setPath('userData')` and before the window opens.
- `LOCKBOX_PROFILE_PROBE=1` prints `PROFILE:{json}` and exits; with `LOCKBOX_E2E=1`, `LOCKBOX_PROFILE_HOME` replaces the home folder so tests never touch a real profile. `LOCKBOX_GH_FAKE_CLI` stands in for the GitHub CLI in the end-to-end test.
- Settings writes are queued and written atomically (`queueSettingsWrite`, `writeAtomic` in `src/main.js`). Before this, two settings saves that overlapped could read a half-written file and drop a value.
