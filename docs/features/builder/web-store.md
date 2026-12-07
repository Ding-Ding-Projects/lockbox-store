# Web store builder

[Back to the Builder](README.md)

The Builder's **Web store** tab turns your encrypted catalog into a small website that people on your home or office network can open in a browser, sign in to with a passcode, browse and download from. You design it like a page builder and the preview shows your real catalog while you work.

![Web store builder with the Hero block selected (demonstration data)](../../screenshots/web-builder-light.png)

## Designing the site

- **Start from a template:** Storefront, Minimal or Showcase. Each one is a set of pages and blocks you can change freely.
- **Pages:** add, rename, duplicate, delete, hide from the menu and set the address of each page. The home page is always `/`.
- **Blocks:** Hero, App grid, Featured app, Text, Screenshot gallery, Call to action, Questions and answers, Numbers, Spacer and Footer. Add one from the palette, drag it to a new place in the list (or press Alt+Up and Alt+Down), hide it, duplicate it or delete it.
- **Inspector:** select a block in the list or click it in the preview. Every setting is a real control: segmented buttons for choices, switches, sliders, steppers, a colour picker with swatches, image pickers and dropdowns for links and apps. Typing updates the preview as you type.
- **Site settings:** title, accent colour, light, dark or automatic theme, font, corner roundness, page width, motion and a logo.
- **Preview widths:** Desktop, Tablet and Phone.
- **Undo and redo:** the arrow buttons or Ctrl+Z and Ctrl+Y. Delete removes the selected block. The design saves itself a moment after each change.
- **Import and export:** save the design as a JSON file and load it on another computer.

The same renderer draws the preview and the hosted site, so what you see in the builder is what visitors get.

## Hosting it

![Host panel (demonstration data)](../../screenshots/web-builder-host-light.png)

Open the **Host** tab in the inspector.

1. Choose an empty folder and a port.
2. Pick what visitors can do: download installers, see screenshots, see install commands.
3. Choose whether the builder writes the catalog password and pull token into the folder's `.env` file for you (on by default). If you turn it off, fill in `.env` yourself from `.env.example`.
4. Press **Generate**. The folder gets the server, the site, a Dockerfile, `compose.yaml`, a README and a random visitor passcode, shown once with a copy button.
5. Press **Test it here** to run the store straight from the app, or **Start with Docker** to run `docker compose up -d --build`. Either way the builder waits until the store answers its health check and then shows its network links with Open and Copy buttons.

## Security

- The catalog password and registry token stay on the computer that runs the store. Visitors only ever see the passcode screen, the site and sanitized package details.
- Downloads are decrypted and checked on the server before they are offered, and file paths are checked so nothing outside the package can be served.
- Sign-in attempts are limited to 10 per minute per address, the session cookie is signed, and every page is served with a strict content security policy.
- The `.env` file is written with owner-only permissions and is listed in `.gitignore` and `.dockerignore`.
- The store listens on your local network. **Do not expose it to the internet.**

## Failure modes

- Generate refuses a folder that already holds other files, so it never overwrites your work.
- If the port is in use or Docker is not running, the builder shows the exact error and the last lines of the log.
- A wrong catalog password in `.env` makes the store start but show no apps; the server log says why.

## Verification

- `test/webstore.test.js` checks design validation and the templates, then generates a store and runs it end to end against a fake registry: sign-in, catalog, screenshots and a verified download.
- `test/e2e.js` drives the real builder: the palette, live preview, editing, reordering, undo, site settings, phone width, Generate, Test it here with sign-in, the network links and Stop.
- With `LOCKBOX_E2E_DOCKER=1` and Docker running, `test/e2e.js` also presses **Start with Docker**: it builds the image, starts the container, waits for the health check, signs in and reads the catalog through the container, then removes the container, image and cache volume with `docker compose down -v --rmi local`. The test registry runs on the same computer, so the step points the store at it through `host.docker.internal`. Last passed on Docker Engine 29.9.3 (Docker Desktop on Windows 11).
