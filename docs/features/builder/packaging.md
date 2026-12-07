# Building and publishing a package

[Back to Builder](README.md)

## Steps

1. **Installer folder.** Browse, drop a folder on the path box, or paste a path. The Builder lists the files, the total size and every `.exe`, `.msi`, `.bat`, `.cmd` and `.ps1` it finds, and suggests `setup.exe` or the first MSI.
2. **Install command.** Choose the file to run or type a system command, then the arguments. Preset chips fill common silent switches: NSIS `/S`, Inno Setup `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART`, MSI `/qn /norestart`, InstallShield `/s /v"/qn"`, and `--silent`. Tick "Requires administrator" when the installer needs it, and adjust the success exit codes.
3. **Details.** Name, package ID (filled from the name), version, publisher and description.
4. **Registry and password.** Registry, repository, username, an access token with write access, and the catalog password.

**Encrypt and publish** checks the catalog password first (so a mistake fails before a long upload), packs, encrypts, uploads and updates the catalog, with progress for each stage.

## Rules

- Package IDs are 1 to 64 lowercase letters, digits, dots, dashes or underscores.
- Publishing an existing ID replaces the catalog entry with the new version and records the previous version in its history.
- The first package published to an empty repository sets the catalog password. Later publishes must use the same password.
- Links inside the folder are refused.

## Verification

`test/core.test.js` publishes two versions, checks history, refuses a different password, refuses anonymous publishing, and removes a package.

## Install only

Ticking **Install only** for a package makes the Store close every program the installer starts once it finishes (for example a vendor app that opens itself after setup). It only closes programs started by that installer during that run. If Windows does not report its process list within 45 seconds, nothing is closed and the install output says so; the install result itself is unaffected.
