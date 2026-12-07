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
create catalog, repository picker, test install, screenshot viewer, package editor, command palette,
the install result, and the data folder dialogs (move a folder, folder history, back up, folder not
found). That is 278 guides, including every control in the Schedules tile and the schedule editor, including the drop helpers beside every path box and the work folder Browse button, the funny-level sliders (in Settings and as quick entries in the first-run guide), their resets and the dialog emoji switch, and the web store Host tab buttons (Generate or Update, Test it here, Start with Docker, Check status, Restart, Stop, Watch logs, Remove container, Refresh). Dialog guides live in `src/renderer/guides-dialogs.js`.
A search box and its regular expression button share one guide, and so do a row of related buttons
(argument presets, templates, preview widths, wizard roles). Outside Settings a guide opens as a
full-width section under its row, never inside a label, so clicking the panel cannot change the real
control; inside a dialog it opens inside that dialog. Ten close and cancel buttons deliberately have
no info button and are listed with the reason in `window.GUIDE_EXEMPT`, because a guide would only
repeat their name.

## Controls built at run time

Two kinds of shared guide cover the controls that scripts build after the page loads.

**One guide per list.** A list whose rows all carry the same buttons gets one info button on the
list itself, and its guide explains every button a row has. This keeps a long list from growing an
info button on every row. Lists covered (`src/renderer/guides-lists.js` and
`src/renderer/guides-webstore.js`):

| List | Row buttons it explains |
| --- | --- |
| Catalog table | Edit, New version, Download, Remove, row tick boxes |
| Installed table | Update, Reinstall |
| Notification list | Mark read, row tick boxes, and the same message's toast buttons |
| Repository list | Pick, Check |
| Runnable files | Each file (arrow keys move the choice) |
| Detected installer | Use suggested, alternative arguments |
| Install options | Every option field and quick-pick chip |
| Argument chips | Move left, move right, remove |
| Screenshots (Publish and editor) | View, caption, move earlier or later, remove, add |
| Web store pages, blocks and palette | Open a page; select, hide, move or drag a block; add a block |
| Your web stores | Open, Copy, Work on this one, Forget |
| FAQ questions | Question, answer, Move up, Remove, Add a question |

**One guide per kind of field.** The web store inspector builds its fields for the selected block,
page or site and for hosting. Each kind of field carries a `data-gk` marker, and one guide marked
`each: true` gives every field of that kind its own info button: text, paragraph, choice buttons,
switch, slider, number with minus and plus, drop-down, accent colour, image, block Duplicate and
Delete, page Duplicate and Delete, the folder, Browse, passcode, New and Copy, and Stop test. The
first field uses the guide id as its key and the next ones `__2`, `__3` and so on, so each opens its
own panel.

Toast buttons have no info button of their own: a toast leaves after a few seconds, so a panel
would close before it could be read. The notification list guide explains them, and the same
message stays in the notification centre.

The unit test holds a hand-written list of every `data-gk` kind and every list guide, and the
end-to-end test opens each inspector tab, adds a FAQ block and checks that no control in the web
store builder or on a list row is left without an info button.
