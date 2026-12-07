# Info buttons and guides

[Back to Appearance](README.md)

Every control in Settings, the Store, the Builder, the notification centre and the changelog has a
small info button directly above it. Pressing it opens an optional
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

Settings guides live in `src/renderer/guides.js`; Store, catalog, notification and changelog
guides live in `src/renderer/guides-views.js`; the Builder's Publish form, the web store builder
and the Store's Update all and Clear history live in `src/renderer/guides-builder.js`. `test/guides.test.js` reads every control in the Settings,
Store and Builder views, the notification centre and every dialog (read whole, nested tags counted) and fails when one has no guide, when a guide is missing a part, or when a
guide's Cantonese is just its English repeated. The end-to-end test fails when a rendered button is
missing or not directly above its control.

Every control written into the page is covered: Settings (including its search box), the Store
(header, unlock form, tabs, sort, refresh, bulk bar, install queue and the package detail buttons
Install, Download only, Edit app and New version), the Builder (tabs, catalog search, add, export,
write access, bulk bar, the whole Publish form and the web store builder toolbar), the notification
centre, the changelog, and every dialog: first-run wizard, Docker sign-in, second destination,
create catalog, repository picker, test install, screenshot viewer, package editor, command palette
and the install result. That is 182 guides, including the web store Host tab buttons (Generate or Update, Test it here, Start with Docker, Check status, Restart, Stop, Watch logs, Remove container, Refresh). Dialog guides live in `src/renderer/guides-dialogs.js`.
A search box and its regular expression button share one guide, and so do a row of related buttons
(argument presets, templates, preview widths, wizard roles). Outside Settings a guide opens as a
full-width section under its row, never inside a label, so clicking the panel cannot change the real
control; inside a dialog it opens inside that dialog. Ten close and cancel buttons deliberately have
no info button and are listed with the reason in `window.GUIDE_EXEMPT`, because a guide would only
repeat their name.

Not built yet: controls repeated on every row of a list (a catalog row's Edit, Download and Remove,
an installed row's Update, a notification's Mark read, a repository's Check, an argument chip's move
and remove buttons, a screenshot's move and remove buttons, toast actions, the web store inspector's fields (block, page, site and the Host tab folder, port, switches and passcode, and Stop test) and the install option
builder's per-option fields). They need one shared guide per kind of row rather than one per row;
see the feature inventory.
