# Quick add beside every Settings pointer

[Back to Appearance](README.md)

When the app tells you to set or turn on something in Settings, the control is right there in the
same message. You never have to leave what you are doing, find Settings and come back.

| Where the pointer appears | What it asks for | Quick entry beside it | Stored setting (same as the Settings row) |
| --- | --- | --- | --- |
| First-run guide, last page | Choose how funny messages are | English level and Cantonese level sliders | `funnyEn`, `funnyYue` (Settings, How funny messages are) |
| Note after turning the clean-up reminder off | Turn it back on | **Turn back on** button in the note | `cleanReminder` (Settings, Clean-up reminder) |
| Note after saving the second destination as off | Turn it back on | **Turn back on** button in the note | `lfsEnabled` (Settings, Second destination) |

Each quick entry writes the same stored value as its Settings row, so the two always agree: move
the guide's slider and the Settings slider moves too. A short note confirms the save. It never
blocks: the guide, the note and the rest of the app stay usable.

No pointer in this app asks for a secret, so no quick entry needs one. If one ever does, the quick
entry must store it encrypted and show it masked, the same as the Settings row.

## The hand-written list

`src/renderer/quick-add.js` lists every pointer: the message, where it appears, its quick entry,
the stored key and the Settings row. `test/quick-add.test.js` reads every message in
`src/renderer/i18n.js`. Any message that mentions Settings has to be on the list, or on a short list
of messages that ask for nothing (each with its reason). The test also checks that each quick entry
exists, writes one of its listed keys, and that the Settings row writes the same key.

The test was seen to fail with a pointer removed from the list and with a quick entry pointing at
the wrong key, then to pass once restored.

## Verification

- `test/quick-add.test.js`: list complete, wording says the entry is here, one stored key shared.
- `npm run e2e`: the guide's Cantonese slider saves `funnyYue`, moves the Settings slider and
  confirms; turning the reminder off shows **Turn back on**, which turns the Settings switch back on.
  The second-destination action is covered by the unit test only, because the end-to-end run has no
  GitHub sign-in to save that setting through.
- Screenshots: `docs/screenshots/wizard-done-*.png`, `docs/screenshots/phone-wizard-done-*.png`.
