# Info buttons and guides

[Back to Appearance](README.md)

Every control in Settings has a small info button directly above it. Pressing it opens an optional
panel beneath the control with:

- what the control does, in plain words;
- the steps to use it;
- a worked example: what to try and what you should see;
- a playground that runs on sample values only.

The playground never reads or changes your real settings, files, names or secrets. It uses the same
rules as the real control where there are rules to show: the wording playground runs the real
wording-file checker on a sample file, the App name playground applies the same 60-character limit,
and the work-folder playground checks for a full path. Reset sample puts the sample back; closing
the panel throws it away, and reopening starts from the example again.

## Using it

- Click the info button, or focus it and press Space or Enter.
- Only one guide is open at a time; opening another closes the first.
- Escape or the close button closes the panel and puts focus back on the info button.
- The button's name says which control it explains, for example "About Language". Buttons and open
  panels follow the language setting, including Cantonese.
- Each button has a 44 by 44 pixel target. On narrow windows the panel opens in the page flow under
  its control.
- A control that is hidden (such as Restart to update before an update is ready) hides its info
  button too.

## Coverage

The list of guides lives in `src/renderer/guides.js`. `test/guides.test.js` reads every control
in the Settings page and fails when one has no guide, when a guide is missing a part, or when a
guide's Cantonese is just its English repeated. The end-to-end test fails when a rendered button is
missing or not directly above its control.

Settings is covered in full. Info buttons for the Store, Builder, dialogs, notifications and
changelog controls are not built yet; see the feature inventory.
