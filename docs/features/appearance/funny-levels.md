# Funny levels and dialog emoji

[Back to Appearance](README.md)

Settings has two sliders under **How funny messages are**: one for English and one for Cantonese.
Each runs from 1 (fully serious) to 5 (most playful) and starts at 5. Each has its own reset button,
which puts only that language back to 5. The choice is saved and kept across restarts.

## What the level changes

The level changes the voice of a message, never its facts. A message always names what happened,
what it affects and what the options are, word for word. The level only adds an opening and a
closing in the voice of the message's kind (success, information, warning or error).

| Level | English success example |
| --- | --- |
| 1 | `7-Zip installed.` |
| 2 | `7-Zip installed. Done.` |
| 3 | `Nice. 7-Zip installed.` |
| 4 | `Sorted! 7-Zip installed. Nicely done.` |
| 5 | `Boom, nailed it! 7-Zip installed. Treat yourself to a dumpling.` |

Cantonese has its own set of openings and closings for every kind and level. With the language set
to English + 廣東話, the English level styles the message and the Cantonese level adds its own short
line after it.

It applies to every message, errors and warnings included:

- every notification and corner toast, and the notification centre history;
- the install result screen title (success and failure);
- the "cannot be undone" line of the super confirmation that guards every deletion;
- the confirmation before creating a second destination repository.

The setting says this in its own text, and the first-run guide says it on its language page.

## Dialog emoji

**Show emojis in dialogs and message boxes** is on by default. It adds one emoji beside the title of
each dialog (setup guide 👋, Docker sign-in 🐳, second destination 📦, create catalog 🗂️, repository
picker 📚, test install 🧪, package editor ✏️, changelog 📜). The emoji is drawn with CSS, so it never
appears in buttons, labels or what a screen reader announces. Turning the switch off removes them at
once; the choice is saved.

## Where it lives

- `src/core/voice.js`: the openings and closings, `style()`, `clampLevel()`.
- `src/main.js`: the `funnyEn`, `funnyYue` and `dialogEmoji` settings, clamped and saved.
- `src/renderer/app.js`: `voiceStyle()` used by `notify()`, the result screen and confirmations;
  the sliders, resets and switch.
- `src/renderer/guides-voice.js`: the info-button guides for the five controls.

## Verification

- `test/voice.test.js`: facts kept word for word at every level, kind and language mode; the five
  levels all differ; clamping; English + Cantonese mode.
- `npm run e2e`: moving the English slider changes the sample line and is saved; a level-1 message
  carries only its facts and a level-5 message gains a voice with the same facts; the Cantonese
  reset changes only Cantonese; the emoji switch shows and hides the title emoji and is saved; at a
  narrow window the sliders, resets and switch stay inside their tiles.
- Screenshots: `docs/screenshots/settings-*.png` and `docs/screenshots/phone-settings-*.png`.
