# How packages are stored

[Back to Registry](README.md)

Lockbox speaks the OCI distribution protocol (Docker Registry HTTP API v2) directly over HTTPS. Docker does not need to be installed.

## Layout in one repository

| Tag | Content |
| --- | --- |
| `catalog` | Encrypted catalog: name, update time, and one entry per package |
| `p-<20 hex>` | One encrypted package version |

Each tag points to an OCI image manifest with one config and one uncompressed tar layer. The layer holds a single file, `lockbox.bin`, which is the encrypted package. Using a normal image shape means Docker Hub, GitHub Container Registry, Azure, AWS and self-hosted registries all accept it.

Publishing a new version of a package adds a new tag and keeps the previous tag, so older versions remain in the registry and are listed in the catalog entry's history.

## Sign-in

- The client answers the registry's `WWW-Authenticate` challenge. For Docker Hub that is a Bearer token from `auth.docker.io`.
- Publishing asks for `pull,push` scope with your username and access token.
- Installing from a public repository uses an anonymous pull token. A private repository needs a username and read-only token.
- Blob downloads often redirect to a CDN on another host. The client follows redirects itself and never sends the registry token to another host.

## Uploads

Large layers are streamed with one `PATCH` of known length followed by a `PUT` with the digest, the same way the Docker client uploads. Blobs that already exist are skipped.

## Failure modes

| Message | Meaning |
| --- | --- |
| "The registry refused the sign-in" | Wrong username or token, or the token lacks write access |
| "access denied" | The repository is private, or the account cannot push to it |
| "not found" | Wrong repository name, or no catalog yet |
| "does not match the catalog" | The tag was overwritten outside Lockbox |

## Verification

`test/fake-registry.js` implements the challenge, token endpoint, uploads, digest checks and a cross-origin redirect, and fails if the Authorization header reaches the CDN host.
