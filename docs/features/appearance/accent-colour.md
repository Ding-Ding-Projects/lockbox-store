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
| Direction | Forward or Backward | Forward |
| Colourfulness | 20 to 100% | 70% |
| Brightness | -15 to +15 | 0 |
| Change | Smooth, or Stepped (12 steps per lap) | Smooth |

**Reset rainbow** puts these back to their defaults. The strip above the settings shows the colours the rainbow passes through.

With Motion off, or with Windows reduced motion, the rainbow rests on one colour. It is a CSS animation of a single hue value, so it costs no script time.

## Storage and safety

The choice is saved in `settings.json`. The main process accepts only the known fields, a six-digit hex colour and numbers within the ranges above, so an edited settings file cannot inject styles.

## Verification

`test/e2e.js` picks a preset and checks the derived hue, types a colour into the picker, switches to the rainbow and reads the saved settings back. It also checks that Settings and the Store show no stray `null` or `undefined` text.
