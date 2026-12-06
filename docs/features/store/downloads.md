# Installing several packages, downloading, and updates

[Back to Store](README.md)

## Selecting several packages

Every package card has a checkbox. When one or more are selected, a bar appears with **Install selected** and **Download only**.

![Store with three packages selected and the queue running (demonstration data)](../../screenshots/store-queue-light.png)

The queue runs one package at a time and shows each item's state: waiting, downloading with bytes and percentage, running the command, done with the exit code and time, or failed with the reason. **Cancel the rest** stops after the current item. When the queue finishes, one summary screen lists every result; it closes on its own when everything succeeded and stays until dismissed when anything failed.

## Download only

**Download only** downloads, verifies and decrypts a package into a folder you choose, without running its command. For several packages you choose one parent folder and each package goes into its own subfolder named after its ID and version. Existing files are never overwritten: if a name already exists, the download stops and says which names clash. The same action is in the package detail panel and on each row of the Builder catalog.

## Installed and Updates

![Installed tab (demonstration data)](../../screenshots/store-installed-light.png)

Every install through Lockbox Store is recorded on this computer (in `installed.json` in the app data folder; never uploaded). The **Installed** tab compares those records with the catalog:

- **Up to date:** the installed version is the catalog version. **Reinstall** runs it again.
- **Update available:** the catalog has a different version. **Update** installs it; **Update all** queues every update.
- **Not in this catalog:** the package was removed from the catalog or installed from another one.

The **Updates** tab shows only packages with an update, and its badge shows how many there are. A package whose installer reported that a restart is needed is marked **Restart needed**.

**Install history** lists the last installs with time, duration and exit code, including failures. **Clear history** deletes the local record.

Lockbox Store only knows about installs it performed. It does not read the Windows list of installed programs, so a program installed or removed some other way is not reflected here.

## Verification

`npm test` covers download-only saving, the clash refusal, and that no staging folder is left behind. `npm run e2e` selects two packages in the real window, installs them as a queue with real `.cmd` installers, and checks the Installed tab and the install history.
