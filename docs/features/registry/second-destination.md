# Second destination (encrypted GitHub release storage)

[Back to Registry](README.md)

Lockbox can keep a second, encrypted copy of every package in a private GitHub repository, stored as release files. If the registry copy of a package is deleted, or the registry cannot be reached, installs and downloads use the second copy instead. You can also choose to download from it first.

## What is uploaded

- **Packages.** The exact encrypted layer that went to the registry, split into parts of at most 500 MB each (never more than 1.5 GB). Part names are the package's random tag plus a number, for example `p-53a9…46b4.001.lbx`.
- **Screenshots.** The same encrypted, padded image that went to the registry, one file per screenshot named after its random tag (`p-….001.lbx`). The Store reads a screenshot from here when Prefer this copy is on, or when the registry copy is missing. A copy whose checksum does not match the catalog is refused.
- **The catalog.** A separate encryption of the same catalog, stored as `catalog.lbx`. A new copy is uploaded under a temporary name and then swapped in, so a failed upload leaves the last good copy readable.

Only ciphertext leaves the computer. Package names, versions and commands are inside the encrypted catalog, never in file or release names.

## Limits and checks

- One file is at most 1.5 GB (decimal), below GitHub's 2 GiB limit for release files.
- One release holds at most 900 files. More parts spill into numbered releases `lbx-<random>-v1`, `-v2` and so on.
- Every upload is checked: GitHub must report the same size and SHA-256. When GitHub reports no digest, the file is downloaded again and hashed. A file that does not match is deleted and the step fails.
- On download, every part is checked against its recorded size and SHA-256, and the whole layer is checked against the digest in the catalog, before anything is decrypted or run.
- Releases are normal releases, never drafts or pre-releases, and are never marked as the latest release.

## Setting it up

Settings > Second destination > Set up:

1. **GitHub sign-in.** Lockbox uses the GitHub CLI (`gh`) sign-in on this computer. Sign in with GitHub opens `gh auth login --web --scopes repo` in a terminal window; finish it in your browser and choose Check sign-in. The token stays in Lockbox's background process for up to ten minutes at a time and is never sent to the window, written to disk or logged by Lockbox.
2. **Private repository.** Enter `owner/name` and choose Check, or Create private repository. Lockbox only accepts a repository that is private, that the signed-in account can write to, and that has at least one commit (GitHub needs one before it can hold releases). A created repository is read back to confirm all three.
3. **Use it.** Turn on Copy every new package here and choose Save. Copy everything now copies the current version of every package already in the catalog, straight from the registry, and records the copies in the catalog. It also copies any screenshot that does not have a copy yet, including screenshots added after the package was first copied. Earlier versions kept in a package's history are not copied.

## When something fails

- If the copy fails while publishing, the package is still published to the registry; the result screen says the copy did not finish and why. Use Copy everything now to try again.
- If the catalog copy cannot be updated after an edit, the registry change stands and the error is shown.
- If the registry refuses the sign-in (401 or 403), or the catalog password is wrong, Lockbox does not switch to the second destination: those need fixing, not working around.

## Verification

- `test/cheap-lfs.test.js`: verified uploads, release spill at the per-release limit, removal of an upload that does not verify (with and without a reported digest), private-repository creation and refusal of a public one, publish with parts, install fallback, tamper detection, a failed copy that keeps the publish, Copy everything now, screenshots copied at publish and read back after the registry copy is removed, and Copy everything now copying screenshots added later.
- `test/e2e.js`: the built window signs in, creates and checks a private repository against a local GitHub stand-in, turns the destination on, copies everything, confirms only ciphertext reached GitHub, and installs a package whose registry copy was deleted.
- Not yet verified against the real GitHub service.
