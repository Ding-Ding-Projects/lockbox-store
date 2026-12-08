# School mode

[Back to security](README.md)

School mode is one switch shared by every Ding Ding Projects app on this computer. While it is on, Lockbox Store shows English only, keeps every message at the plain, serious level, and takes the Cantonese and side-by-side language choices, the funny-level sliders and personal wording out of the app. They are removed from the page, not greyed out, and come back with your saved choices untouched when School mode is turned off with the shared PIN or password.

It is a speed bump, not a security lock. The tile says so, and it names the file that holds the setting.

## Using it

1. Open **Settings** and find the **School mode** tile (it carries whatever name you gave it).
2. Choose **Turn on School mode**. If no PIN or password is set yet, you are asked to choose one first: a PIN of 4 to 32 digits, or a password of 8 to 1,024 bytes, typed twice.
3. To turn it off, choose **Turn off School mode…** and type the PIN or password.
4. **Rename…** gives the mode your own name. From then on every surface (the tile, its help, the command palette, notifications) uses only that name. While the mode is on, renaming needs the PIN or password.
5. **Change the PIN or password…** needs the current one. **Remove the PIN or password** is offered only while the mode is off.

Passkeys are not available in this app yet; the tile says so.

## What changes while it is on

| Area | While on |
| --- | --- |
| Language | English, whatever was saved or scheduled. The saved choice is kept. |
| Messages | Funny level 1 in both languages (plain and serious). The saved levels are kept. |
| Settings | The language, funny-level and personal wording tiles are removed from the page. The first-run guide's funny-level controls are removed. |
| Schedules | The editor has no language or funny-level fields; a schedule that sets them does not override School mode. |
| Command palette and right-click menu | The language and personal wording commands are left out, so search cannot find them. |
| Personal wording | Suspended: everything shows the shipped words. A dropped or picked wording file is not loaded. The file you loaded before stays and applies again when the mode is off. |

Settings like theme, motion, sounds and accent colour are not affected.

## How it is shared

The setting lives in `%LOCALAPPDATA%\DingDing\SharedPresentation\school-mode-v1.json`, a small JSON record with exactly six fields (`version`, `enabled`, `displayName`, `revision`, `credentialGeneration`, `updatedAt`) and at most 4,096 bytes. Every app reads and writes the same record:

- The folder is watched, with a twice-a-second check as a fallback, so a change made in any app shows up here within about half a second. No restart is needed.
- A missing record means off. A record that cannot be read keeps the mode **on** and keeps the last good name; the tile says it cannot be read. Turning the mode off with the answer writes a fresh record.
- Writes go through a temporary file and a rename, next to a `school-mode-v1.lock` file. A write that finds the record changed since it was read builds on the newest copy instead of overwriting another app's change. Node.js cannot take an exclusive Windows file lock, so this app relies on the lock file being openable and on the revision check; it is not a hard lock.

The PIN or password is never stored. A 70-byte check value is kept in Windows Credential Manager as the generic credential `DingDing.LocalSecurity.v1/org.dingding.shared.school.v1`: a version byte, the kind (PIN or password), 600,000 PBKDF2-HMAC-SHA256 iterations, a 16-byte salt, the 32-byte derived key and a 16-byte generation. The record's `credentialGeneration` is that generation in lower-case hex, so every app knows which answer turned the mode on. The answer is checked on this computer only and never reaches the window's code, logs, exports, captures or history.

## Wrong answers

The first five wrong answers in a row cost nothing. From the fifth on, each try waits longer: 30 seconds, then doubling, up to 15 minutes. The wait is counted inside this app and starts again when the app restarts.

## Turning it off without the answer

Deleting the shared record turns School mode off in every app. That is deliberate and documented on the tile: this is a self-imposed reminder, not protection from someone who can use the computer.

## Verification

- `test/school.test.js`: record parsing (exact fields, duplicate keys, size, names, times), the 70-byte verifier layout checked against PBKDF2 directly, the effective settings, live pick-up of another app's change, unreadable and deleted records, wrong-answer waits, and a stale write building on the newest record.
- `test/e2e.js`: turning on through the answer setup, English and level 1 while the saved values stay, controls absent from the page, palette and schedule editor, a wording file refused, rename with zero appearances of the shipped name, a wrong answer refused, the right answer restoring everything, and changes made to the record from outside (on, unreadable, deleted).
- Isolated test and screenshot runs use a private folder and a file stand-in for Credential Manager, so they never touch the real shared record.
