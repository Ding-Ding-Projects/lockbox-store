# Lockbox Store

**Website and guide:** https://ding-ding-projects.github.io/lockbox-store/

Lockbox Store is a Windows desktop app for running your own private software catalog on top of a container registry such as Docker Hub.

- **Builder:** pick an installer folder, choose the command that installs it silently (for example `setup.exe /S` or `msiexec /i app.msi /qn`), and publish. The folder is packed, encrypted with your catalog password, and uploaded to the registry.
- **Store:** connect to the same repository, unlock it with the same password, browse the catalog, and install any package with one click. The package is downloaded, verified, decrypted into a temporary folder, and its install command runs silently. The result, the exit code and the time taken are shown, and the temporary files are removed.
- **Several at once:** select packages and install them as a queue, or download them without installing. The Installed and Updates tabs show what this computer installed and what has a newer version, with Update all.
- **Catalog management:** the Builder's Catalog tab edits a package's details and install command without uploading it again, rolls back to an earlier version, downloads, removes with a named confirmation, and exports the list.
- **Dim sum surprise:** about one launch in ten, a dish from the public dim sum photo catalog says hello for a few seconds. Its switch in Settings cannot be turned off, and says so. See [Dim sum surprise](docs/features/appearance/dim-sum-surprise.md).
- **School mode:** one switch shared with the other Ding Ding Projects apps. While it is on the app shows English with plain messages and leaves out the playful and personal-wording settings until it is turned off with a shared PIN or password. It is a speed bump, not a lock, and says so. See [School mode](docs/features/security/school-mode.md).

One password protects the whole catalog. The registry only ever stores encrypted bytes under random tags, so package names, versions and commands are not visible to anyone who can read the repository.

![Store with a package selected (demonstration data)](docs/screenshots/store-demo-light.png)

| Builder catalog | Edit a package |
| --- | --- |
| ![Builder catalog](docs/screenshots/builder-catalog-light.png) | ![Edit dialog](docs/screenshots/builder-edit-dark.png) |
| **Install queue** | **Installed and updates** |
| ![Install queue](docs/screenshots/store-queue-dark.png) | ![Installed tab](docs/screenshots/store-installed-light.png) |
| **Builder** | **Install failure, kept until dismissed** |
| ![Builder](docs/screenshots/builder-dark.png) | ![Install failure](docs/screenshots/install-failure-light.png) |
| **Any accent colour** | **Rainbow, dark theme** |
| ![Accent colour picker](docs/screenshots/accent-custom-light.png) | ![Rainbow settings](docs/screenshots/accent-rainbow-dark.png) |
| **Accent History with Restore** | |
| ![Accent history](docs/screenshots/accent-history-light.png) | |
| **School mode, on and renamed** | **Choosing its PIN or password** |
| ![School mode on](docs/screenshots/school-on-dark.png) | ![School mode PIN setup](docs/screenshots/school-dialog-dark.png) |
| **Dim sum surprise** | **When the photo is unavailable** |
| ![Dim sum surprise](docs/screenshots/dimsum-dark.png) | ![Dim sum surprise without a photo](docs/screenshots/dimsum-nophoto-dark.png) |
| **Web store builder** | **Host the web store on your network** |
| ![Web store builder](docs/screenshots/web-builder-light.png) | ![Web store host panel](docs/screenshots/web-builder-host-light.png) |

Screenshots are captured from the real app with demonstration data and are labelled as such inside the image. More are in [docs/screenshots](docs/screenshots).

## How it works

1. **Pack.** The installer folder becomes a tar archive under `files/`, plus a `lockbox-package.json` with the name, version and install command.
2. **Encrypt.** The archive is encrypted in 4 MiB chunks with AES-256-GCM. The key is derived from the catalog password with scrypt (N = 2^17, r = 8, p = 1) and a random salt per file. Every chunk is authenticated, and the last chunk carries an end marker, so a wrong password, a changed byte or a cut-off download is refused before anything runs.
3. **Upload.** The encrypted file is stored as an ordinary one-layer OCI image under a random tag such as `p-3f9c...`. Any registry that stores container images accepts it, and Docker is not needed on either computer.
4. **Catalog.** The list of packages is itself an encrypted image under the tag `catalog`.
5. **Install.** The Store downloads the layer, checks its digest, decrypts and extracts it, checks that the contents match the catalog entry, then runs the command. Packages that need administrator rights trigger the normal Windows consent prompt.

