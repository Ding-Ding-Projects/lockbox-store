# Lockbox Store design boards

This folder holds the design boards for the Lockbox Store desktop app, built in parallel in
`src/renderer/`. The boards are the reference for layout, states, tokens and motion. The app must
look like a working tool (dense and task centred), never like a landing page.

## Files

- `canvas.json`: the canvas index. One feature category per page: Store, Install, Builder,
  Settings, Onboarding, Narrow phone. Every board has a sticky note beside it on the same page.
  The canvas opens on Store.
- `*.dc.html`: eleven boards in the Design Component format. They load their runtime from
  `support.js`, which the design tool supplies and which is not stored here.
- `frames/`: reserved for rendered frames. None are rendered yet (see `frames/README.md`).

## Boards

| Board | Page | Size | Shows |
|---|---|---|---|
| `Store.dc.html` | Store | 1440 x 1000 | Rail, catalog bar (unlocked), search with regex builder button, filter chips, package grid, detail panel with install command and Install |
| `StoreStates.dc.html` | Store | 1440 x 1000 | Wrong catalog password, empty catalog, registry unreachable, no regex match |
| `InstallProgress.dc.html` | Install | 1440 x 900 | Download, Verify and decrypt, Extract, Run installer, Clean up, with live output |
| `InstallSuccess.dc.html` | Install | 1440 x 900 | Celebration takeover: name, exit code, time taken, finish time |
| `InstallFailure.dc.html` | Install | 1440 x 900 | Alarm takeover that stays until dismissed: command, exit code, last output, recovery actions |
| `Builder.dc.html` | Builder | 1440 x 1440 | Installer folder and file tree, command and presets, administrator toggle, exit codes, details, registry target, catalog password |
| `BuilderPublish.dc.html` | Builder | 1440 x 1000 | Pack, Encrypt, Upload layer, Upload manifest, Update catalog; packages table |
| `Settings.dc.html` | Settings | 1440 x 900 | Language mode, theme, motion, remember password, cache folder, keep installers |
| `Onboarding.dc.html` | Onboarding | 1440 x 900 | First-run wizard on the Unlock step, with the other two steps summarised |
| `PhoneStore.dc.html` | Narrow phone | 360 x 1500 | Store with bottom navigation and the detail as a bottom sheet |
| `PhoneBuilder.dc.html` | Narrow phone | 360 x 1700 | Builder stacked, secondary sections in the overflow menu |

## Tweaks

Every board carries the same three, with the same defaults:

- `accent` (colour, default `#2f5fb3`): the seed colour. Primary, containers, switches and
  progress bars derive from it in light and dark.
- `motion` (boolean, default on): off stills every animation and transition on the board.
- `dark` (boolean, default off): the dark scheme.

## Tokens

- Colour: seed-derived tonal roles (`--primary`, `--primary-container`, `--secondary-container`),
  five surface levels (`--surface` to `--surface-4`), and status roles: ok (green), err (red),
  warn (amber, used for the administrator chip and password warnings).
- Shape: 8, 12, 16, 24 and 28 px radii; pill buttons, chips with 8 px corners, cards at 24 px,
  the detail panel and takeovers at 28 px.
- Type: system stack `"Segoe UI Variable Text", "Segoe UI", Roboto, "Noto Sans HK",
  "Microsoft JhengHei", system-ui`; monospace `"Cascadia Mono", Consolas`. No remote fonts,
  no CDN, no external assets. Icons are inline SVG.
- Motion: durations 150, 300 and 500 ms; standard, emphasized and spring easing curves.

## Motion

Normal motion: cards, package tiles, install stages and table rows rise in with a stagger;
buttons press with a spring; switches spring between positions; segmented buttons pop their tick;
the connected dot pulses.
Dramatic motion where it carries meaning: the running progress bar shimmers and its stage icon
spins; finished stage ticks pop in; the success takeover bursts confetti and rings around the
tick; the failure takeover header pulses red and its icon shakes once; a wrong password shakes
the field once; the phone detail sheet slides up and the overflow menu pops from its button.
Reduced motion (the system setting) and the `motion` Tweak both stop all of it; the end state
shows at once.

## What the implementation should match

- Navigation rail with Store, Builder and Settings; lock state shown at the bottom of the rail.
- The search box always has the regex builder button directly beside it, with a match count.
- Install stages, their order, the bytes and the 24-hour times, and the exact command shown
  before and during the install.
- Success takeover leaves by itself; failure takeover never does.
- One catalog password for the whole catalog, with the cannot-be-recovered warning in Builder.
- Bilingual labels follow the language mode setting (English, Cantonese, or both).
- At 360 px nothing is removed: the rail becomes a bottom bar, side panels become bottom sheets,
  secondary Builder sections move into the overflow menu.

## Open items

- The regex builder dialog, the remove-package confirmation and the edit-package form are not
  drawn yet.
- Download and decrypt failure variants, the administrator permission wait state and a
  restart-needed (3010) success variant are not drawn yet.
- Settings search is not drawn yet.
- The design tool itself has not opened these boards yet, and no frames are rendered.

## Catalog management and downloads (second pass)

Six boards were added by `scripts/design/make-boards.js`, which reuses the shared board stylesheet so tokens, Tweaks (accent, motion, dark) and the reduced-motion rule stay identical. Each board has a sticky note beside it on its category page.

| Board | Page | Built in the app |
| --- | --- | --- |
| `BuilderCatalog.dc.html` | builder | Catalog tab: search with regex builder, selection, bulk remove, row actions, export |
| `BuilderEdit.dc.html` | builder | Edit dialog with install command override and rollback |
| `BuilderRemove.dc.html` | builder | Named remove confirmation |
| `StoreDownloads.dc.html` | store | Selection bar, Install selected, Download only, queue panel |
| `StoreInstalled.dc.html` | store | Installed tab, Update all, install history |
| `PhoneCatalog.dc.html` | phone | Catalog rows become cards at narrow width; all actions stay reachable |

Differences between board and build: the board's Activity tab is not built; the phone board shows an overflow menu, while the build shows the row actions inline on each card.
