# Right-click menus and keyboard shortcuts

[Back to Menus and shortcuts](README.md)

Every part of Lockbox Store has a menu of its own. It opens with a right click, with Shift+F10 or the menu key on the focused element, or with a long press on a touch screen.

![Right-click menu on a package](../../screenshots/context-menu-dark.png)

## What a menu contains

- **A filter field at the top.** Focus starts there, so typing narrows the rows at once. The status line under the list tells screen readers how many rows match, and a filter with no match says so.
- **Its own regex builder.** The button beside the filter opens a full pattern builder for the menu rows, separate from every other search in the app.
- **Actions for that element.** A package offers install, update, reinstall, copy name and details; a catalogue row offers edit, new version, remove and copy; a notification offers read, unread and delete; a text field offers cut, copy, paste, select all, undo and redo.
- **The real controls of a setting.** On a setting the row is the live control itself: a switch toggles in place with Space or a click, a short choice moves with Left and Right, and a number moves through its range. Changes apply at once and the menu stays open.
- **App-wide rows.** Every menu ends with navigation, the command palette, refresh, lock, export, and the Theme, Language, Motion, Sounds, Clean-up reminder and Builds on the way settings.
- **Tools that are not built yet.** Edit appearance and Lock this element are listed, disabled, with the reason "Not built yet in this version.", so nothing pretends to work.

![Right-click menu on a setting](../../screenshots/context-menu-settings-light.png)

## Keyboard

Up and Down move between rows, Home and End jump, Enter runs an action, Space toggles a switch, Left and Right change a choice or range. Escape first clears the filter, then closes the menu and returns focus to the element it opened from.

## Shortcuts

One shortcut table drives every key in the app. A shortcut is shown beside an action only when that binding is registered and active in the current context, and the same keys are announced through `aria-keyshortcuts`.

| Action | Keys |
| --- | --- |
| Command palette | Ctrl+Shift+F |
| Go to Store, Builder, Settings | Ctrl+1, Ctrl+2, Ctrl+3 |
| Notifications | Ctrl+Shift+N |
| Search on this page | Ctrl+F |
| Refresh | F5 |
| Lock | Ctrl+L |
| Open the menu for the focused element | Shift+F10 |
| Cut, copy, paste, select all, undo, redo in a text field | Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+A, Ctrl+Z, Ctrl+Y |

The text editing keys are handled by the system; the table only shows them.

## Accessibility, language and motion

Menus use `role=menu` with `menuitem`, `menuitemcheckbox` and `menuitemradio` rows, every row is at least 48 px tall on a narrow window, the text follows the chosen language (English, Cantonese or both), and the menu entrance stops when Motion is off or Windows asks for reduced motion.

![Right-click menu on a narrow window](../../screenshots/phone-context-menu-dark.png)

## Not finished yet

- Edit appearance and Lock this element per element: listed with their reason, not built.
- Filter fields inside drop-down lists elsewhere in the app.

## Verification

- `test/shortcuts.test.js` checks context gating, exact modifiers, that system text keys are not intercepted, and that every shortcut a menu shows is registered.
- `npm run e2e` drives a real right click, the filter and its regex builder, the shown shortcuts, Shift+F10 on a setting, Space and Left/Right on live rows, a text field menu, Cantonese and Motion off.
