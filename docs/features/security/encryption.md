# Encryption and passwords

[Back to Security](README.md)

## What is encrypted

Everything Lockbox writes to the registry: each package and the catalog. The registry sees an image config with two labels (`dev.lockbox.format` and `dev.lockbox.kind`), a random tag, and an opaque layer.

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
