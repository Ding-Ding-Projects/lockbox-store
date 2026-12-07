# Rename the app

[Back to About and what's new](README.md)

Settings has an **App name** tile. Type a name, press **Save** (or Enter), and the app uses that name everywhere it shows its own name: the window title, the header, introductions, help text and messages. **Reset to Lockbox Store** puts the shipped name back.

![App name](../../screenshots/display-name-dark.png)

## What changes and what does not

- **Changes:** every piece of on-screen text that names the app, in English and Cantonese, and the window title.
- **Does not change:** the installed identity. The shortcut, the executable name, the install folder, the update feed, the data folder and the uninstall entry keep the shipped name, so updates and uninstalls keep working. The tile says this under the field.
- Names are trimmed, control characters are removed, and a name longer than 60 characters is refused with a message. Typing the shipped name is the same as resetting. Saving the same name again says nothing changed and records nothing.

## History of the name

Every rename is recorded before it takes effect, as a commit in a small Git repository in the app's data folder (`history.git`). The commit message says what happened, for example `Change the app name from "Crate Shop" to "Pantry"`. If the history cannot be written, the name is not changed and the message says why, so the name and its history never disagree.

The **History** section under the field lists every rename, newest first, with its date and time. The repository is ordinary Git: `git --git-dir=history.git log` and `git fsck` both work on it.

Not built yet: a full history manager (search, compare, restore an older name, password protection, retention and export). The list here is read-only.

## Narrow windows

At phone width the tile stacks, the field takes the full width and both buttons are 44 px tall.

![App name at phone width](../../screenshots/phone-display-name-dark.png)