Details: [encryption](docs/features/security/encryption.md), [registry storage](docs/features/registry/storage.md), [installing](docs/features/store/installing.md), [queues, downloads and updates](docs/features/store/downloads.md), [building packages](docs/features/builder/packaging.md), [managing the catalog](docs/features/builder/catalog.md), [data folders, history and backup](docs/features/data/data-folders.md), [scheduled settings](docs/features/schedules/scheduled-settings.md).

## Getting started

Download `LockboxStoreSetup.exe` from the [latest release](https://github.com/Ding-Ding-Projects/lockbox-store/releases/latest) and run it. Windows shows an unknown publisher warning because the installer is not signed.

To publish to Docker Hub you need a repository (public or private) and an access token with read and write access, created under Docker Hub account settings. To install from a public repository no account is needed; a private repository needs a read-only token.

## Building from source

```powershell
.\build.bat
```

`build.bat` installs Node.js through Chocolatey when it is missing (Windows asks for consent), installs dependencies, and runs the tests. `build.bat run` also starts the app. `build-installer.bat` builds the Squirrel.Windows installer into `out\make\squirrel.windows\x64`.

```powershell
npm test
```

The tests cover encryption edge cases, tampering and truncation, the tar format, path safety, catalog edits and rollback, download-only saving, and a full publish, list, download and install cycle against a local registry that follows Docker Hub's token flow.

```powershell
npm run e2e
```

The end-to-end check opens the real app window (hidden) against a local test registry and drives it: unlock, select two packages, install them as a queue with real `.cmd` installers, check the Installed tab, edit a package in the Builder catalog, remove one, and reinstall to prove the edited arguments run.

## Size

Figures from the [v0.2.43 release notes](https://github.com/Ding-Ding-Projects/lockbox-store/releases/tag/v0.2.43), counted by the release workflow with `node scripts/count-lines.js` at commit 42b88ff. Every release carries the full table.

| Group | Lines | Non-blank |
| --- | ---: | ---: |
| App and website source | 17,014 | 16,270 |
| Tests | 4,429 | 4,145 |
| Styles and markup | 2,699 | 2,595 |
| Build and design scripts | 1,898 | 1,795 |
| Workflows and config | 156 | 148 |
| Documentation | 2,257 | 1,646 |
| **Project total** | 28,453 | 26,599 |
| Grand total, with the lockfile, generated files and evidence records | 191,184 | 172,293 |

All 28,453 surviving project lines were written by agents, by the rule in the release notes (`git blame`, counting a line as agent-written when its commit author is an automation identity or carries a Co-Authored-By trailer naming an agent).

**How long by hand (an estimate, not a measurement):** roughly 766 to 1,532 working hours, about 19 to 38 weeks at 40 hours a week, for one person to write the project total. Method: the 26,599 non-blank project lines divided by an assumed rate of finished, tested work per group (app source 15 to 30 lines an hour, tests and scripts 20 to 40, styles and markup 25 to 50, config 30 to 60, documentation 40 to 80). Generated files, the lockfile and evidence records are left out. These figures are refreshed only from a published release.

## Project documents

- [Roadmap](ROADMAP.md)
- [Handoff notes](HANDOFF.md)
- [Feature documentation](docs/features/README.md)
- [Design canvas](design/HANDOFF.md)

## License

MIT

## Dim Sum condition

The dim sum code (the dim sum surprise, its switch and the dim sum release code
names) can never be turned off and may not be modified, removed or bypassed
without written permission. See `LICENSE`.

## Feature conditions

Each feature the software ships is protected by its own condition in `LICENSE`. No one may modify,
remove, disable or bypass a protected feature without written permission.
