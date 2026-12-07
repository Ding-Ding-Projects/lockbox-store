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
3. Choose whether the builder writes the catalog password and pull token into the folder's `.env` file for you (on by default). If you turn it off, the store's `host.bat` asks for them on its first start.
4. Press **Generate web store**. The folder gets the server, the site, a Dockerfile, `compose.yaml`, `host.bat`, `host.ps1`, `host.sh`, a README and a random visitor passcode, shown once with a copy button.
5. Press **Test it here** to run the store straight from the app, or **Start with Docker** to run `docker compose up -d --build`. Either way the builder waits until the store answers its health check and then shows its network links with Open and Copy buttons.

### Updating a store

Change the design and press **Update web store** (the same button once a store is selected). The design, server and scripts are written again; the folder's `.env` is kept as it is, so the passcode, session secret, catalog password and any settings you added stay. Empty settings are filled from the app when it has them. Press **Restart** so visitors get the new design.

### Docker controls

![Docker controls and Your web stores (demonstration data)](../../screenshots/web-builder-stores-light.png)

- **Check status** asks Docker for the container's state and checks that the store answers on its port. Without Docker running it says so instead of failing.
- **Restart** starts the container if it is stopped, restarts it and waits up to two minutes for it to answer.
- **Stop** stops the container and keeps it, its cache and the folder.
- **Watch logs** follows the store's log in the box below; press it again to stop watching. The store keeps running.
- **Remove container** runs `docker compose down` after the two-key and slider confirmation. The folder, `.env`, design and cache volume are kept.

### Your web stores

Every store you generate is listed with its title, port, folder, state (Answering, Stopped, Created, Not created or Folder missing) and, when it answers, its links. **Work on this one** points the builder at that store; **Forget** only removes it from the list and leaves the folder and any container alone. Each store gets its own port and a container name with a tag made from its folder, so two stores never share a container, and Generate refuses a port another listed store already uses.

### host.bat in the store folder

The folder can be hosted without this app. On Windows double-click `host.bat` and pick a mode with the keyboard, or run it with an option:

| Option | What it does |
| --- | --- |
| `--detached` | Checks Docker and Docker Compose, asks for any missing settings, builds and starts the store in the background, waits up to three minutes for its health check and prints the network links. Exits non-zero with the last log lines when it does not answer. |
| `--logs` | Starts the store if it is not answering, then shows a live view: container state, health, link and the latest log lines, redrawn every two seconds. Keys: F pauses or follows, R restarts, S stops the store, Q leaves the view and keeps the store running. |
| `--status` | Prints the container state and whether it answers, with the links. |
| `--stop` | Stops the store and keeps its container and cache. |
| `--setup` | Asks for every setting again. |

Setup asks only for what is missing, shows defaults in brackets, hides passwords and tokens while you type, makes a passcode and session secret when you leave them empty, and shows a review with Save, Back and Quit before it writes `.env` (UTF-8 without a byte order mark). Without a console it reads the same names from environment variables and stops with the names that are still missing. `host.sh` does the same on Linux and macOS.

### What this hosted store still lacks

| Duty | State |
| --- | --- |
| Generated folder with Dockerfile, `compose.yaml` and health check | Done |
| `host.bat` with detached mode, live log view and keyboard menu | Done (checked by running it without a console; the live view has not been driven against a running Docker engine on this computer, because Docker Desktop was not running) |
| Interactive setup instead of hand-editing `.env` | Done as line-by-line prompts with a review; arrow-key menus and live validation are not built |
| Update in place, Docker controls, several stores on their own ports | Done |
| A published container image built by the release workflow | Not started: the image is built locally from the folder |
| Hosting on another computer over SSH | Not started |
| Tailscale sign-in page beside the store | Not started |
| Appliance OS image, VirtualBox, VMware, USB and Raspberry Pi targets | Not started |
| AWS hosting behind a load balancer | Not started |
| Portable setup wizard for the store | Not started |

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
- `test/e2e.js` drives the real builder: the palette, live preview, editing, reordering, undo, site settings, phone width, Generate, Test it here with sign-in, the network links and Stop, then the host scripts in the folder, Update web store keeping `.env`, the stores list, Check status and the refused port clash.
- With `LOCKBOX_E2E_DOCKER=1` and Docker running, `test/e2e.js` also presses **Start with Docker**: it builds the image, starts the container, waits for the health check, signs in and reads the catalog through the container, then removes the container, image and cache volume with `docker compose down -v --rmi local`. The test registry runs on the same computer, so the step points the store at it through `host.docker.internal`. Last passed on Docker Engine 29.9.3 (Docker Desktop on Windows 11).
