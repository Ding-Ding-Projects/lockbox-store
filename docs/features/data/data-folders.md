# Profile folder, save folder, history and backup

[Back to data folders](README.md)

Settings → **Data folders** chooses where Lockbox Store keeps two things:

| Folder | What lives there | Default |
| --- | --- | --- |
| Profile folder | Preferences, the installed list, store designs and the encrypted sign-in file (`secrets.bin`) | `%APPDATA%\Lockbox Store` |
| Save folder | Packages saved with **Save**, plus `saved-packages.json`, a list of everything saved there | `%USERPROFILE%\Documents\Lockbox Store` |

Each row shows the folder in use, its default (written with its environment variable and resolved
when the app runs), a text box with **Browse** and a drop area beside it, **Use this folder**,
**Reset to default** and, after a checked move, **Remove the old folder**. A typed path alone is
never the only way in: the Browse button opens the system folder picker.

## Choosing a folder

Nothing moves until the folder passes every check. A failed check names its reason and changes
nothing:

- empty or relative paths are refused;
- folders inside the app's install folder (replaced on every update) are refused;
- system folders and the top of a drive are refused;
- the same folder as, or a folder inside, the other data folder is refused;
- a path that runs through a file, an unwritable folder, a folder that is not empty, or a drive
  without room for the data is refused.

The move dialog then offers **Move** (copy, check every byte, then switch), **Copy** (copy, check
and switch, leaving the old folder as it was) or **Start fresh** (switch to an empty folder).
The old folder is kept until the copy is verified; removing it is its own step with a confirmation
that names the folder. A copy that fails part way removes only what it made, keeps the old folder
live and says how many files were copied before it stopped.

### Profile folder moves need a restart

The profile folder is open while the app runs, so a move is recorded as waiting and the dialog
offers **Restart now** or **Later**. At the next start, before any window opens, the app copies the
folder, checks every byte, checks that its Git history arrived intact and only then switches. A
small `profile-location.json` file in the default folder remembers where the profile lives, so the
choice is honoured on every later start. **Reset to default** on a waiting move cancels it.

If the chosen profile folder cannot be reached at start (an unplugged drive, for example), the app
says so and offers to point at it again or return to the default. It never quietly replaces it.

### Save folder moves happen right away

Moving the save folder runs at once with a progress bar and the same byte-for-byte check. The next
**Save** opens in the new folder.

## Local history

Both folders are Git repositories, written by the app itself, so Git does not need to be installed.
An existing repository is reused as it is; its history is never rewritten.

- A managed `.gitignore` keeps out Chromium caches and state, logs, lock files, crash dumps and the
  app's own pointer and sync-state files.
- Changes are recorded in the background a few seconds after they settle (a saved setting, a
  finished save), at start and at a clean exit. A file that is still being written is left for the
  next safe point. Saving never waits for a commit, and a failed commit is shown as a notification
  without failing the save.
- `secrets.bin` is committed locally exactly as it sits on disk: encrypted by the operating system's
  protected storage, never decrypted or copied into plain text.
- **Folder history** lists every recorded change, newest first, with a search box and a regex
  builder beside it. **Restore** brings back a file as a new commit; nothing is erased. The
  encrypted sign-in file is not restored from here; sign in again instead.
- **Record now** commits the current state straight away.

## Backup to a remote repository (optional)

**Back up** sends the history to a repository you choose. It is off until you turn it on.

- **GitHub:** **Sign in with GitHub** runs the GitHub CLI device flow inside the app. It shows the
  one-time code with a copy button and a link to github.com/login/device; you never paste a token.
  **Create a private repository** makes a new private repository, which is the recommended and
  preselected choice. Sending to a public repository needs its own switch and a confirmation that
  names what becomes public.
- **GitLab on your own network:** when the profile holds the encrypted sign-in file, the dialog
  recommends a self-hosted GitLab on your own network instead. Its address must be a local host
  name or private address. Only there may you choose to include the sign-in file.
- The sign-in file is left out of every send by default.
- Each send is one commit on top of the remote's current head. It never force-pushes, and it reads
  the result back before reporting it. The row shows the last successful send, its commit and every
  failure with its reason.

## The hosted web store

The web store that **Start with Docker** runs keeps only a rebuildable download cache on its
`store-cache` volume. Its design and settings live in the folder chosen when the store is
generated, so there is nothing on the volume to relocate or back up.

## Security

- The GitHub token from the device flow and a GitLab access token are stored with the operating
  system's protected storage and never reach the window.
- The probe and isolated test modes cannot touch a real profile.

## Verification

- `test/data-folders.test.js`: folder checks, verified copies, failed copies that clean up, the
  pointer file and pending moves, the ignore file, background commits, history and restore, and a
  check that each folder row has a Browse button.
- `test/profile-remote.test.js`: private-by-default creation, refusal of public targets, no
  `secrets.bin` in a default send, fast-forward only sends and read-back, and the device-flow code
  and link.
- `test/e2e.js`: the whole flow in the built app, including real restarts that move the profile and
  find its history intact, a failed move that keeps the old folder, an unreachable folder, history
  search and restore, and a backup with sign-in, private repository creation and sync state.
