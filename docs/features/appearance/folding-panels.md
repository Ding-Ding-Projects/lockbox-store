# Folding search bars, filters and statistics

[Back to Appearance](README.md)

Every search bar, filter row and statistics panel in Lockbox Store can be folded away to give the
list more room, and opened again with one click or key press.

## Where the toggles are

| Area | Starts | What folds |
| --- | --- | --- |
| Store search | Open | The search box and its pattern builder |
| Catalog at a glance (Store) | Folded | The counts and the artwork beside them |
| Package catalog search | Open | The search box and its pattern builder |
| Settings search | Open | The search box and its pattern builder |
| Repository search | Open | The search box and its pattern builder |
| Notifications | Open | The search, pattern builder and kind filter |
| Changelog | Open | The search, pattern builder, date range and calendar |

Panels that only describe the collection start folded; anything that changes what you see starts
open.

## Behaviour

- Each toggle is a real button with `aria-expanded` and `aria-controls`, and its name says what it
  will do, for example "Hide the search" or "Show Catalog at a glance".
- Your choice for each area is remembered between runs on this computer.
- When a folded area is still narrowing the results (a search word, a kind filter or a date range),
  a notice beside the toggle says so, for example "Still on in the search: “zebra”", with a **Clear**
  button. Clearing returns focus to the toggle.
- Opening a folded search moves focus straight into its box.
- Labels follow the chosen language, including Cantonese.
- The arrow turn animates only while Motion is on; Windows reduced motion stops it.

## Failure modes

- If the browser storage for the app is unavailable or full, fold choices last for the current run
  only. Nothing else is affected.

## Verification

The end-to-end test opens every area, folds and clears an active search, opens a search from the
keyboard, restarts the window to check the choices persist, and switches to Cantonese to check the
labels.
