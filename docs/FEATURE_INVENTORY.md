# Feature inventory

This project owes the maintainer's full list of required product features. This file tracks every one of them, by identifier, with its real state. Nothing here is marked finished unless it is.

Summary: 134 features. Finished: 23. Partial: 35. Not applicable: 11. Not started: 65.

| Feature | State | Notes |
| --- | --- | --- |
| `job-experience-document-label` | Not applicable | This contract covers job-related apps only. Lockbox Store has no résumé, job or application workflow, so there is no product label to switch. |
| `language` | Partial | English, Cantonese and both side by side for static labels; dynamic messages are English only |
| `funny-emoji` | Finished | Settings, How funny messages are: English and Cantonese sliders 1 to 5, default 5, independent resets, saved; every notification, the result screen title, the super confirmation warning and confirmations are styled in voice only, facts word for word (unit test at every level and kind, e2e level 1 vs 5); disclosed in the setting and the first-run guide; Show emojis in dialogs switch, on by default, adds one CSS emoji beside each dialog title (e2e on and off, saved, narrow-window fit). See `docs/features/appearance/funny-levels.md` |
| `personal-vocabulary` | Finished | Settings, Personal wording: always-visible file picker with no-file, loaded, refused, replace and clear states, in settings search and the command palette; the version-1 file is validated in full (256 KB, depth 8, duplicate and unsafe keys, 160 and 1,000 character limits, control characters) before anything applies; applied to every shown word, later content, tooltips, screen-reader names, native dialogs, Windows notifications and the window title, never to code or paths; kept only in the app data folder, a damaged copy is removed, Clear restores everything; copies, exports and histories keep the original words ([docs](features/appearance/personal-wording.md)). School mode suspends it while on; narration does not exist in this app. |
| `vocabulary-drop-apply` | Finished | Drop one JSON file anywhere on the window: the same checks as Settings, applied at once and kept for the next start; refused drops change nothing and say why; a full-window headline from the file (or "Personal wording applied") for about 3 seconds that never takes input, a still notice for the same time with motion off or reduced motion, a polite screen-reader announcement, Windows tada on success and the default beep on refusal under the sounds switch ([docs](features/appearance/personal-wording.md)). |
| `school-mode` | Finished | Settings, School mode: one switch shared with the other Ding Ding Projects apps through the six-field record in `%LOCALAPPDATA%\DingDing\SharedPresentation\school-mode-v1.json`, watched with a twice-a-second fallback so a change from any app applies at once; a missing record means off, an unreadable one stays on and says so. While on: English, funny level 1, and the language, funny-level and personal wording tiles, the wizard's funny controls, the schedule editor's language and funny fields, their palette and right-click commands, notes and changelog entries that mention them are all taken out (not greyed out); personal wording is suspended and a dropped file is not loaded. Saved choices stay and return when off. Rename uses only the chosen name everywhere afterwards. Turning off needs the shared PIN (4 to 32 digits) or password (8 to 1,024 bytes), kept only as a 70-byte salted PBKDF2-SHA256 check value in Windows Credential Manager (`DingDing.LocalSecurity.v1/org.dingding.shared.school.v1`); waits after five wrong answers. The tile says it is a speed bump and that deleting the record turns it off. Unit tests (record, verifier layout checked against PBKDF2, live change, unreadable and deleted record, stale write) and e2e (on, absent controls, rename, wrong and right answer, outside changes). Known limits: Node cannot take an exclusive Windows lock, so writes rely on the lock file and a revision check; passkeys are not offered; the Credential Manager adapter is exercised by hand, not by automated tests, because tests must not write the real store; School mode suppresses the dim sum surprise and removes its switch; this app has no narration to hide ([docs](features/security/school-mode.md)). |
| `narration` | Not started | |
| `action-sound-effects` | Partial | Success and failure tones with a Settings switch |
| `scheduled-settings` | Finished | Settings, Schedules: rules with a name, on switch, From and Until in 24-hour time (past midnight, same time = all day), optional first and last day, every day or chosen weekdays; each changes language, theme, motion, sounds, both funny levels, dialog emoji, accent colour or app name, each with Keep. Sources: chosen here, a Home Assistant binary_sensor or input_boolean (token encrypted per address, read-only, Forget), or a JSON settings address (https or this computer only, 8 s, 64 KB, no redirect, fixed allowlist, one bad value refuses the answer). Saved settings never change; Settings shows them while the overlay applies. Lower rule wins; reorder, switch off, remove with super confirmation; live status and next change; last good answer kept, refused token stops; one alert per failure; only open windows asked, Check sources now asks all; every control has an info guide. Unit tests and 20 e2e checks against a local server; captured ([docs](features/schedules/scheduled-settings.md)). |
| `display-name` | Partial | Settings, App name renames the app on every screen and the window title, in English and Cantonese, with reset to the shipped name, a 60-character limit and the installed identity unchanged; every rename is committed to a local Git history first and listed newest first ([docs](features/about/app-name.md)). Missing: the password-protected history manager (search, compare, restore, retention, export). |
| `adhd-modes` | Not started | |
| `dim-sum` | Finished | About one launch in ten (fresh draw in the main process, at most once per launch), a dim sum dish from the public catalog slides in at the bottom left with its photo, its English and Chinese names in the order the language mode sets, and alt text in the active language. A polite status note: never takes focus, never covers a dialog, leaves by itself after 12 seconds (kept while hovered or focused), close button; skipped on the first run, while an update is applied, while a dialog or install is busy, and in School mode; slides in only with Motion on and reduced motion off. Settings carries the troll switch: turning it off slides it back on, says "Nice try. Dim sum surprise cannot be turned off." through a live region and a toast, and nothing is ever stored as off. The app never had a real off switch, so no preference migration is needed. The app has no quiet hours or do-not-disturb setting to follow. Unit tests (draw rate, skip rules) and e2e (names, photo, alt text, no focus, leaves by itself, troll switch, School mode); captured ([docs](features/appearance/dim-sum-surprise.md)). |
| `dim-sum-photo-source` | Finished | No dim sum image or catalog copy is tracked in this repository. Names and photos come only from `Ding-Ding-Projects/dim-sum-photos`: `catalog/index.json` read at an exact commit, filtered to dishes whose image is a published `catalog-v1*` release asset, cached in the app's data folder with the source URL and revision, refreshed at most weekly, at most eight photos kept, each checked as a real PNG under 12 MB. A missing photo shows the name alone with an unavailable note (captured); no catalog means no surprise. Unit tests cover the published-only filter, revision recording and the unavailable paths ([docs](features/appearance/dim-sum-surprise.md)). |
| `material-design` | Partial | Material 3 inspired tokens, shapes and states; not audited against the full specification |
| `workflow-navigation` | Partial | Navigation rail with Store, Builder and Settings workspaces |
| `motion` | Partial | Page transitions, ripples, entry and stagger, progress and result animations, spring switches; motion switch and system reduced motion stop them; no per-element motion editor |
| `live-charts` | Not started | |
| `clean-mess-reminder` | Partial | Every 3 hours at most (longer choices), never blocking, full reason in English and Cantonese, Cleaned, Remind me later and Turn off, Settings switch, interval and reset; clock-driven test. While School mode is on it is English at funny level 1. Quiet hours and low stimulation do not exist in the app yet, so they cannot be obeyed |
| `update-coming-soon` | Partial | Settings → Builds on the way: the release build on its way from the public build record, with every job and step (chip, time, bar), a whole-run bar, live counts, a labelled estimate, problems newest first with the first one leading, a console with search, regex builder, copy and jump to first problem, and what the build contains. All the states, never installs anything. See docs/features/store/update-coming-soon.md. The full log needs a GitHub CLI sign-in and appears once a job finishes. Watching a real build in the installed app has not been done yet. |
| `appearance-editor` | Not started | |
| `color-picker` | Partial | Accent colour: presets, a colour field with hue slider and hex box, and an animated rainbow with speed, direction (including bounce), colour range (full, warm, cool or chosen), colourfulness, brightness, smooth or stepped, and reset; History of every accent change with Restore and Clear. Not yet: eyedropper, saved colours, other colour formats |
| `logo-customization` | Not started | |
| `overlay-panels` | Not started | |
| `collapse-filters` | Finished | Every search bar (Store, package catalog, Settings, repository picker) and filter row (notifications, changelog) has a fold toggle with aria-expanded and aria-controls, plus the Store's Catalog at a glance statistics, which start folded; choices persist; a folded area that still narrows results shows a still-on notice with Clear; labels in English and Cantonese; arrow motion stops with Motion off or reduced motion ([docs](features/appearance/folding-panels.md)). |
| `accessibility-sizing` | Partial | Keyboard focus, labels, skip link, 48 px targets in navigation, 360 px layout; not audited |
| `functional-ui` | Partial | Empty catalog, no match, locked and error states are real; not every state is covered |
| `onboarding-wizard` | Partial | Three-step first-run guide with Back, Next and Skip; does not save partial progress |
| `extension-support` | Not started | |
| `tabs` | Partial | Builder has Publish and Catalog tabs; Store has All, Installed and Updates tabs with arrow-key navigation. No per-repository workspace tabs, New tab catalog or tab management yet |
| `regex-search` | Partial | Plain text and regex modes with flags, tokens and validation on the Store and Settings searches; far short of a full regex workbench |
| `command-palette` | Partial | Ctrl+Shift+F palette with navigation, lock, refresh, theme, motion and language commands |
| `context-menus` | Partial | Every element has its own right-click, Shift+F10, menu key and long-press menu with a filter field, its own regex builder, live setting controls and app-wide rows ([docs](features/menus/context-menus.md)). Missing: per-element Edit appearance and Lock this element (listed with their reason, not built). |
| `menu-shortcuts` | Partial | One registered shortcut table; menus show only active bindings, announced through aria-keyshortcuts, checked by test/shortcuts.test.js. Missing: filter fields inside drop-down lists. |
| `rich-controls` | Not started | |
| `guided-forms` | Partial | Builder is a four-step guided form with presets and validation |
| `info-icon-guidance` | Finished | Every control written into the page has an info button directly above it that opens an explanation, steps, a worked example and a sample-only playground (keyboard, focus return, 44 px targets, Cantonese): Settings including its search, the Store including the package detail buttons, the Builder (Publish form, catalog, web store builder), the notification centre, the changelog and every dialog (wizard, Docker sign-in, second destination, create catalog, repository picker, test, screenshot viewer, package editor, command palette, install result, and the data folder dialogs. 278 guides, including the web store Host tab buttons, one shared guide per run-time list (catalog, installed, notifications, repositories, runnable files, detected installer, install options, argument chips, screenshots, web store pages, blocks, palette, stores and FAQ questions) and one shared guide per kind of web store inspector field; ten close and cancel buttons exempted with the reason listed, and toast buttons explained by the notification list guide because a toast leaves before a panel could be read. Checked by a hand-written coverage test that reads each area whole and was watched failing, and by end-to-end checks ([docs](features/appearance/info-buttons.md)). |
| `settings-explanations` | Partial | Every setting has a one-line explanation |
| `settings-quick-add` | Finished | Every message that points to Settings carries its entry right there: the first-run guide has both funny-level sliders, and the "turned off" notes for the clean-up reminder and the second destination have Turn back on. Each writes the same stored key as its Settings row and confirms without blocking; no pointer asks for a secret. Hand-written list in src/renderer/quick-add.js with a red-then-green test (missing pointer, wrong key) and e2e checks. See `docs/features/appearance/quick-add.md` |
| `data-folder-choice` | Finished | Settings, Data folders: profile and save folder rows with Browse, drop helper, default shown with its variable, reset and remove-old; every check before anything moves; move, copy or start fresh with progress and byte-for-byte verification; profile moves apply at restart with history checked at the new place; unreachable folder reported at start; both folders are local Git repositories with a managed ignore file and background commits; history with search, regex builder and restore; optional private-by-default GitHub backup through the device flow, or a LAN GitLab recommended when the sign-in file is present; the sign-in file is never sent by default; sync state read back ([docs](features/data/data-folders.md)). |
| `path-drop-helper` | Finished | A drop helper beside every folder and file path box (installer folder, command to run, work folder, web store folder, install option folder, transform and log boxes), with Browse kept and added to the work folder; one item of the right kind and extension, checked in the main process, else refused with the reason and the box unchanged; idle, over, accepted and refused states in words; the window-wide wording drop never sees a helper drop. Hand-written list with a red-then-green test; e2e real drag and drop with real paths. No game launcher here, so no game-folder onboarding. See `docs/features/appearance/path-drop.md` |
| `blank-editors` | Not started | |
| `super-confirmation` | Finished | Anchored two-key and slider panel on every destructive action (package removal, clear install history, forget secrets, reset settings, clear accent history, delete notifications) with Emergency exit, Escape, focus return, motion and Cantonese; checked end to end including real keyboard input |
| `element-locks` | Not started | |
| `support-tickets` | Not started | |
| `unlock-ladder` | Not started | |
| `authenticator` | Not started | |
| `qr-pairing` | Not started | |
| `honest-monetization` | Not started | |
| `first-account-owner` | Not applicable | No accounts: the app has no server and no sign-in of its own. |
| `local-history` | Partial | Local install history (time, duration, exit code, failures) with Clear history; catalog keeps 20 earlier versions with rollback. No general undo history |
| `exports` | Partial | Package list exports to CSV and JSON; no other export formats yet |
| `bulk-actions` | Partial | Store: select several packages to install as a queue or download only; Builder catalog: select and remove several. No bulk edit |
| `changelog` | Partial | Settings, About and what's new opens every released version from the real tag and commit history, each entry linked to its full commit SHA (checked by build.bat), with search and its own regex builder, presets, typed dates and a calendar, copy and Markdown or text export ([docs](features/about/changelog.md)). Missing: following the joke-level sliders, which are not built yet. |
| `offline-docs` | Not started | |
| `rendered-provider-text` | Not started | |
| `notifications` | Finished | Bottom-right corner toasts, errors and warnings stay until dismissed, 40 px dismiss buttons, actions; notification centre with search and regex builder, filters, select every match, invert, mark read, export CSV and JSON of the current view, delete behind super confirmation; checked end to end |
| `dockview-workspace` | Not started | |
| `rich-text-editor` | Not started | |
| `file-converter` | Not started | |
| `base64-tools` | Not started | |
| `quicktype-studio` | Not started | |
| `remote-quick-pack` | Not started | Packing on a hosted Windows build machine through an encrypted temporary repository. It extends Quick pack, which belongs to `virtual-disk-manager` (not started), so it follows that feature |
| `virtual-disk-manager` | Not started | |
| `test-vm-manager` | Not started | |
| `minecraft-server-manager` | Not started | |
| `minecraft-whitelist-approval` | Not started | |
| `minecraft-world-generator` | Not started | |
| `ollama-suite` | Not started | |
| `external-editor` | Not started | |
| `download-handoff` | Not started | |
| `forge-publishing` | Not started | |
| `progress-recovery` | Not started | |
| `drawesome-drawing` | Not started | |
| `completeness-parity` | Not started | |
| `front-provenance` | Not started | |
| `product-evidence` | Not started | |
| `screen-recording` | Not started | |
| `design-reference-parity` | Not started | |
| `design-folder` | Partial | Design canvas boards and the visual layer source live in design/ and are committed with the code |
| `layout-clipping-matrix` | Not started | |
| `public-screenshot-gallery` | Not started | |
| `landing-site` | Partial | Website with walkthrough, command helper and article search, deployed by the Website workflow; not checked against every website requirement |
| `mobile-site` | Not started | |
| `installer-download-button` | Partial | The website links the latest release download; not checked against the full requirement |
| `feature-articles` | Not started | |
| `vendored-fonts` | Not started | |
| `shared-link-embed` | Not started | |
| `homepage-link` | Finished | The repository About homepage points at https://ding-ding-projects.github.io/lockbox-store/ |
| `vocabulary-unlock-boundary` | Not started | |
| `private-website-app` | Not started | |
| `website-pdf-edition` | Not started | |
| `status-hub` | Not started | |
| `discord-status-bridge` | Not applicable | Part of the Status Hub product only. Lockbox Store is not the Status Hub. |
| `panic-webhooks` | Not applicable | Part of the Status Hub product only. Lockbox Store is not the Status Hub. |
| `tidbyt-displays` | Not applicable | Part of the Status Hub product only, and the duty is suspended. Lockbox Store is not the Status Hub. |
| `build-entrypoints` | Partial | build.bat and build-installer.bat exist and fetch Node.js through Chocolatey; no dedicated build window yet |
| `fresh-build-run-command` | Not started | |
| `interactive-setup` | Partial | The generated web store's `host.bat` and `host.sh` ask only for missing settings in an arrow-key form (Up and Down, j and k, Tab; Enter edits; Esc writes nothing) with a live check on every row and on every key while editing, stars for secrets, a generated passcode and session secret, and Save refused until every check passes; plain line-by-line questions with the same checks when the terminal is small or dumb or `LOCKBOX_PLAIN_SETUP=1`; an environment-variable path without a console; `--validate NAME VALUE` ([docs](features/builder/web-store.md#hostbat-in-the-store-folder)). The PowerShell form is driven with real keys in a hidden console by `test/host-setup.test.js`, and both scripts give the same verdicts; the `host.sh` form's key handling has not been driven by a test (no terminal emulator on this computer). Missing: the app itself still asks for its own settings in its first-run wizard rather than a terminal command. |
| `dependency-fetcher` | Not started | |
| `bundled-dependencies` | Not started | |
| `squirrel-installer` | Partial | Squirrel.Windows installer; install, update and uninstall events handled; install, launch, update and uninstall verified on a fresh Windows 11 virtual machine (docs/evidence). Not signed |
| `install-on-path` | Partial | The installer adds a lockbox-store command in the per-user WindowsApps folder, and uninstall removes it |
| `local-installer-release` | Not started | |
| `self-signing` | Not started | |
| `auto-updates` | Partial | Automatic updates from GitHub releases with a Settings switch, Check now and Restart to update. Verified on a fresh machine with the published v0.2.19 installer: it downloaded and staged v0.2.22 by itself within 150 s, and reopening the app ran v0.2.22 (docs/evidence/release-lifecycle-v0.2.19-2026-12-07.json) |
| `app-icon` | Partial | Lock icon from design/system/app-icon.svg on the window, the executable and the installer; not yet seen on an installed copy |
| `installer-builder` | Not started | A full visual installer builder (Inno Setup, NSIS, WiX MSI, Squirrel.Windows, 7-Zip self-extractor, zip) with converters and install tests. The shared implementation lives in a private repository and cannot be copied into this public one; it needs a public package or release to reuse, or its own public implementation |
| `release-workflow` | Partial | Every push to main builds the installer and publishes a normal release with its own tag |
| `release-timing` | Finished | After publishing, the release workflow adds Workflow started, Workflow completed (UTC) and Workflow duration (HH:mm:ss), from the first job's start in the run record to the end of publication; missing timestamps are reported, never guessed. Unit tests ([docs](features/about/release-facts.md)). Seen on v0.2.43: started 01:07:14Z, completed 01:09:44Z, duration 00:02:30, matching the run record (job start 01:07:14Z, publish step 01:09:32Z to 01:09:46Z). |
| `release-line-counts` | Finished | The release workflow runs `node scripts/count-lines.js` over the released commit and puts the table in the notes: source, tests, styles and markup, scripts, config and docs with lines and non-blank lines, the lockfile, generated files and evidence records held out of the project total but shown, a grand total, agent and person attribution per surviving line with git blame (the counter stops if blame and line totals differ), and a labelled human time estimate. Unit tests ([docs](features/about/release-facts.md)). Seen on v0.2.43 (project 28,453 lines, grand 191,184, attribution totals equal to line totals); the README Size section is copied from that release. |
| `release-dim-sum-photo` | Finished | Each release's notes link the dish's original photo in the public dim sum photo catalog (published `catalog-v1` assets only), with its exact English and Chinese names and alt text naming the dish, and record the dish id in a hidden marker so no code name is reused. No photo is attached to a release, tracked here, or kept as a second catalog. When no unused dish can be resolved (catalog unreadable or used up) the release is published on time with its version alone and its notes say why. Unit tests cover published-only choice, never-reuse (watched failing), read-back and the unavailable path ([docs](features/about/code-names.md)). |
| `dim-sum-code-names` | Finished | The release workflow picks the next unused dish in catalog order from the public catalog's published photos, using `name.en` and `name.zhHant` exactly, and packages it into the build; the release notes record it. Shown in the release notes, the About tile (code name and See the dish link to the public photo; local builds say they have none), the changelog viewer (each version with a code name) and the website's latest release section (photo from the public catalog with alt text), which is rebuilt after each release. Names are never styled by the funny level; Cantonese mode reads the Chinese name first. Releases before this change have none and are left as they are. Unit and e2e tests; captured ([docs](features/about/code-names.md)). v0.2.42 was the first release to carry one (Classic Har Gow · 蝦餃), and the website showed it after the rebuild. |
| `ci-bootstrap` | Not started | |
| `runner-selection` | Not started | |
| `encrypted-public-builder` | Not applicable | Applies to private repositories only. This repository is public and builds on its own public workflow. |
| `tabbed-readme` | Not started | |
| `human-time-estimate` | Finished | README Size section: a labelled estimate range (766 to 1,532 working hours) with its inputs, rates and arithmetic, from the same counter run as the v0.2.43 line count, excluding generated files, the lockfile and evidence records; every release's notes carry the same estimate. |
| `sanitized-instruction-copy` | Not started | |
| `agents-md-vocabulary-block` | Finished | AGENTS.md carries the standard block |
| `vocabulary-hash-lock` | Not started | |
| `roadmap-checklist` | Finished | ROADMAP.md is a checklist, ticked only for verified work |
| `feature-docs` | Partial | One folder per category under docs/features, each with an index; not every feature has its own article yet |
| `postman-collections` | Not started | |
| `wiki-website-sync` | Not started | |
| `handoff-record` | Partial | HANDOFF.md is kept current; GitHub issue handoff sections not kept |
| `closeout-prompt` | Finished | CLOSEOUT_PROMPT.md is rewritten at the end of each working session |
| `discussion-records` | Not started | |
| `project-board` | Not started | |
| `operational-skill` | Not started | |
| `readme-prompt-banner` | Not applicable | Applies only to the maintainer's private instructions repository, not to products. |
| `uh-single-file-editions` | Not applicable | Applies only to the maintainer's private instructions repository, not to products. |
| `project-profile` | Not applicable | Applies only to the maintainer's private instructions repository, not to products. |
| `roblox-model-catalogue` | Not applicable | Applies to Roblox games only. Lockbox Store is a Windows desktop app. |
| `roblox-visual-realism` | Not applicable | Applies to Roblox games only. Lockbox Store is a Windows desktop app. |
