# Encryption and passwords

[Back to Security](README.md)

## What is encrypted

Everything Lockbox writes to the registry: each package and the catalog. The registry sees only images that all look alike:

- **Tags** are `p-` plus 20 hexadecimal characters. Package tags are random. The catalog's tag is derived from the catalog password and the repository name with scrypt (N = 2^15), so it is indistinguishable from a package tag and can only be found with the password.
- **No labels, annotations or history.** Image configs hold only the architecture, operating system and layer digest. The layer's single file has a neutral name.
- **Padded sizes.** Every layer is padded with zeros to a size bucket: powers of two from 64 KiB to 1 MiB, then steps of an eighth of the next power of two, so at most 12.5% extra. Exact package and catalog sizes are not visible.

Because the catalog cannot be told apart, a wrong password is detected differently: if the repository holds Lockbox data but no catalog opens with the password, Lockbox reports a wrong password instead of showing an empty catalog. Publishing with a different password is refused for the same reason, so a second catalog is never started by accident.

Catalogs written by releases before 0.2 used the fixed tag `catalog`. They are still read; the first write moves the catalog to its hidden tag and replaces the old tag with an encrypted, padded "moved" marker. The old tag name itself stays visible, because registries such as Docker Hub do not let a client delete a tag.

What remains visible: the number of images, when each was pushed, and approximate sizes (to the bucket).

## Format

Each encrypted file starts with a 36 byte header:

| Bytes | Field |
| --- | --- |
| 0-3 | `LBX1` |
| 4 | Format version (1) |
| 5-7 | scrypt log2(N), r, p |
| 8-23 | Random salt |
| 24-31 | Random nonce prefix |
| 32-35 | Chunk size (4 MiB) |

Then chunks of `length (4 bytes) | ciphertext | 16 byte tag`. Chunk `i` uses AES-256-GCM with nonce `prefix || i` and additional data `header || i || final`. The final chunk has `final = 1`.

## What this protects against

- **Wrong password:** the first chunk fails authentication and nothing is written or run.
- **Changed bytes:** any change fails authentication for that chunk.
- **Cut-off or reordered data:** the chunk counter and end marker are authenticated, so a truncated file is refused even when every remaining chunk is genuine.
- **Swapped packages:** after decryption the Store checks that the package ID, version, command and arguments inside the package match the catalog entry, and that the layer digest matches.

## Limits

- Anyone with the catalog password can read every package and the catalog. There is one password per catalog by design.
- A lost password cannot be recovered. Publish every package again under a new password into a new repository.
- The password strength meter in the Builder is a simple guide, not a guarantee.
- scrypt with N = 2^17 makes each guess cost roughly 128 MiB of memory and a fraction of a second, which slows offline guessing but does not make a weak password safe.

## Saved secrets

The catalog password and access tokens are kept in memory while the app runs. When you tick a "remember" box they are stored with Windows protected storage (DPAPI through Electron `safeStorage`), never in `settings.json`. Settings has a button to forget them.

## Verification

`test/core.test.js` covers round trips at chunk boundaries, wrong passwords, a flipped bit, a dropped final chunk and garbage input.
