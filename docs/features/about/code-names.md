# Dim sum release code names

[Back to About and what's new](README.md)

![The About tile with its code name](../../screenshots/codename-dark.png)

Every released build carries a dim sum code name beside its version, for example **Classic Har Gow · 蝦餃**. The version number stays the way a build is identified; the code name is a label next to it.

## How a code name is chosen

- The release workflow runs `scripts/release-code-name.js` before it builds the installer.
- It reads the public [dim sum photo catalog](https://github.com/Ding-Ding-Projects/dim-sum-photos) (`catalog/index.json` at its newest commit) and keeps only dishes whose photo is a published asset of a `catalog-v1` release.
- It reads the notes of every earlier release of this app and skips every dish they already used, then takes the next dish in catalog order. A code name is never chosen as a favourite and never reused.
- The names are the catalog's own `name.en` and `name.zhHant`, exactly as written there.

## Where the choice is recorded

Each release's notes carry the code name, a link to the dish's public photo (with alternative text naming the dish), and one hidden marker line such as `<!-- dim-sum-code-name: hk-dish-0001 -->`. The releases themselves are the record of which release took which dish, so the mapping can be audited from the release list. No photo is attached to a release and none is stored in this repository.

## Where it is shown

- **Release notes** on GitHub.
- **About and what's new** in Settings: the code name of the running build and a **See the dish** link that opens the public photo in the browser. A build made on this computer says it has no code name.
- **The changelog viewer**: each released version that has a code name shows it under its date, with the same link.
- **The website**: the latest release section shows the code name and the dish's public photo. The website is rebuilt after each release so it stays current.

The names are never changed by the funny level or the language mode. In Cantonese mode the Chinese name is read first.

## When no dish can be chosen

If the catalog cannot be read, or every dish with a published photo has been used, the release is still published on time with its version alone, and its notes say why it has no code name. Releases from before code names were added have none.

## Verification

- `test/codename.test.js` checks catalog order, that a used dish is never chosen again (watched failing when the check was removed), that unpublished dishes are skipped, that the notes read back exactly, that an unreachable catalog gives a release without a code name, and the website section.
- The end-to-end suite checks the About tile with a code name, ignores a record that does not point at the public catalog, and shows the no-code-name note for a local build.
- Screens: `docs/screenshots/codename-*.png`. Design boards: "Release code name" on the About page and the phone page of the design canvas.
