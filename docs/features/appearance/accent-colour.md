# Accent colour, colour picker and rainbow

[Back to Appearance](README.md)

Settings has an **Accent colour** row. The accent is not only the button colour: the whole app (surfaces, outlines, containers, focus rings and selections) is derived from its hue, in light and dark themes.

| Any colour | Rainbow |
| --- | --- |
| ![Colour picker (demonstration data)](../../screenshots/accent-custom-light.png) | ![Rainbow settings in the dark theme (demonstration data)](../../screenshots/accent-rainbow-dark.png) |

## Choosing a colour

- **Presets:** eight swatches. Click one to use it.
- **Any colour:** a colour field (saturation left to right, brightness bottom to top), a hue slider and a hex box. Drag in the field, or focus it and use the arrow keys (Shift for bigger steps). Type a hex value such as `#2f5fb3` and press Enter. A value that is not a colour is refused with a message and the previous colour stays.
- **Rainbow:** the accent travels around the colour wheel.

## Rainbow settings

| Setting | Range | Default |
| --- | --- | --- |
| One lap takes | 2 to 60 seconds | 8 seconds |
| Direction | Forward, Backward, or Bounce (there and back) | Forward |
| Colours | Full rainbow, Warm, Cool, or Choose a range (from hue and to hue, 0 to 360°) | Full rainbow |
| Colourfulness | 20 to 100% | 70% |
| Brightness | -15 to +15 | 0 |
| Change | Smooth, or Stepped (12 steps per lap) | Smooth |

**Reset rainbow** puts these back to their defaults. The strip above the settings shows the colours the rainbow passes through. Forward and Backward start again at the beginning of the range after each lap; Bounce travels back and forth.

With Motion off, or with Windows reduced motion, the rainbow rests on one colour. It is a CSS animation of a single hue value, so it costs no script time.

## History

Every change to the accent goes into **History** under the accent settings, newest first, up to 20 entries. Each entry shows a swatch of the earlier look, what it was (for example "Rainbow · Cool · 6 s" or "Any colour · #c2187a") and when it was replaced, in 24-hour time. **Restore** puts that look back. The look it replaces becomes a new entry, so a restore can itself be undone. Changes made within ten seconds of each other, such as dragging a slider, are kept as one entry holding the look from before the first of them; if those changes end where they started, no entry is kept. **Clear history** removes every entry.

| History in the light theme (demonstration data) | History in the dark theme (demonstration data) |
| --- | --- |
| ![History, light theme](../../screenshots/accent-history-light.png) | ![History, dark theme](../../screenshots/accent-history-dark.png) |

History entries are written only by the main process when the accent changes. The window can ask to clear History but cannot write entries itself, and saved entries are cleaned like the accent itself when the settings file is read.

## Storage and safety

The choice is saved in `settings.json`. Older settings files are filled in with the defaults. The main process accepts only the known fields, a six-digit hex colour and numbers within the ranges above, so an edited settings file cannot inject styles. The colour maths (cleaning, conversions, the rainbow span and the hue at any point of a lap) lives in `src/core/accent.js`, shared by the main process and the window and covered by `test/accent.test.js`, which also covers how History records, merges and caps entries.

## Verification

`test/e2e.js` picks a preset and checks the derived hue, types a colour into the picker, switches to the rainbow, chooses Bounce and Cool, reads the saved settings back, checks that History holds the look from before those changes, chooses Restore and checks that the look returns and the rainbow it replaced is kept. It also checks that Settings and the Store show no stray `null` or `undefined` text.
