'use strict';
// Builds the redesign boards for the design canvas from the visual layer and the real screen markup.
//   node scripts/build-vivid-boards.js
// Inputs: src/renderer/styles.css, design/system/vivid.css, design/system/screens/*.dom.html
// (refresh the screens with LOCKBOX_CAPTURE=<dir> LOCKBOX_CAPTURE_DOM=1 npx electron .).
// Output: design/Vivid*.dc.html and their entries and sticky notes in design/canvas.json.
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const BOARDS = [
  { file: 'VividStore.dc.html', screen: 'store-demo', page: 'store', title: 'Redesign: Store with aurora, glass cards, catalog hero and animated lock',
    note: 'Redesigned Store. Aurora backdrop that follows the accent, glass package cards that tilt toward the pointer with a spotlight, a spinning gradient ring on the selected app, gradient avatars with a passing shine, and a hero that counts up apps, installs, updates and catalog size beside an animated lock.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividInstallSuccess.dc.html', screen: 'install-success', page: 'install', title: 'Redesign: install finished, a check that draws itself with a burst of sparks',
    note: 'Redesigned success result. The window blurs behind a glass card with a green ring; the check draws itself and twelve sparks fly out in accent colours. It closes on Close, Escape or a click outside.\nTry: motion Tweak shows the finished check without animation.' },
  { file: 'VividInstallFailure.dc.html', screen: 'install-failure', page: 'install', title: 'Redesign: install failed, red alarm that stays until dismissed',
    note: 'Redesigned failure result. A red ring with an alarm mark that rocks, a pulsing alarm halo and a shake when it opens, the real command, exit code and installer output, and help for the exit code. It stays until Close.\nTry: motion Tweak stills the alarm.' },
  { file: 'VividSignIn.dc.html', screen: 'docker-signin', page: 'onboarding', title: 'Redesign: dialogs as glass sheets with a gradient edge (Docker sign-in)',
    note: 'Redesigned dialogs, shown with Docker sign-in. Every dialog is a glass sheet with a gradient top edge, springs in from below and blurs the window behind it.\nTry: accent and dark Tweaks.' },
  { file: 'VividQueue.dc.html', screen: 'store-queue', page: 'store', title: 'Redesign: install queue with glass rows and glowing progress',
    note: 'Redesigned install queue. Each queued app is a glass row; the running one has a glowing gradient bar that shimmers while it works.\nTry: motion Tweak stops the shimmer.' },
  { file: 'VividSettings.dc.html', screen: 'settings', page: 'settings', title: 'Redesign: Settings as a grid of glass tiles with icon badges',
    note: 'Redesigned Settings. Every setting is a glass tile with a coloured icon badge; tiles rise in one after another, slide and show a gradient edge on hover. Switches glow when on. The accent tile spans the full width, and so does How funny messages are: two sliders from 1 to 5, one for English and one for Cantonese, each with its own reset and a live sample line. Show emojis in dialogs sits beside Motion.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividBuilder.dc.html', screen: 'builder', page: 'builder', title: 'Redesign: Builder with glowing step markers and glass choice cards',
    note: 'Redesigned Builder. Each step has a pulsing gradient marker, the runnable files are glass cards with a glowing ring on the chosen one, and the detected installer card carries the accent wash.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividStoreInstalled.dc.html', screen: 'store-installed', page: 'store', title: 'Redesign: Installed tab with install history',
    note: 'Installed tab in the new look: what this computer installed through the Store, with time, duration and exit code, as glass rows.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividBuilderCatalog.dc.html', screen: 'builder-catalog', page: 'builder', title: 'Redesign: Builder catalog with selection and bulk remove',
    note: 'Builder catalog in the new look: search with the regular expression builder, export, selection bar and the package table with Edit, New version, Download and Remove.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividBuilderEdit.dc.html', screen: 'builder-edit', page: 'builder', title: 'Redesign: edit a package as a glass sheet',
    note: 'Edit dialog in the new look: change how a package shows and installs, or roll back, without uploading again.\nTry: accent and dark Tweaks.' },
  { file: 'VividBuilderRemove.dc.html', screen: 'builder-remove', page: 'builder', title: 'Redesign: remove a package through the super confirmation',
    note: 'Removing a package opens the super confirmation beside its Remove button: the package is named, the consequence is spelled out, and both keys plus a full slide are needed before anything is removed.\nTry: accent and dark Tweaks.' },
  { file: 'VividBuilderTest.dc.html', screen: 'builder-test', page: 'builder', title: 'Redesign: test before publishing',
    note: 'Test before publishing in the new look: a real run with live output and a clear verdict.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividWizardDone.dc.html', screen: 'wizard-done', page: 'onboarding', title: 'First-run guide: funny levels set right here',
    note: 'The last page of the first-run guide says what the funny levels do and offers both sliders right there: no trip to Settings. Moving one saves the same setting as the Settings slider and confirms with a short note. The 👋 beside the title comes from the dialog emoji switch.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneWizardDone.dc.html', screen: 'phone-wizard-done', page: 'phone', w: 390, h: 844, title: 'First-run guide quick levels on a narrow phone window',
    note: 'The same page at 390 px: both sliders start at one line, their numbers line up, and Skip, Back and Close stay reachable.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividCreateCatalog.dc.html', screen: 'create-catalog', page: 'onboarding', title: 'Redesign: assisted catalog creation',
    note: 'Assisted catalog creation in the new look: the repository and an empty encrypted catalog in guided steps.\nTry: accent and dark Tweaks.' },
  { file: 'VividRepoPicker.dc.html', screen: 'repo-picker', page: 'onboarding', title: 'Redesign: repository picker',
    note: 'Repository picker in the new look: recent repositories and the ones the sign-in can reach.\nTry: accent and dark Tweaks.' },
  { file: 'VividAccentHistory.dc.html', screen: 'accent-history', page: 'settings', title: 'Redesign: accent colour with History and Restore',
    note: 'Accent colour tile with History open: every earlier look with a swatch, the time it was replaced and Restore.\nTry: accent and dark Tweaks.' },
  { file: 'VividPhoneStore.dc.html', screen: 'phone-store', page: 'phone', w: 390, h: 844, title: 'Redesign: Store on a narrow phone window',
    note: 'Store at 390 px: the hero shows the figures in two columns beside a small lock, the rail becomes a bottom bar and the glow follows the current workspace.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneBuilder.dc.html', screen: 'phone-builder', page: 'phone', w: 390, h: 844, title: 'Redesign: Builder on a narrow phone window',
    note: 'Builder at 390 px: every step and control stays reachable, stacked in one column.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneCatalog.dc.html', screen: 'phone-catalog', page: 'phone', w: 390, h: 844, title: 'Redesign: Builder catalog on a narrow phone window',
    note: 'Builder catalog at 390 px: the table scrolls sideways inside its card, nothing is hidden.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividCleanReminder.dc.html', screen: 'clean-reminder', page: 'settings', title: 'Clean-up reminder: a glass note with the whole reason, never a dialog',
    note: 'The clean-up reminder: at most once every 3 hours (or a longer choice), a small glass note in the toast area asks "Did you clean the mess yet?" and always gives the whole reason. Cleaned, Remind me in 3 hours, Turn off. It never takes focus and waits while a result, a dialog, an install or a full-screen view is showing.\nTry: motion Tweak stops the turning grain.' },
  { file: 'VividPhoneSettings.dc.html', screen: 'phone-settings', page: 'phone', w: 390, h: 844, title: 'Funny levels on a narrow phone window',
    note: 'How funny messages are at 390 px: the sample line, then each slider with its number and its own reset button, all inside the tile. Level 1 adds nothing to a message; level 5 adds an opening and a closing; the facts stay word for word.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPathDrop.dc.html', screen: 'path-drop', page: 'settings', title: 'Drop helper beside the work folder: a file refused with the reason',
    note: 'Every folder and file path box has a drop helper right beside it. Idle it says what it takes (Drop a folder); dragging over lifts it in the accent colour; a wrong drop turns it red with the reason and the box keeps its value; a good drop turns it green and fills the path. Browse and typing stay. The work folder now has a Browse button too.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPathDropOk.dc.html', screen: 'path-drop-ok', page: 'builder', title: 'Drop helper in the Builder: the installer folder taken',
    note: 'The installer folder helper after a good drop: green, with the path it set. The same helper sits beside the command to run (a file inside the installer folder), the web store folder and the install options folder, file and log boxes.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhonePathDrop.dc.html', screen: 'phone-path-drop', page: 'phone', w: 390, h: 844, title: 'Drop helper on a narrow phone window',
    note: 'At 390 px the box, Browse and the helper stack, with nothing hidden and the reason still in words.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividDataFolders.dc.html', screen: 'data-folders', page: 'data', title: 'Data folders: profile and save folder rows, history and backup',
    note: 'Settings, Data folders: each row shows the folder in use, its default with the variable it comes from, a box with Browse and a drop helper, Use this folder, Reset to default and, after a checked move, Remove the old folder. Below: Folder history, Record now and Back up with its truthful sync state.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividFolderMove.dc.html', screen: 'folder-move', page: 'data', title: 'Move a folder: every check first, then move, copy or start fresh',
    note: 'The move dialog names both folders and runs every check before anything moves: install folder, system folders, the other data folder, writable, empty and enough space. Then Move, Copy or Start fresh, with a progress bar and a byte-for-byte check. A profile move waits for a restart and offers Restart now or Later.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividFolderHistory.dc.html', screen: 'folder-history', page: 'data', title: 'Folder history: every change, searchable, restore as a new change',
    note: 'Every recorded change to the profile or save folder, newest first, with a search box and its regex builder. Restore brings a file back as a new change; nothing is erased. The encrypted sign-in file is never restored here.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividFolderBackup.dc.html', screen: 'folder-backup', page: 'data', title: 'Back up: private by default, sign-in file left out',
    note: 'Optional backup. GitHub sign-in runs the device flow in the window with the code and link; Create a private repository is recommended. When the encrypted sign-in file is present, a GitLab on your own network is recommended and only there can it be included. Public needs its own switch and a confirmation.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneDataFolders.dc.html', screen: 'data-folders-phone', page: 'phone', w: 390, h: 844, title: 'Data folders on a narrow phone window',
    note: 'At 390 px each folder row stacks: box, Browse and drop helper, then the actions, all reachable.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividSchedules.dc.html', screen: 'schedules', page: 'schedules', title: 'Schedules: settings that change by time, a Home Assistant switch or an address',
    note: 'Settings, Schedules: each row has its switch, times, days and source, a live status (applying now, outside its window, waiting for its source, last check failed) and the next change in 24-hour time. Edit, Move up, Move down and Remove sit on light round buttons; Remove asks for the full confirmation. The lower schedule wins when two set the same thing. Saved settings never change.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividScheduleEditor.dc.html', screen: 'schedule-editor', page: 'schedules', title: 'Schedule editor: when, which days, where the settings come from, what changes',
    note: 'Name and on switch; From and Until (past midnight allowed, same time means all day); optional first and last day; every day or chosen weekdays; Chosen here, a Home Assistant switch (address, entity, token kept encrypted) or a settings address; then the settings, each with Keep. A wrong field is named and focused.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneSchedules.dc.html', screen: 'schedules-phone', page: 'phone', w: 390, h: 844, title: 'Schedules on a narrow phone window',
    note: 'At 390 px each schedule stacks: switch and text, then its four buttons on their own row, nothing cut off.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividSchoolOff.dc.html', screen: 'school-off', page: 'school', title: 'School mode, off: one switch shared by every Ding Ding Projects app',
    note: 'Settings, the School mode tile while off: its name, what it does, a live off status, Turn on, Rename, Set a PIN or password, and the honest note that it is a speed bump and deleting the shared record turns it off. Passkeys are said to be unavailable.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividSchoolSetup.dc.html', screen: 'school-dialog', page: 'school', title: 'Choosing the PIN or password that turns it off',
    note: 'PIN (4 to 32 digits) or password (8 to 1,024 bytes), typed twice. Only a salted 600,000-round check value goes to Windows Credential Manager, in the layout every Ding Ding Projects app reads.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividSchoolOn.dc.html', screen: 'school-on', page: 'school', title: 'On and renamed: English, plain messages, hidden controls gone',
    note: 'Renamed to Class time and on: the pulsing on status, Turn off and Rename. The language, funny-level and personal wording tiles are taken out of the page, the palette leaves out their commands, and no surface shows the shipped name.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneSchool.dc.html', screen: 'school-phone', page: 'phone', w: 390, h: 844, title: 'School mode on a narrow phone window',
    note: 'At 390 px the status, buttons and note wrap inside the tile; every action stays reachable.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividDimSum.dc.html', screen: 'dimsum', page: 'settings', title: 'Dim sum surprise: a dish says hello, and its switch cannot be turned off',
    note: 'About one launch in ten, a dim sum dish from the public dim sum catalog slides in at the bottom left with its photo and its English and Chinese names. It never takes focus, never covers a dialog, skips the first run, updates and School mode, and leaves by itself. Turning its switch off slides it straight back on and says so.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividDimSumNoPhoto.dc.html', screen: 'dimsum-nophoto', page: 'settings', title: 'Dim sum surprise when the public photo is unavailable',
    note: 'If the public catalog photo cannot be fetched, the card shows the dish name alone and says the photo is unavailable. Nothing is filled in locally.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneDimSum.dc.html', screen: 'dimsum-phone', page: 'phone', w: 390, h: 844, title: 'Dim sum surprise on a narrow phone window',
    note: 'At 390 px the card sits above the demonstration banner and the bottom bar, and the dish name wraps instead of being cut.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneCodeName.dc.html', screen: 'codename-phone', page: 'phone', w: 390, h: 844, title: 'Release code name on a narrow phone window',
    note: 'At 390 px the code name and its link wrap inside the About tile; nothing is cut.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneReminder.dc.html', screen: 'phone-reminder', page: 'phone', w: 390, h: 844, title: 'Clean-up reminder on a narrow phone window',
    note: 'The reminder at 390 px: above the bottom bar and the demonstration banner, every button reachable.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividNotifications.dc.html', screen: 'notifications', page: 'notify', title: 'Notification centre: searchable history with bulk actions',
    note: 'The notification centre opens from Alerts in the rail. Every message lands here: search it (plain text or regular expression), filter by kind or unread, select every match or invert, mark read, export CSV or JSON of what is shown, or delete behind the super confirmation.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividSuperConfirm.dc.html', screen: 'super-confirm', page: 'notify', title: 'Super confirmation: two keys and a slider beside the control',
    note: 'Destructive actions open an anchored panel that names the action and the data. Both keys must be turned before the slider unlocks; only a full slide confirms. Emergency exit and Escape cancel and return focus to the button.\nTry: motion Tweak stops the shake and the finish animation.' },
  { file: 'VividToasts.dc.html', screen: 'toasts', page: 'notify', title: 'Corner toasts: success leaves, warnings and errors stay',
    note: 'Toasts stack in the bottom-right corner as glass notes with a 40 px dismiss button. Success and information leave after a few seconds; warnings and errors stay until dismissed and may carry an action.\nTry: accent and dark Tweaks.' },
  { file: 'VividPhoneNotifications.dc.html', screen: 'phone-notifications', page: 'phone', w: 390, h: 844, title: 'Notification centre on a narrow phone window',
    note: 'At 390 px the centre fills the window above the bottom bar; every tool wraps and stays reachable.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividComingSoon.dc.html', screen: 'coming-soon', page: 'updates', title: 'Update coming soon: the build on its way, job by job and step by step',
    note: 'While a release build runs, Settings shows Update coming soon: the coming build number, start time and a labelled estimate, a whole-run bar with one segment per step, live counts, every job and step with its own chip, time and bar (a wave where GitHub gives no progress), problems, a console and what the build contains. It only reads; it never installs.\nTry: motion Tweak stops the waves.' },
  { file: 'VividComingSoonFailed.dc.html', screen: 'coming-soon-failed', page: 'updates', title: 'A failed build: first problem, problem list and console',
    note: 'A failed build leads with its first problem. Problems list every error, warning and note, newest first, each opening to its text and a link to the job log. The console has timestamps, the log colours, search with the regex builder, Copy log and Jump to first problem, and says which kind of log it is showing.\nTry: accent and dark Tweaks.' },
  { file: 'VividPhoneComingSoon.dc.html', screen: 'phone-coming-soon', page: 'phone', w: 390, h: 844, title: 'Update coming soon on a narrow phone window',
    note: 'At 390 px the counts wrap, job and step rows stack their times and bars under the name, and every control stays reachable.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividContextMenu.dc.html', screen: 'context-menu', page: 'menus', title: 'Right-click menu on a package: its own actions, a filter and shortcuts',
    note: 'Right click, Shift+F10, the menu key or a long press opens a menu for what is under the pointer. It starts with a filter field and its own regex builder, lists every action that fits that element, shows each real shortcut beside its action, and says why a tool is not available yet. Edit appearance and Lock this element are listed with their reason because they are not built yet.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividContextMenuSettings.dc.html', screen: 'context-menu-settings', page: 'menus', title: 'Right-click menu on a setting: the live switch, choices and app settings',
    note: 'On a setting the menu carries the real control: a switch that toggles in place, a choice row that moves with Left and Right, and the app-wide Theme, Language and Motion rows. Changes apply at once and the menu stays open.\nTry: accent and dark Tweaks.' },
  { file: 'VividPhoneContextMenu.dc.html', screen: 'phone-context-menu', page: 'phone', w: 390, h: 844, title: 'Right-click menu on a narrow phone window',
    note: 'At 390 px a long press opens the same menu, sized to the window with every row at least 48 px tall, so nothing is cut off.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividChangelog.dc.html', screen: 'changelog', page: 'about', title: 'What is new: every released version, linked to its commit',
    note: 'Settings, About and what is new opens the changelog of every released version and the next one on its way. Each change sits under its category and carries a short commit link to the change that made it. Search uses its own regex builder; the range has presets, typed dates and a calendar. Copy and Export keep the full commit SHAs.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividCodeName.dc.html', screen: 'codename', page: 'about', title: 'Release code name: the next unused dish, beside the version',
    note: 'Each released build takes the next unused dish with a published photo from the public dim sum catalog. The About tile shows it with a See the dish link to the public photo; the changelog shows each version code name; the release notes record it with a hidden marker so no dish is ever reused. A build made on this computer says it has none.'+'\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividChangelogCalendar.dc.html', screen: 'changelog-calendar', page: 'about', title: 'Changelog search and date range with the calendar open',
    note: 'Search and the date range work together. The calendar jumps by month and year, picks a first and last day, marks days that have changes, and works fully from the keyboard. A half-typed or impossible date is reported inline and the typed text is kept.\nTry: accent and dark Tweaks.' },
  { file: 'VividPhoneChangelog.dc.html', screen: 'phone-changelog', page: 'phone', w: 390, h: 844, title: 'What is new on a narrow phone window',
    note: 'At 390 px the dialog fills the window, the date fields take a full row each and every action button is 44 px tall.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividDisplayName.dc.html', screen: 'display-name', page: 'about', title: 'App name: rename the app you see, with its local name history',
    note: 'Settings, App name changes the name the app shows you in its window title, About, menus and messages. Reset brings back Lockbox Store in one action. Every rename and reset is first recorded as its own commit in a local history inside the app data folder, listed under Name history. The data folder, installer, updates and reports keep the shipped name.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneDisplayName.dc.html', screen: 'phone-display-name', page: 'phone', w: 390, h: 844, title: 'App name on a narrow phone window',
    note: 'At 390 px the name field takes the full width and both buttons are 44 px tall.\nTry: accent and dark Tweaks.' },
  { file: 'VividPersonalWording.dc.html', screen: 'personal-wording', page: 'settings', title: "Personal wording: your own words for the words the app shows",
    note: "Settings, Personal wording takes a JSON file of your own words, picked here or dropped anywhere on the window. The whole file is checked first and a refused file changes nothing. Once applied, navigation, headings, buttons, messages, tooltips and the window title use your words; Clear puts every original word back. The file stays on this computer. Example words only.\nTry: accent, dark and motion Tweaks." },
  { file: 'VividPersonalWordingApplied.dc.html', screen: 'personal-wording-applied', page: 'settings', title: "Personal wording applied: the full-window headline",
    note: "The moment a wording file applies: one headline across the window, taken from the file (or \"Personal wording applied\"), then gone after about three seconds. It never takes the mouse, keyboard or focus. Motion off gives a still notice for the same time.\nTry: motion Tweak for the still notice, accent for the colours." },
  { file: 'VividPhonePersonalWording.dc.html', screen: 'phone-personal-wording', page: 'phone', w: 390, h: 844, title: "Personal wording on a narrow phone window",
    note: "At 390 px the wording tile stacks and both buttons are 44 px tall; the navigation shows the example words.\nTry: accent and dark Tweaks." },
  { file: 'VividGuide.dc.html', screen: 'guide', page: 'settings', title: 'Info button: an optional guide above each setting control',
    note: 'Every settings control has a small info button directly above it. It opens an optional panel: what the control does, the steps, a worked example and a playground that runs on sample values only, here the real wording-file checker on a sample file. Escape or the close button puts focus back on the info button.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividGuideName.dc.html', screen: 'guide-name', page: 'settings', title: 'A guide playground refusing a sample with its reason',
    note: 'The App name guide checks a sample name with the same 60-character rule as the real field, and says exactly what is wrong. The real name is never touched; closing the panel throws the sample away.\nTry: accent and dark Tweaks.' },
  { file: 'VividPhoneGuide.dc.html', screen: 'phone-guide', page: 'phone', w: 390, h: 844, title: 'Info button guide on a narrow phone window',
    note: 'At 390 px the guide opens in the page flow under its control and every part wraps; the info buttons keep a 44 px target.\nTry: accent and dark Tweaks.' },
  { file: 'VividGuideStore.dc.html', screen: 'guide-store', page: 'store', title: 'Info buttons across the Store, with the Sort guide open',
    note: 'Every Store control has its own info button directly above it: Add an app, the search and its regular expression button, Lock, the tabs, Sort, Refresh and the bulk bar. The Sort guide sorts a sample list only; the real catalog order never changes.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividGuideChangelog.dc.html', screen: 'guide-changelog', page: 'settings', title: 'Info buttons in the changelog, with the date range guide open',
    note: 'The changelog search, range, From and To dates, calendar, Clear filters, Copy and both exports each have an info button. The range guide filters a sample of versions; the real filter stays as it was. The close button is the one listed exception.\nTry: accent and dark Tweaks.' },
  { file: 'VividWebHost.dc.html', screen: 'web-builder-host', page: 'builder', title: 'Web store hosting: folder, port, switches and Update web store',
    note: 'The Host tab writes the store folder, now with host.bat, host.ps1 and host.sh beside compose.yaml. Pressed again on an existing store, Update web store rewrites the design and keeps the folder\'s .env, passcode and session secret. The switches sit beside their labels.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividWebStores.dc.html', screen: 'web-builder-stores', page: 'builder', title: 'Web store hosting: Docker controls and Your web stores',
    note: 'Check status, Restart, Stop, Watch logs and Remove container work on the selected store. Your web stores lists every store this app generated with its port, state (Answering, Stopped, Folder missing) and links; Work on this one switches the builder to it, Forget only drops it from the list. A second store on a port already in use is refused.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividFolds.dc.html', screen: 'folds', page: 'store', title: 'Folding search bars, filters and statistics',
    note: 'Every search bar, filter row and statistics panel has a fold toggle that says what it will do and remembers its choice. A folded search that still narrows the list says so beside the toggle, with a Clear button. Catalog at a glance starts folded; searches and filters start open.\nTry: accent, dark and motion Tweaks.' },
  { file: 'VividPhoneFolds.dc.html', screen: 'phone-folds', page: 'phone', w: 390, h: 844, title: 'Folding panels on a narrow phone window',
    note: 'At 390 px the toggles stay 44 px tall and the still-on notice wraps under its toggle.\nTry: accent and dark Tweaks.' },
  { file: 'VividStoreSetup.dc.html', screen: 'store-setup', page: 'builder', title: 'Web store setup: arrow-key form with live checks, captured from the real host script',
    note: 'The generated web store asks for its settings in an arrow-key form instead of plain questions. Every row shows its value and a live check; editing a row re-checks on every key, secrets show only stars, typing replaces the old value. Save is refused, naming the rows to fix, until every check passes; Make a new passcode fills in a word passcode. Esc writes nothing. Plain questions remain for small or dumb terminals. Captured from host.ps1 in a hidden console with real keys (scripts/design/capture-store-setup.js).\nTry: accent Tweak recolours the window edges; motion Tweak stops the blinking cursor and the rise.' },
  { file: 'VividAppIcon.dc.html', screen: 'app-icon', page: 'icon', title: 'App icon: white lock on the accent gradient, every size',
    note: 'The app icon at every size Windows uses, on dark and light, and in a taskbar. Same lock as the brand tile; the window, taskbar, Start menu, desktop shortcut and installer all use it.\nTry: accent Tweak recolours it; motion Tweak stops the float.' },
];

