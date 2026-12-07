# Managing the catalog

[Back to Builder](README.md)

The Builder has two tabs. **Publish** packages a new installer folder. **Catalog** lists every package in the unlocked catalog and lets you change, roll back, download or remove them.

![Builder catalog tab (demonstration data)](../../screenshots/builder-catalog-light.png)

## Opening the catalog

Unlock the catalog in the Store first; the package list is encrypted and the Catalog tab shows a prompt until it is unlocked. The table has search with the adjacent regex builder (name, ID, publisher, version, command and arguments are all searched), checkboxes for selecting several packages, and these actions on each row:

| Action | What it does |
| --- | --- |
| Edit | Changes the name, publisher, description, install command, arguments, administrator flag and success exit codes. |
| New version | Opens Publish with the package details filled in. Choose the new folder and enter the new version. |
| Download | Downloads, verifies and decrypts the package into a folder you choose, without running anything. |
| Remove | Takes the package out of the catalog after the two-key super confirmation that names it. |

**Export CSV** and **Export JSON** save the package list (names, versions, commands, sizes and dates). Exports never contain registry tags, digests or passwords.

## Write access

Edit, roll back and remove rewrite the encrypted catalog, so they need an account with write access to the repository. Open **Write access for changes** and enter the username and access token, or leave them empty to use a token saved from the Publish tab.

## Editing without uploading again

![Edit dialog (demonstration data)](../../screenshots/builder-edit-light.png)

An edit is stored only in the encrypted catalog list; the package itself is not uploaded again. The package keeps the command it was published with in its own encrypted manifest, and the Store still checks that manifest against the catalog entry before it runs anything. When the install command, arguments, administrator flag or success codes are edited, the catalog entry records the change separately, and the Store runs the edited values. Edited rows show an **Edited** tag, and the dialog shows the command the package was published with. Changing a value back to what was published removes the override.

Because the catalog is protected by the same password and the same authenticated encryption as the packages, an edited command is as trustworthy as a published one: nobody without the catalog password can change it.

## Rolling back

Each package keeps up to 20 earlier versions. In the Edit dialog, **Roll back** makes an earlier version current again, and the version it replaces moves into the history, so a rollback can itself be undone. Versions published by release 0.1.0 do not have the details needed for a rollback; their button is disabled with an explanation, and they can be published again instead.

## Removing

![Remove confirmation (demonstration data)](../../screenshots/builder-remove-light.png)

The super confirmation (two keys, then a slider; Escape or the emergency exit cancels) names the package and version and says how many earlier versions go with it. Several selected packages can be removed together. Removal only edits the catalog list: computers that installed the package keep it, and the encrypted data stays in the registry under its random tag until you delete that tag in the registry's own interface.

## Failure modes

- **Wrong catalog password:** nothing changes; unlock again with the current password.
- **No write access:** the registry refuses the upload of the new catalog and the dialog shows the registry's message. Nothing changes.
- **Two people editing at once:** each change reads the latest catalog first, but two changes saved within the same moment can overwrite each other. Refresh after changes made from another computer.

## Verification

`npm test` covers edits that override the install command, clearing an override, rollback in both directions, and refusal of an unknown version. `npm run e2e` drives the real window: it edits a package's arguments in the Catalog tab, checks the encrypted catalog, removes a package through the super confirmation, and reinstalls to prove the edited arguments are used.
