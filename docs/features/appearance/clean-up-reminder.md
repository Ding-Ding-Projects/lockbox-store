# Clean-up reminder

[Back to Appearance](README.md)

![The clean-up reminder](../../screenshots/clean-reminder-dark.png)

Every few hours a small note asks **"Did you clean the mess yet?"** (Cantonese: 「執咗啲嘢未？」) and always gives the whole reason: *"Your brother's expectations are sky high. Even an atom growing wrong will start a war!"*

## How it behaves

- **At most once every 3 hours.** The first note comes 3 hours after the app is first used; the next one comes no sooner than 3 hours after the last one, whichever button ended it. The time is kept by the app's main process in `reminder.json` in the app's data folder, so a restart or a second window never adds a note. After sleep or a long absence there is at most one note, never a pile.
- **Never in the way.** It is an ordinary note in the toast area at the bottom. It never opens a dialog, never takes keyboard focus and never dims the window. It waits while an install result, a dialog, an install or a queue is running, or a full-screen view is showing, and appears afterwards. It leaves by itself after 30 seconds.
- **Buttons.** **Cleaned**, **Remind me in 3 hours** (the number follows the chosen interval) and **Turn off**. Nothing about anyone is recorded or sent anywhere.
- **Settings.** The **Clean-up reminder** tile has a switch (on by default), an interval (3, 4, 6, 8, 12 or 24 hours; never shorter than 3) and its own **Reset**. Search for "reminder", "clean" or 「執嘢」 to find it. Both settings survive a restart.
- **Motion.** The turning grain in the note stops when Motion is off or Windows reduced motion is on.
- **Languages.** English, Cantonese and both side by side.

## Not available

The app has no quiet hours, do-not-disturb, low-stimulation or school mode yet, so the reminder cannot follow them. When those settings arrive, the reminder must skip itself during quiet hours rather than save itself up.

## Verification

- `test/reminder.test.js` drives a clock across a restart, a second window and a 30-hour sleep and counts exactly one note per interval; it fails if the interval can go below 3 hours, if the reason sentence is missing in either language, or if the note takes focus or becomes a dialog.
- Screens: `docs/screenshots/clean-reminder-*.png`, `phone-reminder-*.png`. Design boards: "Clean-up reminder" on the Settings page and the phone page of the design canvas.