// The board is its own document, so the app styles apply as they are once :root means the board wrapper.
function boardCss() {
  const css = `${read('src/renderer/styles.css')}\n${read('design/system/vivid.css')}`;
  return css.replace(/:root/g, '.lbs').replace(/position: fixed; inset: -20vmax/g, 'position: absolute; inset: -20vmax').replace(/position: fixed; inset: 0/g, 'position: absolute; inset: 0')
    + '\n.lbs { background: var(--surface); color: var(--on-surface); font: 14px/1.45 var(--font); }\n.lbs .shell { height: 100%; overflow: hidden; }\n'
    + '.lbs dialog[open] { position: absolute; inset: 0; margin: auto; height: fit-content; max-height: 860px; z-index: 60; }\n'
    + '.lbs:has(dialog[open]) .shell { filter: blur(10px) brightness(.55); }\n'
    + '.lbs .takeover { position: absolute; }\n.lbs .demo-banner { position: absolute; }\n'
    + '.lbs.still *, .lbs.still *::before, .lbs.still *::after { animation: none !important; transition: none !important; }\n';
}

function board(b, css) {
  const dom = read(`design/system/screens/${b.screen}.dom.html`).replace(/\{\{/g, '{ {').replace(/<\/?x-dc>/g, '');
  const props = { accent: { editor: 'color', default: '#2f5fb3', options: ['#2f5fb3', '#1b6b52', '#b3261e', '#6b3fa0'], section: 'Look' }, motion: { editor: 'boolean', default: true, section: 'Look' }, dark: { editor: 'boolean', default: true, section: 'Look' }, $preview: { width: b.w || 1360, height: b.h || 880 } };
  const p = JSON.stringify(props).replace(/'/g, '&#39;');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${b.title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>
${css}
</style>
</helmet>
<div class="lbs {{motionCls}}" data-theme="{{theme}}" data-motion="{{motion}}" style="--hue: {{hue}}; width: 100%; height: ${b.h || 880}px; overflow: hidden; position: relative">
${dom}
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='${p}'>
class Component extends DCLogic {
  renderVals() {
    const hex = String(this.props.accent ?? '#2f5fb3').replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn;
    let h = 0;
    if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const on = this.props.motion ?? true;
    return { hue: String(Math.round((h * 60 + 360) % 360)), theme: (this.props.dark ?? true) ? 'dark' : 'light', motion: on ? 'on' : 'off', motionCls: on ? '' : 'still' };
  }
}
</script>
</body>
</html>
`;
}

function main() {
  const css = boardCss();
  const canvasPath = path.join(root, 'design', 'canvas.json');
  const canvas = JSON.parse(fs.readFileSync(canvasPath, 'utf8'));
  for (const b of BOARDS) {
    fs.writeFileSync(path.join(root, 'design', b.file), board(b, css));
    const others = Object.entries(canvas.boards).filter(([f, v]) => v.page === b.page && f !== b.file);
    const prev = canvas.boards[b.file];
    const x = prev ? prev.x : Math.max(0, ...others.map(([, v]) => v.x + v.w)) + 600;
    const y = prev ? prev.y : 0;
    canvas.boards[b.file] = { h: b.h || 880, page: b.page, title: b.title, w: b.w || 1360, x, y };
    if (!canvas.order.includes(b.file)) canvas.order.push(b.file);
    const id = `sticky-${b.file.replace('.dc.html', '').toLowerCase()}`;
    canvas.notes[id] = { fill: 'yellow', page: b.page, text: b.note, w: 320, x: x + (b.w || 1360) + 40, y };
    if (!canvas.noteOrder.includes(id)) canvas.noteOrder.push(id);
  }
  fs.writeFileSync(canvasPath, `${JSON.stringify(canvas, null, 2)}\n`);
  console.log(`Wrote ${BOARDS.length} boards.`);
}

main();
