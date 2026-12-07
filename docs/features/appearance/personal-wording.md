# Personal wording

[Back to Appearance](README.md)

Settings has a **Personal wording** tile. It lets you replace the words this app shows with your own, from a small JSON file that stays on your computer. Until you give it a file, the app shows its own words, and the tile is there anyway so you can find it.

![Personal wording](../../screenshots/personal-wording-dark.png)

## The file

```json
{
  "schemaVersion": 1,
  "entries": {
    "shown words": "your words"
  }
}
```

- The root has exactly `schemaVersion` (always `1`) and `entries`. Each entry maps words the app shows to the words you want instead. There is no fixed number of entries.
- The whole file is checked before anything is used. It is refused, and nothing changes, if it is larger than 256 KB, is not valid JSON, nests deeper than 8 levels, lists the same wording twice, has any other root field or another schema version, uses `__proto__`, `prototype` or `constructor` as a wording, has an empty wording, a wording longer than 160 characters or a replacement longer than 1,000 characters, a replacement that is not text, or control characters.
- The message says which rule the file broke, never what is in it.

## Giving it a file

- **Choose a wording file** in the tile, or **drop the file anywhere on the window**. Places that take their own drops (such as a folder box) keep them. Only one `.json` file is taken at a time.
- A file that passes is applied at once, without a restart, and saved in the app's own data folder (`personal-wording.json`), so it is still in use the next time the app opens. A stored file that can no longer be read is removed and the app says so.
- **Replace the file** takes a new one; **Clear** removes it and puts every original word back at once. The command palette has both.

## What it changes

Every word the app shows or has screen readers announce: navigation, headings, buttons, menus, notifications, messages, empty states, tooltips, placeholders, screen-reader names, native dialogs, Windows notifications and the window title, including text that appears later. Longer wordings win over shorter ones, only whole words are replaced, a plain plural `s` follows its singular when the file has no plural of its own, and a capital at the start of a sentence is kept.

Code, commands, paths, commit identifiers and anything you type keep their exact text.

## When it applies

A short full-window moment shows one headline: the value the file gives for `private vocabulary`, or "Personal wording applied" when it gives none. It never takes the mouse, the keyboard or focus, is announced politely to screen readers, and leaves by itself after about three seconds. With Motion off or Windows reduced motion it is a still notice shown for the same time. With sounds on, Windows plays its tada sound when a file applies and its default beep when one is refused.

## Privacy

- The file never leaves the computer: no network request is made.
- The wording is only how text is shown. Notification history, exports, the changelog export, copied text and the app name history keep the app's own words. Copying shown text with Ctrl+C or the right-click menu copies the original words.
- Nothing from the file is logged.

## Not built yet

Spoken narration and a school mode do not exist in this app yet, so there is nothing for the wording to reach there or to switch off.
