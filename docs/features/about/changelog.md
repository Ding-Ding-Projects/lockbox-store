# The changelog viewer

[Back to About and what's new](README.md)

Settings has an **About and what's new** tile with the installed version. Its **What's new** button, the command palette ("What's new") and every right-click menu open the changelog of every released version, plus the next version that is not released yet.

![What's new](../../screenshots/changelog-dark.png)

## Where the entries come from

`scripts/build-changelog.js` reads the real history: every `v*` release tag, its publish date from the GitHub release (or the date of its last commit when the release list cannot be read, which the viewer says), and every commit between one tag and the next. Each entry keeps:

- the full commit SHA, shown as a short link that opens the commit on GitHub;
- the commit subject in English and, when the commit message has one, its Cantonese paragraph;
- a category: Security, Added, Changed, Fixed, Design, or Documentation and proof.

Nothing is invented. A version with no commits says "No recorded changes in this version." The script refuses to write the file if any SHA is missing from the repository, and `build.bat` runs `node scripts/build-changelog.js --check` so a broken link fails the build. The newest commit shows up once the file is regenerated, so each change to the app regenerates it in the same piece of work.

## Searching and filtering

- **Search** over the change notes, versions, categories and SHAs. Plain text is the default; the `.*` button opens the changelog's own regex builder.
- **Date range:** presets (All time, Today, Last 7 days, Last 30 days, This month, Last 3 months, This year), typed dates in the computer's own date format or as `2026-12-07`, and a calendar with month and year jumps that picks a first and last day and marks days that have changes.
- A half-typed date says it is not finished; an impossible date says so; in both cases the typed text is kept and only that bound is ignored. A From date after the To date is reported.
- Search and the date range work together. When nothing matches, the list says "No change matches this search and date range."

![Search with the calendar open](../../screenshots/changelog-calendar-dark.png)

## Calendar keys

Arrow keys move a day or a week, Page Up and Page Down move a month, Home and End jump to the first and last day of the month, Enter picks. Escape closes the calendar first, then the dialog.

## Copy and export

- **Copy** copies the text you selected in the list, or the whole filtered view when nothing is selected.
- **Export Markdown** and **Export text** save the filtered view. The file states the range and the search, and every entry keeps its full commit SHA (Markdown also keeps the link), so a copied changelog stays traceable.

## Language, motion and narrow windows

The viewer follows the language setting: English, Cantonese (from each commit's Cantonese paragraph), or both. Entrances stop when Motion is off or Windows asks for reduced motion. At phone width the dialog fills the window and every button is at least 44 px tall.

![What's new on a narrow window](../../screenshots/phone-changelog-dark.png)

## Not finished yet

- The joke-level sliders do not exist in the app yet, so the changelog cannot follow them. It will once they are built.

## Verification

- `test/changelog.test.js`: categories, typed dates in several locales, presets, search and range together, the empty version, exports with full SHAs and ranges, and that every released tag and commit in the bundled changelog exists.
- `npm run e2e` opens the tile, checks every version and change, the commit links, plain and regex search, the empty state, impossible and half-typed dates, a typed ISO date, the calendar from the keyboard, the presets, Copy on the real clipboard, Cantonese, both languages and Motion off.
