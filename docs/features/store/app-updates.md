# Installing Lockbox Store and keeping it up to date

[Back to Store](README.md)

## Installing

Run `LockboxStoreSetup.exe` from the latest release. It installs for the current Windows account, with no administrator consent, into `%LOCALAPPDATA%\lockbox_store`. The installer:

- adds **Lockbox Store** shortcuts to the Start menu and the desktop;
- adds a `lockbox-store` command, so typing `lockbox-store` in a new terminal starts the app. The command is a small file in `%LOCALAPPDATA%\Microsoft\WindowsApps`, a folder that is already on every Windows account's PATH, so PATH itself is never edited;
- does all of this without opening the app window while it runs.

## Automatic updates

Settings, **Automatic updates** (on by default):

- The installed app checks for a newer release a few seconds after it starts and then every four hours.
- A newer version downloads in the background. When it is ready, a message says so and **Restart to update** appears in Settings. Nothing restarts the app without you.
- **Check now** checks straight away. The line under the switch always says the real state: not checked yet, checking, downloading, ready, already the newest version, or the exact error.
- Turning the switch off stops the checks. **Check now** still works.
- A copy that was not installed with the installer (for example a development run) says that it cannot update itself.

Updates come from the project's GitHub releases. Every release carries the full package and the `RELEASES` index, and every build has its own version number (`0.2.<build>`), so an installed copy always recognises a newer one.

## Removing

Remove Lockbox Store from Windows Settings, Apps. Removal deletes the shortcuts and the `lockbox-store` command. A file with the same name that something else wrote is left alone. Settings and saved secrets in `%APPDATA%\Lockbox Store` are kept, so a reinstall picks them up; delete that folder to remove them too.

## Failure cases

- No network or GitHub unreachable: the update line shows the error and the app keeps working.
- If creating a shortcut or the command fails, setup still finishes; the app itself is unaffected.
