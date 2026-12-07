# Screenshots and adding apps

[Back to Store](README.md)

A catalog is a store. Anyone with write access can add more apps to it, change the apps already in it, and give each app up to eight screenshots.

## Adding an app

- **Store → Add an app**, or **Builder → Catalog → Add an app**, opens an empty publish form in the Builder.
- Choose the installer folder, check the detected command, fill in the name and version, and publish. The app appears in the Store as soon as the catalog is updated.
- From an app's Store page, **Edit this app** opens the edit dialog and **New version** opens the publish form filled in from the current version.

## Screenshots

- In the publish form and in the edit dialog, use **Add screenshots** or drop PNG, JPEG or WebP files onto the screenshot area.
- Each screenshot can have a caption (up to 140 characters). Use the arrow buttons to change the order and the remove button to take one out.
- The Store page of an app shows the screenshots in a gallery. Select one to open it full size; the arrow keys and the arrow buttons step through them, and Escape closes the viewer.

## How screenshots are stored

- Before upload, the app re-encodes each image. This removes camera, location and other embedded details. Images wider than 2560 pixels are scaled down.
- Each image is encrypted with the catalog password (AES-256-GCM, the same as packages) and stored as its own image in the registry, under a random-looking tag. Its size is rounded up to the same size buckets as packages.
- The catalog stores only the tag, digest, size, format, dimensions and caption, and the catalog itself is encrypted. The registry never sees an image or a caption.
- Images are checked by their content, not their file name: anything that is not PNG, JPEG or WebP is refused. One image can be at most 8 MB after re-encoding.

## Failure modes

- **"A package can have up to 8 screenshots."** Extra images are left out. Remove some before adding more.
- **"is not a PNG, JPEG or WebP image."** The file's content is a different format. Convert it first.
- **"Screenshot could not be loaded"** in the gallery means the image could not be downloaded or decrypted, for example because the registry is offline. The rest of the app page still works.
- Removing a screenshot takes it out of the catalog. The encrypted image stays in the registry until the repository is cleaned up.

## Known limits

- **Second destination.** When it is set up, each screenshot is also uploaded there as the same encrypted file, and Copy everything now copies any screenshot that has no copy yet. When the registry is unavailable, the gallery loads from the second destination; a copy whose checksum does not match the catalog is refused.

## Verification

- `test/screenshots.test.js`: round trip, encryption (no pixels or captions in any stored blob), padded sizes, wrong password refused, non-images and a ninth image refused, keep, rename, reorder and add after publishing.
- `test/e2e.js`: Add an app from the Store, publish with two screenshots through the real window, gallery and viewer in the Store, and removing and renaming in the edit dialog.
