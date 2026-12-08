'use strict';
// End-to-end run of the real app window against a local test registry.
// Start with: npm run e2e   (sets LOCKBOX_E2E=1)
// It publishes two packages whose installers are small .cmd files, then drives
// the actual renderer: unlock, select both, install as a queue, check the
// Installed tab, edit a package in the Builder catalog, and remove one.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { RegistryClient } = require('../src/core/registry');
const lockbox = require('../src/core/lockbox');
const { startFakeRegistry } = require('./fake-registry');
const http = require('node:http');
const { fakeGitHub } = require('./fake-github');

// Serves the in-memory GitHub stand-in over local HTTP for the main process.
async function startGitHubServer() {
  const gh = fakeGitHub();
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const up = req.url.startsWith('/__uploads');
    const url = `https://${up ? 'uploads.github.com' : 'api.github.com'}${up ? req.url.slice('/__uploads'.length) : req.url}`;
    const r = await gh.fetchImpl(url, { method: req.method, headers: { Authorization: req.headers.authorization || '' }, body: chunks.length ? Buffer.concat(chunks) : undefined });
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { gh, base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function runE2E(win, app) {
  const results = [];
  const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
  const js = (code) => win.webContents.executeJavaScript(code);
  async function until(code, label, ms = 60000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await js(code)) return true; await sleep(250); }
    // Say what the window was showing, so a timeout explains itself.
    const shown = await js(`[...document.querySelectorAll('#toasts .toast, [role=alert], dialog[open] [id$="-err"], dialog[open] [id$="-result"]')].map((e) => e.textContent.trim()).filter(Boolean).slice(-4).join(' | ')`).catch(() => '');
    throw new Error(`Timed out waiting for ${label}${shown ? `; the window shows: ${shown.slice(0, 400)}` : ''}`);
  }
  const reg = await startFakeRegistry();
  const ghs = await startGitHubServer();
  process.env.LOCKBOX_GH_TOKEN = 'gh-token';
  process.env.LOCKBOX_GH_BASE = ghs.base;
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-e2e-'));
  try {
    const marker = path.join(work, 'ran.txt');
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    for (const [id, name] of [['alpha', 'Alpha Tool'], ['beta', 'Beta Tool']]) {
      const src = path.join(work, id);
      await fsp.mkdir(src);
      await fsp.writeFile(path.join(src, 'install.cmd'), `@echo off\r\necho %~1 ${id}>>"${marker}"\r\nexit /b 0\r\n`);
      await lockbox.publishPackage({ client: writer, repo: 'alice/catalog', password: 'e2e password', sourceDir: src, catalogName: 'E2E', meta: { id, name, version: '1.0.0', command: 'install.cmd', args: '/quiet', successCodes: '0' } });
    }

    await js(`document.querySelector('#wizard').open && document.querySelector('#wiz-skip').click(); true`);
    await js(`(() => {
      const set = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input')); };
      set('#u-registry', ${JSON.stringify(reg.host)}); set('#u-repo', 'alice/catalog'); set('#u-password', 'e2e password');
      document.querySelector('#unlock-form').requestSubmit(document.querySelector('#unlock-form [type=submit]'));
      return true; })()`);
    await until(`!document.querySelector('#store-body').hidden && document.querySelectorAll('#pkg-list .pick').length === 2`, 'catalog to unlock');
    check('unlock shows both packages', true);

    await js(`document.querySelectorAll('#pkg-list .pick').forEach((c) => c.click()); true`);
    check('bulk bar counts the selection', await js(`!document.querySelector('#store-bulk').hidden && /2/.test(document.querySelector('#store-bulk-n').textContent)`));
    await js(`document.querySelector('#store-bulk-install').click(); true`);
    await until(`!document.querySelector('#takeover').hidden`, 'queue to finish', 120000);
    check('queue result screen is a success', await js(`document.querySelector('#takeover').classList.contains('success')`), await js(`document.querySelector('#to-title').textContent`));
    const ran = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '';
    check('both installers ran with their arguments', /\/quiet alpha/.test(ran) && /\/quiet beta/.test(ran), ran.replace(/\r?\n/g, ' | '));
    await js(`document.querySelector('#to-close').click(); true`);

    await js(`document.querySelector('[data-stab=installed]').click(); true`);
    await until(`document.querySelectorAll('#installed-rows tr').length === 2`, 'installed rows');
    check('Installed tab lists both packages', await js(`[...document.querySelectorAll('#installed-rows tr')].every((tr) => /Up to date/.test(tr.textContent))`));
    check('install history recorded two runs', await js(`document.querySelectorAll('#hist-list li').length === 2`));

    await js(`document.querySelector('.rail-item[data-view=builder]').click(); document.querySelector('#bt-catalog').click(); true`);
    await until(`!document.querySelector('#mgr-body').hidden && document.querySelectorAll('#mgr-rows tr').length === 2`, 'catalog table');
    check('Builder catalog lists both packages', true);
    await js(`(() => { const c = document.querySelector('#mgr-creds'); c.open = true;
      document.querySelector('#c-user').value = ${JSON.stringify(reg.user)}; document.querySelector('#c-token').value = ${JSON.stringify(reg.token)};
      document.querySelector('#mgr-rows tr button').click(); return true; })()`);
    await until(`document.querySelector('#edit-dlg').open`, 'edit dialog');
    await js(`(() => { document.querySelector('#e-args').value = '/quiet /norestart'; document.querySelector('#e-desc').value = 'Edited by the end-to-end run';
      document.querySelector('#edit-form').requestSubmit(document.querySelector('#e-save')); return true; })()`);
    await until(`!document.querySelector('#edit-dlg').open`, 'edit to save', 60000);
    const reader = new RegistryClient({ host: reg.host });
    let stored = await lockbox.readCatalog(reader, 'alice/catalog', 'e2e password');
    const alpha = stored.packages.find((p) => p.id === 'alpha');
    check('edit saved into the encrypted catalog', alpha.install?.args === '/quiet /norestart' && alpha.description === 'Edited by the end-to-end run', JSON.stringify(alpha.install));
    check('edited row is marked', await js(`/Edited/.test(document.querySelector('#mgr-rows tr').textContent)`));

    await js(`[...document.querySelectorAll('#mgr-rows tr')].find((tr) => /Beta/.test(tr.textContent)).querySelector('.danger-text').click(); true`);
    await until(`!!document.querySelector('.supercf')`, 'remove confirmation');
    check('remove confirmation names the package', await js(`/Beta Tool 1\\.0\\.0/.test(document.querySelector('#sc-title').textContent)`), await js(`document.querySelector('#sc-title').textContent`));
    check('remove waits for both keys and a full slide', await js(`document.querySelector('.sc-slider').disabled && document.querySelectorAll('#mgr-rows tr').length === 2`));
    await js(`(() => { const k = document.querySelectorAll('.sc-key'); k[0].click(); k[1].click(); const s = document.querySelector('.sc-slider'); s.value = '100'; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); return true; })()`);
    await until(`!document.querySelector('.supercf') && document.querySelectorAll('#mgr-rows tr').length === 1`, 'remove to finish');
    stored = await lockbox.readCatalog(reader, 'alice/catalog', 'e2e password');
    check('remove took the package out of the catalog', stored.packages.length === 1 && stored.packages[0].id === 'alpha');

    // Run the edited command through the Store to prove the override is used.
    await fsp.rm(marker, { force: true });
    await js(`document.querySelector('.rail-item[data-view=store]').click(); document.querySelector('[data-stab=all]').click(); document.querySelector('#pkg-list .pkg').click(); true`);
    await until(`document.querySelector('#install-btn')`, 'detail panel');
    await js(`document.querySelector('#install-btn').click(); true`);
    await until(`!document.querySelector('#takeover').hidden`, 'single install', 60000);
    const ran2 = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : '';
    check('reinstall runs the edited arguments', /\/quiet alpha/.test(ran2) && (await js(`/norestart/.test(document.querySelector('#to-facts').textContent)`)), ran2.trim());

    await js(`document.querySelector('#takeover').hidden || document.querySelector('#to-close').click(); true`);

    // Visual builder: file cards, detection, argument chips and the Test button.
    const vsrc = path.join(work, 'visual');
    await fsp.mkdir(vsrc);
    await fsp.writeFile(path.join(vsrc, 'setup.exe'), Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64), Buffer.from('Nullsoft Install System'), Buffer.alloc(64)]));
    await fsp.writeFile(path.join(vsrc, 'tool.cmd'), `@echo off\r\necho visual test %*\r\nif "%~2"=="/fail" exit /b 7\r\nexit /b 0\r\n`);
    await js(`document.querySelector('#bt-publish').click(); (() => { const f = document.querySelector('#b-folder'); f.value = ${JSON.stringify(vsrc)}; f.dispatchEvent(new Event('change')); return true; })()`);
    await until(`document.querySelectorAll('#vb-files .vb-file').length === 2 && /NSIS/.test(document.querySelector('#vb-files').textContent)`, 'file cards with detection');
    check('visual builder shows file cards and detects NSIS', true, await js(`document.querySelector('#vb-files').textContent.replace(/\\s+/g, ' ').slice(0, 160)`));
    check('the setup.exe card is chosen and gets /S', await js(`document.querySelector('#b-command').value === 'setup.exe' && document.querySelector('#b-args').value === '/S' && /Nullsoft|NSIS/.test(document.querySelector('#vb-detect').textContent)`));
    await until(`!document.querySelector('#vb-opts').hidden && document.querySelector('#opt-ncrc')`, 'NSIS options');
    await js(`(() => { document.querySelector('#opt-ncrc').click(); const d = document.querySelector('#opt-dir'); d.value = 'C:/Apps/Npp Test'; d.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(100);
    await js(`(() => { document.querySelector('#vb-extra').open = true; document.querySelector('#vx-style').value = 'slash'; const n = document.querySelector('#vx-name'); n.value = 'NoPrereqs'; n.dispatchEvent(new Event('input')); document.querySelector('#vx-add').click(); return true; })()`);
    check('options builder writes NSIS switches with /D= last', await js(`document.querySelector('#b-args').value === '/S /NCRC /NoPrereqs /D=C:/Apps/Npp Test'`), await js(`document.querySelector('#b-args').value`));
    check('install folder has a folder browser and common locations', await js(`!!document.querySelector('.opt-folder .opt-pathrow button.tonal') && document.querySelectorAll('.opt-folder .opt-places .chip').length >= 3`));
    await js(`[...document.querySelectorAll('.opt-folder .opt-places .chip')].find((c) => c.textContent === 'Program Files').click(); true`);
    await sleep(100);
    check('a location chip sets the install folder, keeps other switches, /D= still last', await js(`(() => { const a = document.querySelector('#b-args').value; return a.endsWith('/D=%ProgramFiles%' + String.fromCharCode(92) + 'visual') && a.includes('/NoPrereqs') && document.querySelector('.opt-folder .chip.sel') !== null; })()`), await js(`document.querySelector('#b-args').value`));
    await js(`document.querySelector('#b-nolaunch').click(); true`);
    check('install only can be switched on for the package', await js(`document.querySelector('#b-nolaunch').checked`));
    await js(`[...document.querySelectorAll('#vb-files .vb-file')].find((b) => /tool\\.cmd/.test(b.textContent)).click(); true`);
    await until(`document.querySelector('#b-command').value === 'tool.cmd'`, 'tool.cmd chosen');
    await js(`(() => { const b = document.querySelector('#b-args'); b.value = ''; b.dispatchEvent(new Event('input')); const a = document.querySelector('#vb-add'); a.value = '/quiet /log'; document.querySelector('#vb-add-btn').click(); return true; })()`);
    check('switching to a script unticks administrator', await js(`!document.querySelector('#b-admin').checked`));
    check('argument chips build the command line', await js(`document.querySelectorAll('#vb-args .argchip').length === 2 && document.querySelector('#b-args').value === '/quiet /log' && /tool\\.cmd \\/quiet \\/log/.test(document.querySelector('#b-preview').textContent)`), await js(`document.querySelector('#b-preview').textContent`));
    await js(`document.querySelector('#vb-test').click(); true`);
    await until(`document.querySelector('#test-dlg').open`, 'test confirmation');
    await js(`document.querySelector('#td-go').click(); true`);
    await until(`document.querySelector('#vb-result').classList.contains('ok') || document.querySelector('#vb-result').classList.contains('bad')`, 'test result', 60000);
    check('Test runs the command and passes', await js(`document.querySelector('#vb-result').classList.contains('ok') && /visual test \\/quiet \\/log/.test(document.querySelector('#vb-console').textContent)`), await js(`document.querySelector('#vb-console').textContent.replace(/\\s+/g, ' ')`));
    await js(`(() => { const l = document.querySelectorAll('#vb-args .x'); l[l.length - 1].click(); const a = document.querySelector('#vb-add'); a.value = '/fail'; document.querySelector('#vb-add-btn').click(); document.querySelector('#vb-test').click(); document.querySelector('#td-go').click(); return true; })()`);
    await until(`document.querySelector('#vb-result').classList.contains('bad')`, 'failing test', 60000);
    check('a failing exit code is reported', await js(`/7/.test(document.querySelector('#vb-result').textContent)`), await js(`document.querySelector('#vb-result').textContent.replace(/\\s+/g, ' ')`));

    // Add an app from the Store, with screenshots, then see them in the Store gallery.
    await js(`document.querySelector('.rail-item[data-view=store]').click(); document.querySelector('#store-add').click(); true`);
    check('Add an app opens an empty publish form', await js(`!document.querySelector('#view-builder').hidden && !document.querySelector('#btab-publish').hidden && document.querySelector('#b-name').value === '' && document.querySelector('#b-folder').value === ''`));
    const gsrc = path.join(work, 'gamma');
    await fsp.mkdir(gsrc);
    await fsp.writeFile(path.join(gsrc, 'install.cmd'), `@echo off\r\nexit /b 0\r\n`);
    const { nativeImage } = require('electron');
    const pngPaths = [];
    for (const [i, rgb] of [[0, [200, 40, 120]], [1, [30, 160, 90]]]) {
      const w = 320; const h = 200; const buf = Buffer.alloc(w * h * 4);
      for (let k = 0; k < w * h; k += 1) { buf[k * 4] = rgb[2]; buf[k * 4 + 1] = rgb[1]; buf[k * 4 + 2] = rgb[0]; buf[k * 4 + 3] = 255; }
      const file = path.join(work, `shot-${i}.png`);
      await fsp.writeFile(file, nativeImage.createFromBitmap(buf, { width: w, height: h }).toPNG());
      pngPaths.push(file);
    }
    await js(`(async () => {
      const set = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input')); };
      const f = document.querySelector('#b-folder'); f.value = ${JSON.stringify(gsrc)}; f.dispatchEvent(new Event('change'));
      set('#b-name', 'Gamma Tool'); set('#b-id', 'gamma'); set('#b-version', '1.0.0'); set('#b-publisher', 'E2E');
      set('#b-registry', ${JSON.stringify(reg.host)}); set('#b-repo', 'alice/catalog'); set('#b-user', ${JSON.stringify(reg.user)}); set('#b-token', ${JSON.stringify(reg.token)}); set('#b-password', 'e2e password');
      const r = await window.lockbox.shotsFromPaths(${JSON.stringify(pngPaths)});
      if (!r.ok) throw new Error(r.error.message);
      builderShots.items.push(...r.value.map((p, i) => ({ token: p.token, preview: p.preview, caption: i === 0 ? 'Gamma main window' : '', width: p.width, height: p.height })));
      builderShots.render();
      return true; })()`);
    await until(`document.querySelector('#b-command').value === 'install.cmd'`, 'gamma folder scan');
    check('screenshot editor shows two tiles with previews', await js(`document.querySelectorAll('#b-shots .shot').length === 2 && document.querySelector('#b-shots .shot img').src.startsWith('data:image/')`));
    await js(`document.querySelector('#builder-form').requestSubmit(); true`);
    await until(`!document.querySelector('#takeover').hidden`, 'publish with screenshots', 90000);
    check('publishing with screenshots succeeds', await js(`document.querySelector('#takeover').classList.contains('success') && /Screenshots/.test(document.querySelector('#to-facts').textContent)`), await js(`document.querySelector('#to-title').textContent + ' ' + document.querySelector('#to-facts').textContent + ' ' + document.querySelector('#b-err').textContent`));
    await js(`document.querySelector('#to-close').click(); true`);
    const withShots = (await lockbox.readCatalog(writer, 'alice/catalog', 'e2e password')).packages.find((x) => x.id === 'gamma');
    check('catalog lists the screenshots with their caption', withShots?.screenshots?.length === 2 && withShots.screenshots[0].caption === 'Gamma main window', JSON.stringify(withShots?.screenshots));
    check('no screenshot pixels or captions in the registry in the clear', [...reg.blobs.values()].every((b) => !b.includes(Buffer.from('Gamma main window'))));
    await js(`document.querySelector('.rail-item[data-view=store]').click(); document.querySelector('[data-stab=all]').click(); [...document.querySelectorAll('#pkg-list .pkg')].find((p) => /Gamma/.test(p.textContent)).click(); true`);
    await until(`document.querySelectorAll('#detail .gal-item img').length === 2 && [...document.querySelectorAll('#detail .gal-item img')].every((i) => i.src.startsWith('data:image/'))`, 'store gallery', 30000);
    check('Store detail shows the decrypted screenshots', true);
    check('Store detail offers Edit this app and New version', await js(`!!document.querySelector('#detail-edit') && !!document.querySelector('#detail-newver')`));
    await js(`document.querySelector('#detail .gal-item').click(); true`);
    await until(`document.querySelector('#shot-dlg').open && document.querySelector('#shot-img').src.startsWith('data:image/')`, 'lightbox');
    await js(`document.querySelector('#shot-next').click(); true`);
    check('lightbox opens and steps to the next screenshot', await js(`document.querySelector('#shot-n').textContent === '2 / 2' && document.querySelector('#shot-prev').disabled === false`));
    await js(`document.querySelector('#shot-dlg').close(); document.querySelector('#detail-edit').click(); true`);
    await until(`document.querySelector('#edit-dlg').open && document.querySelectorAll('#e-shots .shot').length === 2`, 'edit dialog screenshots');
    await js(`(() => { document.querySelectorAll('#e-shots .shot .danger-text')[1].click(); const c = document.querySelector('#e-shots .shot-cap'); c.value = 'Renamed caption'; c.dispatchEvent(new Event('input')); document.querySelector('#edit-form').requestSubmit(document.querySelector('#e-save')); return true; })()`);
    await until(`!document.querySelector('#edit-dlg').open`, 'edit save', 60000);
    const edited = (await lockbox.readCatalog(writer, 'alice/catalog', 'e2e password')).packages.find((x) => x.id === 'gamma');
    check('edit removes a screenshot and renames another', edited?.screenshots?.length === 1 && edited.screenshots[0].caption === 'Renamed caption', JSON.stringify(edited?.screenshots));

    // Accent colour: presets, the picker and the rainbow all retint the app and are saved.
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); true`);
    await until(`document.querySelectorAll('#s-accent .ap-sw').length === 9`, 'accent swatches');
    await js(`document.querySelector('#s-accent .ap-sw[aria-label="#b3261e"]').click(); true`);
    await until(`getComputedStyle(document.documentElement).getPropertyValue('--hue').trim() === '3'`, 'preset hue', 5000).catch(() => {});
    check('a preset accent sets the hue every colour is derived from', await js(`getComputedStyle(document.documentElement).getPropertyValue('--hue').trim() === '3'`), await js(`getComputedStyle(document.documentElement).getPropertyValue('--hue')`));
    await js(`[...document.querySelectorAll('#s-accent .seg button')].find((b) => b.textContent === 'Any colour').click(); true`);
    await until(`!!document.querySelector('#s-accent .ap-field')`, 'colour picker');
    await js(`(() => { const h = document.querySelector('#s-accent .ap-hex'); h.value = '#00aa88'; h.dispatchEvent(new Event('change')); return true; })()`);
    await js(`document.querySelector('#s-accent .ap-sw-rainbow').click(); true`);
    await until(`document.documentElement.dataset.accent === 'rainbow' && !!document.querySelector('#s-accent .ap-rainbow')`, 'rainbow');
    await js(`[...document.querySelectorAll('#s-accent .ap-rainbow .seg button')].find((b) => b.textContent === 'Bounce').click(); true`);
    await js(`[...document.querySelectorAll('#s-accent .ap-rainbow .seg button')].find((b) => b.textContent === 'Cool').click(); true`);
    await new Promise((r) => setTimeout(r, 600));
    const ap = JSON.parse(await js(`window.lockbox.getSettings().then((r) => JSON.stringify(r.value.settings.appearance))`));
    check('the picker colour and the rainbow are saved', ap.mode === 'rainbow' && ap.color === '#00aa88' && ap.lap === 8 && ap.dir === 'alternate' && ap.range === 'cool' && (await js(`getComputedStyle(document.documentElement).animationDirection`)) === 'alternate', JSON.stringify(ap));
    // History: the quick run of changes above is one entry holding the look from before it; Restore brings that back and keeps the rainbow.
    const h1 = JSON.parse(await js(`window.lockbox.getSettings().then((r) => JSON.stringify(r.value.settings.appearanceHistory))`));
    await js(`(() => { const d = document.querySelector('#s-accent .ap-history'); d.open = true; return true; })()`);
    await until(`document.querySelectorAll('#s-accent .ap-hist li').length === 1`, 'history entry');
    await js(`document.querySelector('#s-accent .ap-hist li button').click(); true`);
    await until(`document.documentElement.dataset.accent === 'on'`, 'restored accent');
    await new Promise((r) => setTimeout(r, 400));
    const s2 = JSON.parse(await js(`window.lockbox.getSettings().then((r) => JSON.stringify(r.value.settings))`));
    check('History records the look before a change, and Restore brings it back while keeping the replaced look', h1.length === 1 && h1[0].before.color === '#2f5fb3' && h1[0].before.mode === 'preset' && s2.appearance.mode === 'preset' && s2.appearance.color === '#2f5fb3' && s2.appearanceHistory[0]?.before.mode === 'rainbow' && (await js(`document.querySelectorAll('#s-accent .ap-hist li').length`)) === 2, JSON.stringify({ h1, now: s2.appearance, h2: s2.appearanceHistory }));
    await js(`document.querySelector('#s-accent .ap-sw[aria-label="#2f5fb3"]').click(); true`);
    const strayNull = `/(^|\\n)\\s*(null|undefined)\\s*(\\n|$)/.test(document.querySelector('#main').innerText)`;
    const settingsNull = await js(strayNull);
    await js(`document.querySelector('.rail-item[data-view=store]').click(); document.querySelector('#pkg-list .pkg, .pkg')?.click(); true`);
    await new Promise((r) => setTimeout(r, 300));
    const nullWhere = `[...document.querySelectorAll('#main *')].filter((n) => n.offsetParent && [...n.childNodes].some((c) => c.nodeType === 3 && /^\s*(null|undefined)\s*$/.test(c.textContent))).map((n) => n.id || n.className || n.tagName).join(', ')`;
    const storeNull = await js(strayNull);
    check('no stray null or undefined text in Settings or the Store', !settingsNull && !storeNull, `${settingsNull ? 'settings ' : ''}${storeNull ? `store: ${await js(nullWhere)}` : ''}`);

    // Web store builder: blocks, inspector, live preview, generate and test.
    await js(`document.querySelector('.rail-item[data-view=builder]').click(); document.querySelector('#bt-web').click(); true`);
    await until(`document.querySelectorAll('#wsb-palette .wsb-pal').length === 10 && document.querySelectorAll('#wsb-layers li[data-id]').length > 0`, 'web store builder');
    check('web store builder shows pages, blocks and a palette of 10 block types', true, await js(`[...document.querySelectorAll('#wsb-layers li[data-id]')].map((li) => li.textContent.trim().slice(0, 20)).join(' | ')`));
    const previewFrame = () => win.webContents.mainFrame.framesInSubtree.find((f) => /webstore-preview\.html/.test(f.url));
    const pjs = async (code) => previewFrame().executeJavaScript(code);
    await until(`!!document.querySelector('#wsb-frame')`, 'preview frame');
    const pwait = async (code, label, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (previewFrame() && await pjs(code)) return true; } catch { /* frame loading */ } await sleep(250); } throw new Error(`Timed out waiting for ${label}`); };
    await pwait(`document.querySelectorAll('[data-block-type]').length > 0 && /Alpha Tool|Gamma Tool/.test(document.body.textContent)`, 'preview with the real catalog');
    check('live preview renders the real catalog', true);
    const before = await js(`document.querySelectorAll('#wsb-layers li[data-id]').length`);
    await js(`document.querySelector('#wsb-palette [data-type="text"]').click(); true`);
    await until(`document.querySelectorAll('#wsb-layers li[data-id]').length === ${before + 1}`, 'block added');
    check('adding a block selects it and opens its inspector', await js(`/Text/.test(document.querySelector('#wsb-inspector .wsb-ihead').textContent) && !!document.querySelector('#wsb-layers li.sel')`));
    await js(`document.querySelector('#wsb-layers li[data-id^="hero"] .wsb-lname').click(); true`);
    check('selecting the hero keeps it selected and shows its dropdowns', await js(`!!document.querySelector('#wsb-layers li.sel[data-id^="hero"]') && !!document.querySelector('#wsb-inspector select') && window.siteBuilder.state.selected.startsWith('hero')`));
    await js(`[...document.querySelectorAll('#wsb-layers li[data-id^="text"] .wsb-lname')].pop().click(); true`);
    await js(`(() => { const i = document.querySelector('#wsb-inspector input'); i.value = 'Hello from the end-to-end run'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); return true; })()`);
    await pwait(`/Hello from the end-to-end run/.test(document.body.textContent)`, 'preview text update');
    check('typing in the inspector updates the live preview', true);
    const order1 = await js(`[...document.querySelectorAll('#wsb-layers li[data-id]')].map((li) => li.dataset.id).join(',')`);
    await js(`document.querySelector('#wsb-layers li.sel button[aria-label^="Move"][aria-label$="up"]').click(); true`);
    const order2 = await js(`[...document.querySelectorAll('#wsb-layers li[data-id]')].map((li) => li.dataset.id).join(',')`);
    check('a block moves up in the list', order1 !== order2 && order1.split(',').length === order2.split(',').length);
    await js(`document.querySelector('#wsb-undo').click(); true`);
    check('undo puts it back', (await js(`[...document.querySelectorAll('#wsb-layers li[data-id]')].map((li) => li.dataset.id).join(',')`)) === order1);
    await js(`document.querySelector('#wsb-it-site').click(); true`);
    await js(`(() => { const i = document.querySelector('#wsb-inspector input'); i.value = 'E2E Web Store'; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); [...document.querySelectorAll('#wsb-inspector .wsb-seg button')].find((b) => b.textContent === 'Dark').click(); return true; })()`);
    await pwait(`document.querySelector('.ws-root').dataset.theme === 'dark' && /E2E Web Store/.test(document.querySelector('.ws-brand').textContent)`, 'site settings in preview');
    check('site name and dark theme reach the preview', true);
    await js(`(() => { document.querySelector('#wsb-widths [data-w="390px"]').click(); return true; })()`);
    await until(`document.querySelector('#wsb-frame-wrap').getBoundingClientRect().width <= 392`, 'phone width', 5000).catch(() => {});
    check('phone width narrows the preview', await js(`document.querySelector('#wsb-frame-wrap').getBoundingClientRect().width <= 392`), await js(`String(document.querySelector('#wsb-frame-wrap').getBoundingClientRect().width)`));
    const wsDir = path.join(work, 'webstore');
    const wsPort = 21000 + Math.floor(Math.random() * 20000);
    await js(`(() => { document.querySelector('#wsb-it-host').click(); return true; })()`);
    await js(`(() => {
      const ins = document.querySelectorAll('#wsb-inspector input');
      const folder = document.querySelector('#wsb-inspector input[aria-label="Web store folder"]'); folder.value = ${JSON.stringify(wsDir)}; folder.dispatchEvent(new Event('change'));
      const port = document.querySelector('#wsb-inspector input[aria-label="port"]'); port.value = '${wsPort}'; port.dispatchEvent(new Event('change'));
      const pass = document.querySelector('#wsb-inspector input[aria-label="Passcode"]'); pass.value = 'e2e-passcode-42'; pass.dispatchEvent(new Event('change'));
      document.querySelector('#wsb-generate').click(); return true; })()`);
    await until(`!!document.querySelector('#wsb-passcode')`, 'web store generated', 30000);
    check('Generate writes the store folder', fs.existsSync(path.join(wsDir, 'server.js')) && fs.existsSync(path.join(wsDir, 'compose.yaml')) && /E2E Web Store/.test(fs.readFileSync(path.join(wsDir, 'site.json'), 'utf8')), await js(`document.querySelector('#wsb-result').textContent.slice(0, 200)`));
    await js(`document.querySelector('#wsb-test').click(); true`);
    await until(`!!document.querySelector('.wsb-live')`, 'test store running', 40000);
    const base = `http://127.0.0.1:${wsPort}`;
    const login = await fetch(`${base}/login`, { method: 'POST', body: 'passcode=e2e-passcode-42', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, redirect: 'manual' });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    const wsCat = cookie ? await (await fetch(`${base}/api/catalog`, { headers: { cookie } })).json() : {};
    check('Test it here runs the store and it serves the catalog after sign-in', Array.isArray(wsCat.packages) && wsCat.packages.some((x) => x.name === 'Gamma Tool'), JSON.stringify(wsCat).slice(0, 200));
    check('the running store lists its LAN links', await js(`document.querySelectorAll('.wsb-live .wsb-url').length >= 1`), await js(`document.querySelector('.wsb-live').textContent.slice(0, 160)`));
    await js(`document.querySelector('#wsb-stop').click(); true`);
    await until(`!document.querySelector('.wsb-live')`, 'test store stopped', 15000);
    // Hosting tools: host.bat in the folder, update in place, Docker controls, the list of stores and port clashes.
    check('the store folder gets host.bat, host.ps1 and host.sh, and its README explains them', ['host.bat', 'host.ps1', 'host.sh'].every((f) => fs.existsSync(path.join(wsDir, f))) && /host\.bat --detached/.test(fs.readFileSync(path.join(wsDir, 'README.md'), 'utf8')) && /--logs/.test(fs.readFileSync(path.join(wsDir, 'host.ps1'), 'utf8')));
    const envBefore = fs.readFileSync(path.join(wsDir, '.env'), 'utf8');
    await js(`document.querySelector('#wsb-generate').textContent === 'Update web store' && document.querySelector('#wsb-generate').click(); true`);
    await until(`/Updated/.test(document.querySelector('#wsb-result').textContent)`, 'web store updated', 30000);
    const envAfter = fs.readFileSync(path.join(wsDir, '.env'), 'utf8');
    const secretOf = (t) => (/^SESSION_SECRET=(.*)$/m.exec(t) || [])[1];
    check('Update web store keeps the passcode and session secret in .env', /STORE_PASSCODE=e2e-passcode-42/.test(envAfter) && secretOf(envAfter) && secretOf(envAfter) === secretOf(envBefore), await js(`document.querySelector('#wsb-result').textContent.slice(0, 160)`));
    await until(`[...document.querySelectorAll('#wsb-stores .wsb-store')].some((li) => li.textContent.includes(${JSON.stringify(path.basename(wsDir))}))`, 'store listed', 15000);
    check('Your web stores lists the generated store with its port', await js(`[...document.querySelectorAll('#wsb-stores .wsb-store')].some((li) => li.textContent.includes(${JSON.stringify(path.basename(wsDir))}) && li.textContent.includes('Port ${wsPort}') && li.classList.contains('current'))`), await js(`document.querySelector('#wsb-stores').textContent.slice(0, 200)`));
    check('the Docker controls are there and enabled for a generated store', await js(`['#wsb-status', '#wsb-restart', '#wsb-docker-stop', '#wsb-logs', '#wsb-down'].every((s) => document.querySelector(s) && !document.querySelector(s).disabled)`));
    await js(`document.querySelector('#wsb-status').click(); true`);
    await until(`[...document.querySelectorAll('.toast')].some((t) => /Container: /.test(t.textContent) || /Docker/.test(t.textContent))`, 'status answer', 30000);
    check('Check status answers with the container state, with or without Docker running', true, await js(`[...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | ').slice(-200)`));
    const otherDir = path.join(work, 'webstore-two');
    await until(`!document.querySelector('#wsb-generate').disabled`, 'Generate usable again', 15000);
    await js(`(() => { const f = document.querySelector('#wsb-inspector input[aria-label="Web store folder"]'); f.value = ${JSON.stringify(otherDir)}; f.dispatchEvent(new Event('change')); document.querySelector('#wsb-generate').click(); return true; })()`);
    await until(`[...document.querySelectorAll('.toast')].some((t) => /already used by your web store/.test(t.textContent))`, 'port clash refused', 15000);
    check('a second store on the same port is refused and nothing is written', !fs.existsSync(path.join(otherDir, 'server.js')));
    await js(`(() => { const li = [...document.querySelectorAll('#wsb-stores .wsb-store')].find((x) => x.textContent.includes(${JSON.stringify(path.basename(wsDir))})); const b = [...li.querySelectorAll('button')].find((x) => /Work on this one|Selected/.test(x.textContent)); if (!b.disabled) b.click(); const f = document.querySelector('#wsb-inspector input[aria-label="Web store folder"]'); f.value = ${JSON.stringify(wsDir)}; f.dispatchEvent(new Event('change')); return true; })()`);
    check('the folder points back at the first store', await js(`document.querySelector('#wsb-inspector input[aria-label="Web store folder"]').value === ${JSON.stringify(wsDir)}`));
    // Opt-in: Start with Docker against a real Docker engine (LOCKBOX_E2E_DOCKER=1).
    // The test registry listens on this computer's loopback, so the container reaches it through host.docker.internal.
    if (process.env.LOCKBOX_E2E_DOCKER === '1') {
      const envFile = path.join(wsDir, '.env');
      fs.writeFileSync(envFile, fs.readFileSync(envFile, 'utf8').replace(/127[.]0[.]0[.]1/g, 'host.docker.internal'));
      try {
        await js(`document.querySelector('#wsb-docker').click(); true`);
        await until(`!!document.querySelector('.wsb-live')`, 'store running in Docker', 600000);
        const health = await (await fetch(`${base}/healthz`)).json();
        const dl = await fetch(`${base}/login`, { method: 'POST', body: 'passcode=e2e-passcode-42', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, redirect: 'manual' });
        const dc = (dl.headers.get('set-cookie') || '').split(';')[0];
        const dcat = dc ? await (await fetch(`${base}/api/catalog`, { headers: { cookie: dc } })).json() : {};
        const inspect = require('node:child_process').spawnSync('docker', ['compose', 'ps', '--format', 'json'], { cwd: wsDir, encoding: 'utf8' }).stdout;
        check('Start with Docker builds and runs the store container, and it serves the catalog after sign-in', health.ok === true && Array.isArray(dcat.packages) && dcat.packages.some((x) => x.name === 'Gamma Tool') && /running/i.test(inspect), JSON.stringify({ health, dcat: JSON.stringify(dcat).slice(0, 160), inspect: inspect.slice(0, 200) }));
      } finally {
        require('node:child_process').spawnSync('docker', ['compose', 'down', '-v', '--rmi', 'local'], { cwd: wsDir, encoding: 'utf8' });
      }
    }
    await js(`document.querySelector('#wsb-widths [data-w="100%"]').click(); true`);

    // Quick sign-in from a saved docker login, then assisted creation of a new catalog.
    const dcfg = path.join(work, 'docker');
    await fsp.mkdir(dcfg);
    await fsp.writeFile(path.join(dcfg, 'config.json'), JSON.stringify({ auths: { [new URL(reg.host).host]: { auth: Buffer.from(`${reg.user}:${reg.token}`).toString('base64') } } }));
    process.env.DOCKER_CONFIG = dcfg;
    await js(`document.querySelector('#mgr-create') ? true : true`);
    await js(`(async () => { await window.lockbox.setSettings({ registry: ${JSON.stringify(reg.host)} }); return true; })()`);
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); document.querySelector('#s-create').click(); true`);
    await until(`document.querySelector('#create-dlg').open && /alice/.test(document.querySelector('#cr-signed').textContent)`, 'quick sign-in found');
    check('quick sign-in finds the saved docker login', true, await js(`document.querySelector('#cr-signed').textContent`));
    await js(`(() => { const set = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input')); };
      document.querySelector('#cr-next').click();
      set('#cr-ns', 'alice'); set('#cr-name', 'created'); set('#cr-title', 'Made by the wizard');
      document.querySelector('#cr-next').click();
      set('#cr-pw', 'a long wizard password 1'); set('#cr-pw2', 'a long wizard password 1');
      document.querySelector('#cr-next').click(); return true; })()`);
    check('assisted creation reaches the summary', await js(`!document.querySelector('.cr-page[data-page="3"]').hidden && /alice\\/created/.test(document.querySelector('#cr-summary').textContent)`));
    await js(`document.querySelector('#cr-next').click(); true`);
    await until(`!document.querySelector('#takeover').hidden && /Catalog created/.test(document.querySelector('#to-title').textContent)`, 'catalog creation', 60000);
    const made = await lockbox.readCatalog(reader, 'alice/created', 'a long wizard password 1');
    check('assisted creation wrote an encrypted catalog that reads back', made && made.name === 'Made by the wizard' && made.packages.length === 0 && (await js(`document.querySelector('#takeover').classList.contains('success')`)), JSON.stringify(made) + ' ' + (await js(`document.querySelector('#to-title').textContent + ' ' + document.querySelector('#cr-stages').textContent`)));
    await js(`document.querySelector('#to-close').click(); true`);

    // Repository picker: lists repositories from the registry and checks access.
    await js(`document.querySelector('.rail-item[data-view=store]').click(); document.querySelector('#lock-btn').hidden || document.querySelector('#lock-btn').click(); true`);
    await until(`!document.querySelector('#unlock-form').hidden`, 'unlock form');
    await js(`(() => { const r = document.querySelector('#u-registry'); r.value = ${JSON.stringify(reg.host)}; document.querySelector('#u-repo').closest('.repo-field').querySelector(':scope > button').click(); return true; })()`);
    await until(`document.querySelector('#repo-dlg').open && document.querySelectorAll('#rp-list .rp-item:not(.skeleton)').length >= 2`, 'repository list');
    check('repository picker lists the registry repositories', await js(`/alice\\/catalog/.test(document.querySelector('#rp-list').textContent) && /alice\\/created/.test(document.querySelector('#rp-list').textContent)`), await js(`document.querySelector('#rp-list').textContent.slice(0, 200)`));
    await js(`[...document.querySelectorAll('#rp-list .rp-item')].find((li) => /alice\\/created/.test(li.textContent)).querySelector('button').click(); true`);
    await until(`/Lockbox data found/.test(document.querySelector('#rp-list').textContent)`, 'access check');
    check('access check shows read and write and the catalog', await js(`/Read and write/.test([...document.querySelectorAll('#rp-list .rp-item')].find((li) => /alice\\/created/.test(li.textContent)).textContent)`));
    await js(`[...document.querySelectorAll('#rp-list .rp-item')].find((li) => /alice\\/created/.test(li.textContent)).click(); document.querySelector('#rp-ok').click(); true`);
    check('choosing fills the repository field', await js(`!document.querySelector('#repo-dlg').open && document.querySelector('#u-repo').value === 'alice/created'`));

    // Second destination: sign-in status, create a private repository, turn it on, copy everything, install from it.
    await js(`(() => {
      const set = (s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input')); };
      set('#u-repo', 'alice/catalog'); set('#u-user', ''); set('#u-password', 'e2e password');
      document.querySelector('#unlock-form').requestSubmit(document.querySelector('#unlock-form [type=submit]'));
      return true; })()`);
    await until(`!document.querySelector('#store-body').hidden`, 'catalog to unlock again');
    await js(`document.querySelector('#to-close')?.click(); document.querySelector('.rail-item[data-view=settings]').click(); document.querySelector('#s-lfs').click(); true`);
    await until(`document.querySelector('#lfs-dlg').open && /alice/.test(document.querySelector('#lfs-who').textContent)`, 'GitHub sign-in status');
    check('second destination shows the GitHub sign-in', true, await js(`document.querySelector('#lfs-who').textContent`));
    await js(`window.confirm = () => true; (() => { const e = document.querySelector('#lfs-repo'); e.value = 'alice/vault-e2e'; e.dispatchEvent(new Event('input')); document.querySelector('#lfs-create').click(); return true; })()`);
    await until(`document.querySelectorAll('#lfs-facts li.ok').length === 3`, 'repository facts');
    check('a private repository is created and checked', ghs.gh.state.repos.get('alice/vault-e2e')?.private === true);
    await js(`document.querySelector('#lfs-enabled').checked = true; document.querySelector('#lfs-save').click(); true`);
    await until(`!document.querySelector('#lfs-copy').disabled`, 'second destination saved');
    const st = await js(`window.lockbox.getSettings().then((r) => r.value.settings)`);
    check('second destination is saved with a random release name', st.lfsEnabled === true && st.lfsRepository === 'alice/vault-e2e' && /^lbx-[0-9a-f]{12}$/.test(st.lfsPrefix), JSON.stringify({ e: st.lfsEnabled, r: st.lfsRepository, p: st.lfsPrefix }));
    await js(`Promise.all([window.lockbox.setSecret('pushToken', ${JSON.stringify(reg.token)}), window.lockbox.setSettings({ pushUser: ${JSON.stringify(reg.user)} })]).then(() => true)`);
    await js(`document.querySelector('#lfs-copy').click(); true`);
    await until(`(document.querySelectorAll('#lfs-results li').length >= 1 || document.querySelector('#lfs-err').textContent) && !document.querySelector('#lfs-copy').disabled`, 'copy everything');
    check('copy everything copies the catalog packages', await js(`/copied and verified/.test(document.querySelector('#lfs-results').textContent)`), await js(`document.querySelector('#lfs-results').textContent + ' ' + document.querySelector('#lfs-err').textContent`));
    const assets = ghs.gh.assets();
    check('only ciphertext reached GitHub', assets.length >= 2 && assets.every((a) => !a.bytes.includes(Buffer.from('Alpha Tool'))), assets.map((a) => a.name).join(', '));
    await js(`document.querySelector('#lfs-close').click(); true`);
    const loaded = await js(`window.lockbox.loadCatalog({}).then((r) => r.value)`);
    const alphaEntry = loaded.packages.find((x) => x.id === 'alpha');
    reg.manifests.delete(`alice/catalog@${alphaEntry.tag}`);
    const res = await js(`window.lockbox.install({ entry: ${JSON.stringify(alphaEntry)} }).then((r) => r.ok ? r.value : r.error)`);
    check('install falls back to the second destination when the registry copy is gone', res.ok === true && res.source === 'cheaplfs', JSON.stringify({ ok: res.ok, source: res.source, message: res.message }));
    // Funny levels: two sliders style the voice of every message; the message is kept word for word.
    const setLevel = (id, v) => js(`(() => { const s = document.querySelector('#${id}'); s.value = '${v}'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    const sample5 = await js(`document.querySelector('#s-funny-sample').textContent`);
    await setLevel('s-funny-en', 1);
    await sleep(300);
    const sample1 = await js(`document.querySelector('#s-funny-sample').textContent`);
    check('moving the English funny slider changes the sample line', sample1 !== sample5 && sample1.length > 0, `${sample5} -> ${sample1}`);
    check('the English funny level is saved', (await js(`window.lockbox.getSettings()`)).value.settings.funnyEn === 1);
    await js(`window.__testNotify('success', 'ZQF plain fact.'); true`);
    const plain = await js(`[...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).reverse().find((x) => x.includes('ZQF plain fact.')) || ''`);
    check('at level 1 a message carries only its facts', plain.replace('×', '').trim() === 'ZQF plain fact.', plain);
    await setLevel('s-funny-en', 5);
    await sleep(300);
    await js(`window.__testNotify('success', 'ZQF loud fact.'); true`);
    const loud = await js(`[...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).reverse().find((x) => x.includes('ZQF loud fact.')) || ''`);
    check('at level 5 the same kind of message gains a voice and keeps its facts word for word', loud.includes('ZQF loud fact.') && loud.replace('×', '').trim().length > 'ZQF loud fact.'.length + 5, loud);
    await setLevel('s-funny-yue', 2);
    await sleep(200);
    await js(`document.querySelector('#s-funny-yue-reset').click(); true`);
    await sleep(300);
    const lv = (await js(`window.lockbox.getSettings()`)).value.settings;
    check('the Cantonese reset puts only Cantonese back to 5', lv.funnyYue === 5 && lv.funnyEn === 5 && (await js(`document.querySelector('#s-funny-yue').value`)) === '5');
    const emojiOn = await js(`getComputedStyle(document.querySelector('#si-h'), '::before').content`);
    await js(`(() => { const s = document.querySelector('#s-dialog-emoji'); s.checked = false; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await sleep(300);
    const emojiOff = await js(`getComputedStyle(document.querySelector('#si-h'), '::before').content`);
    check('the dialog emoji switch shows and hides the title emoji', /🐳/.test(emojiOn) && !/🐳/.test(emojiOff) && (await js(`window.lockbox.getSettings()`)).value.settings.dialogEmoji === false, `${emojiOn} | ${emojiOff}`);
    await js(`(() => { const s = document.querySelector('#s-dialog-emoji'); s.checked = true; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await sleep(200);
    // Quick add: the first-run guide's funny levels and the "turned off" notes write the same stored keys as Settings.
    await js(`(() => { const s = document.querySelector('#wiz-funny-yue'); s.value = '3'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await sleep(400);
    check('the quick Cantonese level in the first-run guide saves the same setting as the Settings slider', (await js(`window.lockbox.getSettings()`)).value.settings.funnyYue === 3 && (await js(`document.querySelector('#s-funny-yue').value`)) === '3' && (await js(`[...document.querySelectorAll('#toasts .toast')].some((t) => t.textContent.includes('The same setting is in Settings'))`)));
    await js(`document.querySelector('#s-funny-yue-reset').click(); true`);
    await sleep(300);
    await js(`window.__testRemind(); true`);
    await sleep(300);
    await js(`(() => { const b = [...document.querySelectorAll('#toasts .remind .remind-actions button')].pop(); b.click(); return true; })()`);
    await sleep(500);
    const offNow = (await js(`window.lockbox.getSettings()`)).value.settings.cleanReminder;
    const turnOn = await js(`(() => { const t = [...document.querySelectorAll('#toasts .toast')].reverse().find((x) => x.textContent.includes('Clean-up reminder turned off')); const b = t && [...t.querySelectorAll('.toast-actions button')].find((x) => /Turn back on/.test(x.textContent)); if (b) b.click(); return !!b; })()`);
    await sleep(500);
    const onAgain = (await js(`window.lockbox.getSettings()`)).value.settings.cleanReminder;
    check('turning the reminder off offers Turn back on right in the note, and it turns the Settings switch back on', offNow === false && turnOn && onAgain === true && (await js(`document.querySelector('#s-remind').checked`)), JSON.stringify({ offNow, turnOn, onAgain }));
    // Path drop helper: a real drag and drop with real paths, through Chromium's drag events.
    {
      const dropDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'lockbox-drop-'));
      const dropFile = path.join(dropDir, 'note.txt');
      const dropJson = path.join(dropDir, 'words.json');
      await fsp.writeFile(dropFile, 'x');
      await fsp.writeFile(dropJson, JSON.stringify({ schemaVersion: 1, entries: { Store: 'Shop floor' } }));
      const dbg = win.webContents.debugger;
      if (!dbg.isAttached()) dbg.attach('1.3');
      await js(`document.querySelector('.rail-item[data-view=settings]').click(); document.querySelector('#s-work').closest('.setting').scrollIntoView({ block: 'center' }); true`);
      await sleep(500);
      const helperSel = '.path-drop[data-for="s-work"]';
      const dragTo = async (sel, files) => {
        await js(`document.querySelector('#toasts').replaceChildren(); document.querySelector('${sel}').scrollIntoView({ block: 'center', behavior: 'instant' }); true`);
        await sleep(300);
        const r = JSON.parse(await js(`JSON.stringify((() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })())`));
        const data = { items: [], files, dragOperationsMask: 1 };
        for (const type of ['dragEnter', 'dragOver', 'drop']) await dbg.sendCommand('Input.dispatchDragEvent', { type, x: r.x, y: r.y, data });
        await sleep(700);
      };
      check('the work folder box has its drop helper beside it, saying what it takes', await js(`(() => { const h = document.querySelector('${helperSel}'); return !!h && h.dataset.state === 'idle' && /Drop a folder/.test(h.textContent); })()`));
      const workBefore = (await js(`window.lockbox.getSettings()`)).value.settings.workFolder || '';
      await dragTo(helperSel, [dropFile]);
      const refused = await js(`(() => { const h = document.querySelector('${helperSel}'); return { state: h.dataset.state, text: h.textContent, box: document.querySelector('#s-work').value }; })()`);
      check('a file dropped on a folder box is refused with the reason and the box is unchanged', refused.state === 'bad' && /takes a folder/.test(refused.text) && refused.box === workBefore && ((await js(`window.lockbox.getSettings()`)).value.settings.workFolder || '') === workBefore, JSON.stringify(refused));
      if (refused.state === 'bad') await dragTo(helperSel, [dropJson]);
      const wordingTook = await js(`[...document.querySelectorAll('#toasts .toast')].some((t) => /wording/i.test(t.textContent) && !/Not used/.test(t.textContent))`);
      check('a wording file dropped on the helper never reaches the window-wide wording drop', !wordingTook && (await js(`document.querySelector('${helperSel}').dataset.state`)) === 'bad');
      await dragTo(helperSel, [dropDir]);
      const accepted = await js(`(() => { const h = document.querySelector('${helperSel}'); return { state: h.dataset.state, text: h.textContent, box: document.querySelector('#s-work').value }; })()`);
      const saved = (await js(`window.lockbox.getSettings()`)).value.settings.workFolder;
      check('a folder dropped on the helper fills the box and saves the work folder', accepted.state === 'ok' && accepted.box === dropDir && saved === dropDir && /Path set/.test(accepted.text), JSON.stringify({ accepted, saved }));
      await js(`(() => { const s = document.querySelector('#s-work'); s.value = ${JSON.stringify(workBefore)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await sleep(300);
      try { dbg.detach(); } catch { /* already detached */ }
      await fsp.rm(dropDir, { recursive: true, force: true });
    }
    // Every listed path box that is on screen right now renders with its helper.
    const missingHelpers = await js(`window.PATH_BOXES.filter((b) => !b.each).filter((b) => document.querySelector(b.sel)).filter((b) => { const i = document.querySelector(b.sel); return !document.querySelector('.path-drop[data-for="' + i.id + '"]'); }).map((b) => b.sel)`);
    check('every path box in the page has its drop helper', missingHelpers.length === 0, JSON.stringify(missingHelpers));
    // At a narrow window the funny sliders, their resets and the emoji switch stay inside their tiles.
    const sizeBefore = win.getContentSize();
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); true`);
    win.setContentSize(380, 820);
    await sleep(700);
    const fit = await js(`(() => { const tile = document.querySelector('.funny-setting').getBoundingClientRect(); const ids = ['s-funny-en', 's-funny-yue', 's-funny-en-reset', 's-funny-yue-reset']; const bad = ids.filter((id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.width < 40 || r.left < tile.left - 1 || r.right > tile.right + 1; }); const sw = document.querySelector('#s-dialog-emoji').getBoundingClientRect(); const st = document.querySelector('#s-dialog-emoji').closest('.setting').getBoundingClientRect(); if (sw.right > st.right + 1 || sw.left < st.left - 1) bad.push('s-dialog-emoji'); return bad.join(',') || 'ok'; })()`);
    check('at a narrow window the funny sliders, resets and emoji switch fit their tiles', fit === 'ok', fit);
    win.setContentSize(sizeBefore[0], sizeBefore[1]);
    await sleep(500);
    // Notifications: corner toasts, sticky errors, the centre with search and bulk actions, super confirmation.
    await js(`document.querySelector('#nc-open').click(); document.querySelector('#nc-close').click(); true`);
    const toastCount = await js(`document.querySelectorAll('#toasts .toast').length`);
    await js(`window.__testNotify('error', 'ZQX error note'); window.__testNotify('info', 'ZQX info note'); true`);
    check('toasts appear in the bottom-right corner, not as a dialog', await js(`(() => { const r = document.querySelector('#toasts').getBoundingClientRect(); return r.right > innerWidth - 40 && r.bottom > innerHeight - 140 && !document.querySelector('dialog[open]'); })()`));
    check('every toast has a dismiss button of at least 40 px', await js(`[...document.querySelectorAll('#toasts .toast')].every((t) => { const x = t.querySelector('.toast-x'); return x && x.getBoundingClientRect().height >= 40 && x.getAttribute('aria-label'); })`), String(toastCount));
    await sleep(6800);
    check('errors stay until dismissed, information leaves by itself', await js(`(() => { const txt = [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).join('|'); return txt.includes('ZQX error note') && !txt.includes('ZQX info note'); })()`));
    await js(`document.querySelector('#nc-open').click(); true`);
    await sleep(300);
    check('the centre keeps dismissed notifications', await js(`document.querySelector('#nc-list').textContent.includes('ZQX info note')`));
    await js(`(() => { const s = document.querySelector('#nc-search'); s.value = 'ZQX'; s.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(200);
    check('the centre search filters the history', await js(`document.querySelectorAll('#nc-list .nc-item').length === 2`), await js(`document.querySelector('#nc-count').textContent`));
    await js(`document.querySelector('#nc-all').click(); true`);
    check('select every match selects only the matches', await js(`document.querySelector('#nc-count').textContent.includes('2 selected')`), await js(`document.querySelector('#nc-count').textContent`));
    await js(`document.querySelector('#nc-delete').click(); true`);
    await sleep(300);
    check('delete opens the super confirmation beside the button', await js(`!!document.querySelector('.supercf') && document.querySelector('.sc-slider').disabled`));
    await js(`document.querySelectorAll('.sc-key')[0].click(); true`);
    check('one key alone leaves the slider locked', await js(`document.querySelector('.sc-slider').disabled`));
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true`);
    await sleep(200);
    check('Escape cancels, deletes nothing and returns focus to Delete', await js(`!document.querySelector('.supercf') && document.querySelectorAll('#nc-list .nc-item').length === 2 && document.activeElement.id === 'nc-delete'`));
    await js(`document.querySelector('#nc-delete').click(); true`);
    await sleep(300);
    await js(`(() => { const k = document.querySelectorAll('.sc-key'); k[0].click(); k[1].click(); const s = document.querySelector('.sc-slider'); s.value = '60'; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); s.dispatchEvent(new Event('pointerup')); return true; })()`);
    check('both keys unlock the slider, a partial slide confirms nothing', await js(`!document.querySelector('.sc-slider').disabled && document.querySelector('.sc-slider').value === '0' && document.querySelectorAll('#nc-list .nc-item').length === 2`));
    await js(`(() => { const s = document.querySelector('.sc-slider'); s.value = '100'; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); return true; })()`);
    await sleep(1200);
    check('the full slide deletes exactly the selected notifications', await js(`!document.querySelector('.supercf') && document.querySelectorAll('#nc-list .nc-item').length === 0 && !document.querySelector('#nc-list').textContent.includes('ZQX error note')`), await js(`document.querySelector('#nc-count').textContent`));
    await js(`document.querySelector('#nc-close').click(); document.querySelectorAll('#toasts > *').forEach((n) => n.remove()); true`);
    // Every other destructive action uses the same gate: reset settings, clear install history.
    const settingsBefore = JSON.stringify((await js(`window.lockbox.getSettings()`)).value.settings);
    await js(`document.querySelector('#s-reset').click(); true`);
    await sleep(300);
    check('reset settings asks through the super confirmation', await js(`/Reset every setting/.test(document.querySelector('#sc-title')?.textContent || '')`));
    await js(`document.querySelector('.sc-exit').click(); true`);
    await sleep(200);
    check('Emergency exit leaves the settings alone', !(await js(`!!document.querySelector('.supercf')`)) && JSON.stringify((await js(`window.lockbox.getSettings()`)).value.settings) === settingsBefore);
    await js(`window.i18n.applyLanguage('yue'); document.documentElement.dataset.motion = 'off'; document.querySelector('#s-reset').click(); true`);
    await sleep(300);
    check('the gate is named for screen readers', await js(`(() => { const d = document.querySelector('.supercf'); const s = d.querySelector('.sc-slider'); return d.getAttribute('role') === 'dialog' && document.getElementById(d.getAttribute('aria-labelledby'))?.textContent.length > 0 && s.getAttribute('aria-label').length > 0 && [...d.querySelectorAll('.sc-key')].every((k) => k.hasAttribute('aria-pressed')); })()`));
    check('the gate speaks Cantonese', await js(`document.querySelector('.sc-exit').textContent === '緊急離開' && document.querySelector('.sc-note').textContent.includes('冇得返轉頭')`), await js(`document.querySelector('.sc-exit').textContent`));
    check('the gate does not animate with Motion off', await js(`getComputedStyle(document.querySelector('.supercf')).animationName === 'none'`), await js(`getComputedStyle(document.querySelector('.supercf')).animationName`));
    await js(`document.querySelector('.sc-exit').click(); window.i18n.applyLanguage('en'); document.documentElement.dataset.motion = 'on'; true`);
    await sleep(200);
    const histBefore = await js(`window.lockbox.getInstalled().then((r) => (r.value || r).history.length)`);
    await js(`document.querySelector('#hist-clear').click(); true`);
    await sleep(300);
    for (const sel of ['.sc-key:nth-of-type(1)', '.sc-key:nth-of-type(2)']) { await js(`document.querySelector('.sc-keys ${sel}').focus(); true`); win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Space' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Space' }); await sleep(150); }
    await js(`document.querySelector('.sc-slider').focus(); true`);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'End' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'End' });
    await sleep(1200);
    check('clearing install history works from the keyboard: Space on both keys, End on the slider', histBefore > 0 && (await js(`window.lockbox.getInstalled().then((r) => (r.value || r).history.length)`)) === 0, String(histBefore));
    // Update coming soon: a demonstration view drawn through the real block.
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); window.__comingSoon({ state: 'none' }); true`);
    check('no build on the way means the block is absent', await js(`document.querySelector('#cs-block').hidden && !document.querySelector('#cs-block').children.length`));
    await js(`window.__comingSoonDemo('running'); true`);
    await sleep(200);
    check('a running build shows the coming version, its steps and a labelled estimate', await js(`(() => { const b = document.querySelector('#cs-block'); return !b.hidden && /0\.2\.19/.test(b.querySelector('h4').textContent) && b.querySelectorAll('.cs-steps li').length === 9 && b.querySelectorAll('.cs-seg span').length === 9 && /estimate/.test(b.querySelector('.cs-meta').textContent); })()`), await js(`document.querySelector('#cs-block .cs-meta')?.textContent`));
    check('the running step has an indeterminate wave and the job a real progress value', await js(`!!document.querySelector('.cs-steps li.st-running .cs-bar.wave') && document.querySelector('.cs-job > summary .cs-bar').getAttribute('aria-valuenow') === '56'`));
    check('stage changes are announced', await js(`/Build the installer/.test(document.querySelector('#cs-live').textContent)`), await js(`document.querySelector('#cs-live').textContent`));
    await js(`window.__comingSoonDemo('failed'); true`);
    await sleep(200);
    check('a failed build leads with its first problem', await js(`/disk is full/.test(document.querySelector('.cs-lead').textContent) && document.querySelectorAll('.cs-problems > li').length === 2`));
    await js(`document.querySelector('#cs-jump').click(); true`);
    await sleep(300);
    check('Jump to first problem reaches the failing log line', await js(`document.activeElement.classList.contains('problem') && /error/.test(document.activeElement.textContent)`), await js(`document.activeElement.className`));
    const allLines = await js(`document.querySelectorAll('#cs-console .cs-line').length`);
    await js(`(() => { document.querySelector('#cs-regex-btn').click(); document.querySelector('#cs-regex input[value=regex]').click(); const p = document.querySelector('#cs-regex [name=pattern]'); p.value = '› Set (up|build)'; p.dispatchEvent(new Event('input')); return true; })()`);
    await sleep(200);
    const someLines = await js(`document.querySelectorAll('#cs-console .cs-line').length`);
    check('the console search uses the regex builder', someLines > 0 && someLines < allLines, `${someLines} of ${allLines}`);
    await js(`window.__comingSoonDemo('failed'); true`);
    check('the console search survives a refresh', await js(`document.querySelector('#cs-search').value.length > 0 && document.querySelectorAll('#cs-console .cs-line').length === ${someLines}`));
    check('console colours come from the log, not invented', await js(`(() => { const i = document.querySelector('#cs-search'); i.value = ''; i.dispatchEvent(new Event('input')); return true; })() && !!document.querySelector('#cs-console .ansi-31') && !!document.querySelector('#cs-console .ansi-32')`));
    await js(`window.i18n.applyLanguage('yue'); document.documentElement.dataset.motion = 'off'; window.__comingSoonDemo('running'); true`);
    await sleep(200);
    check('the block speaks Cantonese', await js(`/更新就嚟/.test(document.querySelector('#cs-block h4').textContent)`), await js(`document.querySelector('#cs-block h4').textContent`));
    check('the block holds still with Motion off', await js(`getComputedStyle(document.querySelector('.cs-bar.wave > span')).animationName === 'none' && getComputedStyle(document.querySelector('#cs-block')).animationName === 'none'`));
    await js(`window.i18n.applyLanguage('en'); document.documentElement.dataset.motion = 'on'; document.querySelector('#s-buildwatch').click(); true`);
    await sleep(400);
    check('turning Builds on the way off hides the block and saves the choice', await js(`document.querySelector('#cs-block').hidden`) && (await js(`window.lockbox.getSettings()`)).value.settings.buildWatch === false);
    await js(`document.querySelector('#s-buildwatch').click(); true`);
    await sleep(300);
    // Right-click menus: a real right click, the filter and its regex builder, live controls and shortcuts.
    const press = async (keyCode, modifiers = []) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await sleep(150); };
    const typeText = async (text) => { for (const ch of text) { win.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await sleep(30); } await sleep(150); };
    await js(`document.querySelector('.rail-item[data-view=store]').click(); document.querySelector('[data-stab=all]').click(); true`);
    await sleep(300);
    const pr = await js(`(() => { const r = document.querySelector('#pkg-list li[data-pkg] .pkg').getBoundingClientRect(); return { x: Math.round(r.left + 40), y: Math.round(r.top + 20) }; })()`);
    win.webContents.sendInputEvent({ type: 'mouseDown', x: pr.x, y: pr.y, button: 'right', clickCount: 1 });
    win.webContents.sendInputEvent({ type: 'mouseUp', x: pr.x, y: pr.y, button: 'right', clickCount: 1 });
    await sleep(400);
    check('a real right click on a package opens its own menu', await js(`!!document.querySelector('.cmenu') && /Install|Reinstall|Update/.test(document.querySelector('.cmenu .cm-list').textContent) && !!document.querySelector('.cmenu .cm-section')`), await js(`document.querySelector('.cmenu .cm-section')?.textContent || 'no menu'`));
    check('right click no longer installs by itself', !(await js(`!document.querySelector('#takeover').hidden`)));
    check('the menu opens with focus in its filter field', await js(`document.activeElement === document.querySelector('.cmenu .cm-filter')`));
    check('per-element tools are present and say why they are not available', await js(`[...document.querySelectorAll('.cmenu .cm-row.disabled')].some((r) => /Edit appearance/.test(r.textContent) && /Not built/.test(r.textContent))`));
    await typeText('copy');
    const copyRows = await js(`[...document.querySelectorAll('.cmenu .cm-row')].filter((r) => !r.hidden).map((r) => r.querySelector('.cm-label').firstChild.textContent)`);
    check('typing filters the menu to matching rows', copyRows.length >= 2 && copyRows.every((l) => /copy/i.test(l)), copyRows.join(', '));
    check('screen readers hear the result count', await js(`document.querySelector('.cmenu .cm-status').textContent === '${copyRows.length} items'`), await js(`document.querySelector('.cmenu .cm-status').textContent`));
    await typeText('zzqx');
    check('a filter with no match says so', await js(`/No item matches/.test(document.querySelector('.cmenu .cm-empty')?.textContent || '')`));
    await press('Escape');
    check('Escape first clears the filter', await js(`!!document.querySelector('.cmenu') && document.querySelector('.cmenu .cm-filter').value === ''`));
    await js(`(() => { document.querySelector('.cmenu .cm-rx-btn').click(); document.querySelector('.cmenu .cm-rx input[value=regex]').click(); const p = document.querySelector('.cmenu .cm-rx [name=pattern]'); p.value = '^Go to (Store|Builder)$'; p.dispatchEvent(new Event('input')); return true; })()`);
    await sleep(200);
    check('the menu has its own regex builder', await js(`[...document.querySelectorAll('.cmenu .cm-row')].filter((r) => !r.hidden).length === 2`), String(await js(`[...document.querySelectorAll('.cmenu .cm-row')].filter((r) => !r.hidden).length`)));
    const shownKeys = await js(`[...document.querySelectorAll('.cmenu .cm-row')].filter((r) => r.querySelector('.cm-keys')).map((r) => [r.querySelector('.cm-label').firstChild.textContent, r.querySelector('.cm-keys').textContent, r.getAttribute('aria-keyshortcuts')])`);
    const table = await js(`window.Shortcuts.all().map((s) => s.keys)`);
    check('every shortcut shown is a registered binding, announced once', shownKeys.length >= 2 && shownKeys.every(([, k, a]) => table.includes(k) && k === a), JSON.stringify(shownKeys));
    await js(`document.querySelector('.cmenu .cm-filter').focus(); true`);
    await press('Escape'); await press('Escape');
    check('Escape closes the menu and returns focus to the package', !(await js(`!!document.querySelector('.cmenu')`)) && (await js(`!!document.activeElement.closest('#pkg-list li')`)));
    await press('2', ['control']);
    check('the shown shortcut works: Ctrl+2 opens the Builder', await js(`!document.querySelector('#view-builder').hidden`));
    await press('3', ['control']);
    await sleep(300);
    const soundsBefore = (await js(`window.lockbox.getSettings()`)).value.settings.sounds;
    await js(`document.querySelector('#s-sounds').focus(); true`);
    await press('F10', ['shift']);
    check('Shift+F10 opens the menu for the focused setting', await js(`!!document.querySelector('.cmenu') && /Action sounds/i.test(document.querySelector('.cmenu .cm-section').textContent)`), await js(`document.querySelector('.cmenu .cm-section')?.textContent || 'no menu'`));
    check('a setting row carries its live switch with the real state', await js(`(() => { const s = document.querySelector('.cmenu .cm-switch'); return !!s && s.getAttribute('role') === 'switch' && s.getAttribute('aria-checked') === String(document.querySelector('#s-sounds').checked); })()`));
    await press('Down');
    await press('Space');
    await sleep(300);
    check('Space on the row changes the real setting and keeps the menu open', !!(await js(`!!document.querySelector('.cmenu')`)) && (await js(`window.lockbox.getSettings()`)).value.settings.sounds === !soundsBefore && (await js(`document.querySelector('#s-sounds').checked`)) === !soundsBefore);
    const themeBefore = (await js(`window.lockbox.getSettings()`)).value.settings.theme;
    await js(`(() => { const r = [...document.querySelectorAll('.cmenu .cm-row')].find((x) => x.classList.contains('kind-choice') && /Theme/.test(x.textContent)); r.focus(); return true; })()`);
    await press('Right');
    await sleep(300);
    const themeAfter = (await js(`window.lockbox.getSettings()`)).value.settings.theme;
    check('Right arrow on the Theme row changes the theme in place', themeAfter !== themeBefore && (await js(`!!document.querySelector('.cmenu')`)), `${themeBefore} -> ${themeAfter}`);
    await js(`document.querySelector('.cmenu .cm-filter').focus(); true`);
    await press('Escape');
    await js(`window.lockbox.setSettings({ theme: ${JSON.stringify(themeBefore)}, sounds: ${JSON.stringify(soundsBefore)} }); true`);
    await js(`document.querySelector('.rail-item[data-view=store]').click(); true`);
    await sleep(300);
    await js(`document.querySelector('#store-search').focus(); true`);
    await press('F10', ['shift']);
    check('a text field menu has cut, copy and paste with their keys', await js(`(() => { const t = document.querySelector('.cmenu .cm-list').textContent; return t.includes('Cut') && t.includes('Ctrl+X') && t.includes('Paste') && t.includes('Ctrl+V'); })()`));
    await press('Escape');
    await js(`window.i18n.applyLanguage('yue'); document.documentElement.dataset.motion = 'off'; true`);
    await js(`document.querySelector('#store-search').focus(); true`);
    await press('F10', ['shift']);
    check('the menu speaks Cantonese and holds still with Motion off', await js(`document.querySelector('.cmenu').textContent.includes('剪下') && getComputedStyle(document.querySelector('.cmenu')).animationName === 'none'`));
    await press('Escape');
    await js(`window.i18n.applyLanguage('en'); document.documentElement.dataset.motion = 'on'; true`);
    // Changelog viewer: every version, search with its regex builder, typed dates, the calendar, copy and commit links.
    const clData = require('../src/changelog-data');
    const clTotal = clData.versions.reduce((n, v) => n + v.entries.length, 0);
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); true`);
    await sleep(300);
    check('Settings has an About and what is new tile with the version', await js(`/Lockbox Store \\d+\\.\\d+\\.\\d+/.test(document.querySelector('#cl-tile-help').textContent)`), await js(`document.querySelector('#cl-tile-help').textContent`));
    await js(`document.querySelector('#cl-open').click(); true`);
    await sleep(400);
    check('What is new opens with every released version', await js(`document.querySelector('#cl-dlg').open && document.querySelectorAll('#cl-list .cl-ver').length === ${clData.versions.length}`), String(await js(`document.querySelectorAll('#cl-list .cl-ver').length`)));
    check('every change is listed and counted', await js(`document.querySelectorAll('#cl-list .cl-entry').length === ${clTotal} && document.querySelector('#cl-count').textContent === '${clTotal} changes in ${clData.versions.length} versions'`), await js(`document.querySelector('#cl-count').textContent`));
    check('each entry links to its own commit', await js(`(() => { const b = document.querySelector('#cl-list .cl-sha'); return /^[0-9a-f]{40}$/.test(b.title) && b.textContent === b.title.slice(0, 7) && /Open change [0-9a-f]{7} on GitHub/.test(b.getAttribute('aria-label')); })()`));
    check('focus starts in the changelog search', await js(`document.activeElement === document.querySelector('#cl-search')`));
    await typeText('menus');
    const clMenus = clData.versions.flatMap((v) => v.entries).filter((e) => /menus/i.test([e.en, e.yue, e.sha, e.category].join(' '))).length;
    check('plain-text search filters the changes', await js(`document.querySelectorAll('#cl-list .cl-entry').length === ${clMenus}`), `${await js(`document.querySelectorAll('#cl-list .cl-entry').length`)} of ${clMenus}`);
    await js(`(() => { document.querySelector('#cl-regex-btn').click(); document.querySelector('#cl-regex input[value=regex]').click(); const p = document.querySelector('#cl-regex [name=pattern]'); p.value = '^Fix '; p.dispatchEvent(new Event('input')); return true; })()`);
    await sleep(200);
    const clFix = clData.versions.flatMap((v) => v.entries).filter((e) => /^Fix /i.test(e.en)).length;
    check('the changelog has its own regex builder', await js(`[...document.querySelectorAll('#cl-list .cl-text p:first-child')].every((p) => /^Fix /i.test(p.textContent)) && document.querySelectorAll('#cl-list .cl-entry').length === ${clFix}`), String(await js(`document.querySelectorAll('#cl-list .cl-entry').length`)));
    await js(`{ document.querySelector('#cl-regex input[value=text]').click(); const q = document.querySelector('#cl-search'); q.value = 'zzqx-nothing'; q.dispatchEvent(new Event('input')); } true`);
    check('a search with no match says so honestly', await js(`/No change matches/.test(document.querySelector('#cl-list').textContent)`));
    await js(`document.querySelector('#cl-clear').click(); true`);
    await js(`{ const f = document.querySelector('#cl-from'); f.value = '2026-02-30'; f.dispatchEvent(new Event('input')); } true`);
    check('an impossible typed date is reported and the text is kept', await js(`/not a real date/.test(document.querySelector('#cl-date-msg').textContent) && document.querySelector('#cl-from').value === '2026-02-30' && document.querySelector('#cl-from').getAttribute('aria-invalid') === 'true'`));
    await js(`{ const f = document.querySelector('#cl-from'); f.value = '2026-12'; f.dispatchEvent(new Event('input')); } true`);
    check('a half-typed date says it is not finished', await js(`/not finished/.test(document.querySelector('#cl-date-msg').textContent)`));
    const lastDay = clData.versions.flatMap((v) => v.entries).map((e) => e.date).sort().pop();
    const ld = new Date(lastDay); const ldIso = `${ld.getFullYear()}-${String(ld.getMonth() + 1).padStart(2, '0')}-${String(ld.getDate()).padStart(2, '0')}`;
    const onDay = clData.versions.flatMap((v) => v.entries).filter((e) => { const d = new Date(e.date); return d.getFullYear() === ld.getFullYear() && d.getMonth() === ld.getMonth() && d.getDate() === ld.getDate(); }).length;
    await js(`{ const f = document.querySelector('#cl-from'); f.value = '${ldIso}'; f.dispatchEvent(new Event('input')); } true`);
    check('a typed ISO date filters by day', await js(`document.querySelector('#cl-date-msg').classList.contains('bad') === false && document.querySelectorAll('#cl-list .cl-entry').length === ${onDay}`), String(await js(`document.querySelectorAll('#cl-list .cl-entry').length`)));
    await js(`{ const q = document.querySelector('#cl-search'); q.value = 'menus'; q.dispatchEvent(new Event('input')); } true`);
    check('search and the date range compose', await js(`document.querySelectorAll('#cl-list .cl-entry').length <= ${onDay} && [...document.querySelectorAll('#cl-list .cl-entry')].every((li) => /menus/i.test(li.textContent))`));
    await js(`document.querySelector('#cl-clear').click(); true`);
    await js(`document.querySelector('#cl-cal-btn').click(); true`);
    await sleep(200);
    check('the calendar opens on a month grid with focus on a day', await js(`!document.querySelector('#cl-cal').hidden && document.querySelectorAll('#cl-cal .cl-day').length >= 28 && document.activeElement.classList.contains('cl-day')`));
    check('the calendar marks days that have changes', await js(`document.querySelectorAll('#cl-cal .cl-day.has-changes').length > 0`));
    const calStart = await js(`document.activeElement.dataset.day`);
    await press('Enter');
    await press('Right'); await press('Right');
    await press('Enter');
    await sleep(200);
    check('keyboard picks a range on the calendar', await js(`document.querySelector('#cl-preset').value === 'custom' && window.changelogView.state.from === '${calStart}' && window.changelogView.state.to > window.changelogView.state.from`), JSON.stringify(await js(`[window.changelogView.state.from, window.changelogView.state.to]`)));
    await press('PageUp');
    check('Page Up moves the calendar a month back', await js(`document.activeElement.dataset.day < '${calStart}'`));
    await press('Escape');
    check('Escape closes the calendar first and keeps the dialog open', await js(`document.querySelector('#cl-cal').hidden && document.querySelector('#cl-dlg').open`));
    await js(`document.querySelector('#cl-preset').value = 'all'; document.querySelector('#cl-preset').dispatchEvent(new Event('change')); true`);
    check('the All time preset clears the range', await js(`document.querySelectorAll('#cl-list .cl-entry').length === ${clTotal}`));
    await js(`{ const q = document.querySelector('#cl-search'); q.value = 'menus'; q.dispatchEvent(new Event('input')); window.getSelection().removeAllRanges(); document.querySelector('#cl-copy').click(); } true`);
    await sleep(400);
    const clip = require('electron').clipboard.readText();
    check('Copy puts the filtered view on the clipboard with full commit SHAs', /Lockbox Store changelog/.test(clip) && /Search \(plain text\): menus/.test(clip) && /\(commit [0-9a-f]{40}\)/.test(clip), clip.slice(0, 120));
    await js(`window.i18n.applyLanguage('yue'); window.changelogView.sync(); true`);
    check('the changelog speaks Cantonese from the change notes', await js(`/[\\u3400-\\u9fff]/.test(document.querySelector('#cl-list .cl-text p').textContent) && document.querySelector('#cl-list .cl-text p').lang === 'zh-Hant-HK'`));
    await js(`window.i18n.applyLanguage('both'); window.changelogView.sync(); true`);
    check('both languages show English and Cantonese together', await js(`[...document.querySelectorAll('#cl-list .cl-text')].some((d) => d.children.length === 2)`));
    await js(`window.i18n.applyLanguage('en'); document.documentElement.dataset.motion = 'off'; window.changelogView.sync(); true`);
    check('the list holds still with Motion off', await js(`getComputedStyle(document.querySelector('#cl-list .cl-ver')).animationName === 'none'`));
    await js(`document.documentElement.dataset.motion = 'on'; true`);
    await press('Escape');
    check('Escape closes What is new', !(await js(`document.querySelector('#cl-dlg').open`)));
    // App name: rename, change and reset, each its own commit in the app's local history; identity never moves.
    const dataBefore = app.getPath('userData');
    const histDir = require('node:path').join(dataBefore, 'history.git');
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); true`);
    await sleep(300);
    check('Settings has an App name field that starts on the shipped name', await js(`document.querySelector('#dn-input').placeholder === 'Lockbox Store' && document.querySelector('#dn-input').value === '' && document.querySelector('#dn-reset').disabled && /keep the name Lockbox Store/.test(document.querySelector('#dn-help').textContent)`));
    await js(`{ const i = document.querySelector('#dn-input'); i.value = 'Crate Shop'; document.querySelector('#dn-save').click(); } true`);
    await sleep(800);
    check('saving a new name renames the window title', win.getTitle() === 'Crate Shop' && (await js(`document.title`)) === 'Crate Shop', win.getTitle());
    check('the app introduces itself by the new name', await js(`document.querySelector('#cl-tile-help').textContent.startsWith('Crate Shop ') && window.i18n.t('welcome') === 'Welcome to Crate Shop' && window.i18n.t('cmApp') === 'Crate Shop'`), await js(`document.querySelector('#cl-tile-help').textContent`));
    check('the explanation and reset button still name the shipped app', await js(`/keep the name Lockbox Store/.test(document.querySelector('#dn-help').textContent) && document.querySelector('#dn-reset').textContent === 'Reset to Lockbox Store' && !document.querySelector('#dn-reset').disabled`));
    check('the rename was recorded before it was reported', await js(`/now called Crate Shop/.test(document.querySelector('#dn-msg').textContent)`) && require('node:fs').existsSync(histDir));
    let dnHist = (await js(`window.lockbox.displayNameHistory()`)).value;
    check('the rename is one commit in the local history', dnHist.length === 1 && dnHist[0].message === 'Rename the app to "Crate Shop"' && /^[0-9a-f]{40}$/.test(dnHist[0].sha), JSON.stringify(dnHist[0] || {}));
    await js(`{ const i = document.querySelector('#dn-input'); i.value = 'Box'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); } true`);
    await sleep(800);
    await js(`{ const i = document.querySelector('#dn-input'); i.value = 'Box'; document.querySelector('#dn-save').click(); } true`);
    await sleep(600);
    check('saving the same name again changes nothing and says so', await js(`/already the app's name/.test(document.querySelector('#dn-msg').textContent)`));
    await js(`{ const i = document.querySelector('#dn-input'); i.value = 'x'.repeat(61); document.querySelector('#dn-save').click(); } true`);
    await sleep(400);
    check('a name over 60 characters is refused with a reason', await js(`/at most 60 characters/.test(document.querySelector('#dn-msg').textContent)`));
    await js(`document.querySelector('#dn-reset').click(); true`);
    await sleep(800);
    dnHist = (await js(`window.lockbox.displayNameHistory()`)).value;
    check('change and reset are their own commits, newest first', dnHist.map((h) => h.message).join(' | ') === 'Reset the app name to Lockbox Store | Change the app name from "Crate Shop" to "Box" | Rename the app to "Crate Shop"', dnHist.map((h) => h.message).join(' | '));
    check('one action resets to the shipped name everywhere', win.getTitle() === 'Lockbox Store' && (await js(`window.i18n.t('welcome') === 'Welcome to Lockbox Store' && document.querySelector('#dn-input').value === '' && document.querySelector('#dn-reset').disabled`)));
    check('renaming never moves the data folder or the app identity', app.getPath('userData') === dataBefore && app.getName() === require('../package.json').productName);
    await js(`document.querySelector('#dn-hist').open = true; true`);
    await sleep(500);
    check('the name history shows every entry with its commit', await js(`document.querySelectorAll('#dn-list li').length === 3 && [...document.querySelectorAll('#dn-list .dn-sha')].every((c) => /^[0-9a-f]{7}$/.test(c.textContent))`));
    let gitOk = true; let gitOut = '';
    try { gitOut = require('node:child_process').execFileSync('git', ['--git-dir', histDir, 'log', '--format=%s'], { encoding: 'utf8' }); require('node:child_process').execFileSync('git', ['--git-dir', histDir, 'fsck', '--strict']); } catch (e) { gitOk = !/ENOENT/.test(String(e.code)) ? false : 'no git'; gitOut = e.message; }
    check('ordinary Git reads and verifies the name history', gitOk === 'no git' || (gitOk && gitOut.trim().split('\n').length === 3), gitOut.slice(0, 120));
    await js(`window.i18n.applyLanguage('yue'); window.displayNameView.sync(); true`);
    check('the App name tile speaks Cantonese', await js(`document.querySelector('#dn-reset').textContent === '還原做 Lockbox Store'`));
    await js(`window.i18n.applyLanguage('en'); window.displayNameView.sync(); true`);
    // Personal wording: a local JSON file swaps the words the app shows; refused files change nothing.
    { const pfs = require('node:fs'); const ppath = require('node:path');
    const pwFile = ppath.join(app.getPath('userData'), 'personal-wording.json');
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); { const q = document.querySelector('#settings-search'); q.value = ''; q.dispatchEvent(new Event('input')); } true`);
    await sleep(300);
    check('Settings shows the wording control before any file exists', await js(`!!document.querySelector('#pw-tile') && document.querySelector('#pw-pick').textContent === 'Choose a wording file' && document.querySelector('#pw-clear').disabled && document.querySelector('#pw-status').textContent === 'No wording file. The app shows its own words.' && document.querySelector('#pw-file').accept.includes('.json')`));
    check('settings search finds the wording control', await js(`{ const q = document.querySelector('#settings-search'); q.value = 'wording'; q.dispatchEvent(new Event('input')); } !document.querySelector('#pw-tile').hidden && getComputedStyle(document.querySelector('#pw-tile')).display !== 'none'`));
    await js(`{ const q = document.querySelector('#settings-search'); q.value = ''; q.dispatchEvent(new Event('input')); } true`);
    const pwDrop = (name, text, type) => js(`{ const dt = new DataTransfer(); ${JSON.stringify([].concat(name))}.forEach((n, i) => dt.items.add(new File([${JSON.stringify([].concat(text))}[i]], n, { type: ${JSON.stringify(type || 'application/json')} }))); document.querySelector('.content, main, body').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); } true`);
    const pwPick = (text) => js(`{ const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(text)}], 'words.json', { type: 'application/json' })); const f = document.querySelector('#pw-file'); f.files = dt.files; f.dispatchEvent(new Event('change')); } true`);
    await pwPick('{"schemaVersion":1,"entries":{"Store":"Shop floor","Store":"zebra-quux"}}');
    await sleep(600);
    check('a file with a repeated wording is refused with the reason and nothing changes', await js(`/was not used: The file lists the same wording twice\\. Nothing changed\\./.test(document.querySelector('#pw-status').textContent) && document.querySelector('#pw-status').classList.contains('bad') && document.querySelector('.rail-item[data-view=store]').textContent.includes('Store')`) && !pfs.existsSync(pwFile), await js(`document.querySelector('#pw-status').textContent`));
    check('the refusal never repeats the file’s own words', !(await js(`document.querySelector('#pw-status').textContent + [...document.querySelectorAll('#toasts *')].map((n) => n.textContent).join(' ')`)).includes('zebra-quux'));
    await pwDrop('notes.txt', 'hello', 'text/plain');
    await sleep(500);
    check('dropping a file that is not JSON is refused', await js(`/drop one \\.json file/.test(document.querySelector('#pw-status').textContent)`) && !pfs.existsSync(pwFile));
    await pwDrop(['a.json', 'b.json'], ['{}', '{}']);
    await sleep(500);
    check('dropping two files at once is refused', await js(`/drop one \\.json file/.test(document.querySelector('#pw-status').textContent)`) && !pfs.existsSync(pwFile));
    await pwDrop('big.json', '{"schemaVersion":1,"entries":{"a":"' + 'b'.repeat(270000) + '"}}');
    await sleep(800);
    check('a file over 256 KB is refused', await js(`/larger than 256 KB/.test(document.querySelector('#pw-status').textContent)`) && !pfs.existsSync(pwFile));
    const pwGood = JSON.stringify({ schemaVersion: 1, entries: { 'private vocabulary': 'Test words', Store: 'Shop floor', Settings: 'Control room', 'Choose a wording file': 'Pick words' } });
    await pwDrop('words.json', pwGood);
    await sleep(700);
    check('a dropped file applies at once: navigation, headings and buttons', await js(`document.querySelector('.rail-item[data-view=store]').textContent.includes('Shop floor') && document.querySelector('.rail-item[data-view=settings]').textContent.includes('Control room') && document.querySelector('#pw-pick').textContent === 'Replace the file'`), await js(`document.querySelector('.rail-item[data-view=store]').textContent`));
    check('the celebration shows only the file’s headline and is announced politely', await js(`!document.querySelector('#pw-celebrate').hidden && document.querySelector('#pw-celebrate-head').textContent === 'Test words' && document.querySelector('#pw-live').textContent === 'Test words' && getComputedStyle(document.querySelector('#pw-celebrate')).pointerEvents === 'none'`));
    check('the celebration never takes focus or the mouse', await js(`!document.querySelector('#pw-celebrate').contains(document.activeElement) && document.elementFromPoint(innerWidth / 2, innerHeight / 2) !== document.querySelector('#pw-celebrate-head')`));
    check('the window title follows the wording', win.getTitle() === 'Lockbox Shop floor' && (await js(`document.title`)) === 'Lockbox Shop floor', win.getTitle());
    check('the file is kept in the app data folder only after it passed', pfs.existsSync(pwFile) && JSON.parse(pfs.readFileSync(pwFile, 'utf8')).schemaVersion === 1);
    check('status says how many replacements are in use', await js(`document.querySelector('#pw-status').textContent === 'Your wording file is applied: 4 replacements.' && !document.querySelector('#pw-clear').disabled`));
    await sleep(4500);
    check('the celebration leaves by itself after about three seconds', await js(`document.querySelector('#pw-celebrate').hidden`));
    await js(`toast('Open the Store to install apps'); true`);
    await sleep(300);
    check('text that appears later uses the wording too', await js(`[...document.querySelectorAll('#toasts *')].some((n) => n.textContent.includes('Open the Shop floor to install apps'))`));
    await js(`{ const b = document.createElement('button'); b.id = 'pw-probe'; b.title = 'Back to the Store'; b.setAttribute('aria-label', 'Settings and Store'); b.textContent = 'Store'; document.body.append(b); const c = document.createElement('code'); c.id = 'pw-code'; c.textContent = 'Store'; document.body.append(c); } true`);
    await sleep(200);
    check('tooltips and screen-reader names use the wording; code keeps its text', await js(`{ const b = document.querySelector('#pw-probe'); b.title === 'Back to the Shop floor' && b.getAttribute('aria-label') === 'Control room and Shop floor' && document.querySelector('#pw-code').textContent === 'Store'; }`));
    await js(`{ const n = document.querySelector('#pw-probe'); const r = document.createRange(); r.selectNodeContents(n); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } true`);
    win.webContents.copy();
    await sleep(200);
    check('copying shown text puts the app’s own words on the clipboard', require('electron').clipboard.readText() === 'Store', require('electron').clipboard.readText());
    await js(`document.querySelector('#pw-probe').remove(); document.querySelector('#pw-code').remove(); getSelection().removeAllRanges(); true`);
    check('notification records keep the original words', await js(`JSON.stringify(notes.list).includes('Open the Store to install apps') && !JSON.stringify(notes.list).includes('Shop floor')`));
    await js(`setSetting({ language: 'yue' }); true`);
    await sleep(500);
    check('Cantonese status and wording work together', await js(`document.querySelector('#pw-status').textContent === '你嘅字眼檔用緊：4 個替換。'`), await js(`document.querySelector('#pw-status').textContent`));
    await js(`setSetting({ language: 'en' }); true`);
    await sleep(400);
    win.webContents.reload();
    await sleep(3500);
    check('the wording survives a restart of the window', await js(`document.querySelector('.rail-item[data-view=store]').textContent.includes('Shop floor') && document.querySelector('#pw-status').textContent === 'Your wording file is applied: 4 replacements.'`));
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); setSetting({ motion: false }); true`);
    await sleep(400);
    await pwDrop('words.json', pwGood);
    await sleep(400);
    check('with motion off the celebration is a still notice that is fully visible', await js(`{ const h = getComputedStyle(document.querySelector('#pw-celebrate-head')); h.animationName === 'none' && h.opacity === '1' && !document.querySelector('#pw-celebrate').hidden; }`), await js(`{ const h = getComputedStyle(document.querySelector('#pw-celebrate-head')); h.animationName + ' ' + h.opacity; }`));
    await js(`setSetting({ motion: true }); true`);
    // Optional: a person's own wording file, given by path. Only counts and yes/no results are
    // reported, so none of its words reach the test output.
    if (process.env.LOCKBOX_E2E_WORDING_FILE) {
      const realText = pfs.readFileSync(process.env.LOCKBOX_E2E_WORDING_FILE, 'utf8');
      const realCount = require('../src/core/vocabulary').validate(realText).count;
      const before = await js(`document.body.innerText.length + ':' + document.body.innerText.slice(0, 4000)`);
      await js(`window.personalWording.importText(${JSON.stringify(realText)}, 'drop')`);
      await sleep(900);
      const after = await js(`document.body.innerText.length + ':' + document.body.innerText.slice(0, 4000)`);
      check('a real personal wording file applies in full', await js(`document.querySelector('#pw-status').textContent === 'Your wording file is applied: ${realCount} replacements.' && !document.querySelector('#pw-celebrate').hidden`), `entries: ${realCount}`);
      check('the real file changes words on screen', before !== after);
      check('the real file never reaches the notification history', !JSON.stringify(await js(`notes.list`)).includes(Object.values(JSON.parse(realText).entries).find((v) => v.length > 6) || ' '));
      await sleep(4200);
    }
    await js(`document.querySelector('#pw-clear').click(); true`);
    await sleep(600);
    check('clearing restores every original word at once and removes the file', await js(`document.querySelector('.rail-item[data-view=store]').textContent.includes('Store') && !document.querySelector('.rail-item[data-view=store]').textContent.includes('Shop floor') && document.querySelector('#pw-status').textContent === 'Cleared. The app shows its own words again.' && document.querySelector('#pw-clear').disabled`) && !pfs.existsSync(pwFile));
    check('the window title is the shipped name again', win.getTitle() === 'Lockbox Store' && (await js(`document.title`)) === 'Lockbox Store', win.getTitle());
    check('the command palette offers choosing and clearing the wording file', await js(`COMMANDS.some((p) => p[0].startsWith('Personal wording: choose')) && COMMANDS.some((p) => p[0].startsWith('Personal wording: clear'))`));
    pfs.writeFileSync(pwFile, '{"schemaVersion":1,"entries":{"Store":');
    win.webContents.reload();
    await sleep(3500);
    check('a damaged saved file is removed and the app keeps its own words', await js(`/could not be read, so it was removed/.test(document.querySelector('#pw-status').textContent) && document.querySelector('.rail-item[data-view=store]').textContent.includes('Store')`) && !pfs.existsSync(pwFile), await js(`document.querySelector('#pw-status').textContent`));
    }
    // Collapsible search, filters and statistics.
    await js(`localStorage.removeItem('lockbox.folds.v1'); setSetting({ onboarded: true }); if (document.querySelector('#wizard').open) document.querySelector('#wizard').close(); document.querySelector('.rail-item[data-view=store]').click(); true`);
    await sleep(300);
    if (await js(`document.querySelector('#store-body').hidden`)) {
      await js(`(() => { const set = (q, v) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('input')); }; set('#u-repo', 'alice/catalog'); set('#u-password', 'e2e password'); document.querySelector('#unlock-form').requestSubmit(document.querySelector('#unlock-form [type=submit]')); return true; })()`);
      await until(`!document.querySelector('#store-body').hidden && document.querySelector('.vv-hero')`, 'catalog to unlock for the folds');
    }
    await sleep(400);
    check('every search and filter area has a fold toggle', await js(`['store-search','catalog-search','settings-search','repo-search','notification-filters','changelog-filters','store-stats'].every((k) => document.querySelector('[data-fold="' + k + '"]'))`), await js(`[...document.querySelectorAll('[data-fold]')].map((b) => b.dataset.fold).join(',')`));
    check('searches start open and the catalog statistics start folded', await js(`document.querySelector('[data-fold=store-search]').getAttribute('aria-expanded') === 'true' && document.querySelector('[data-fold=store-stats]').getAttribute('aria-expanded') === 'false' && document.querySelector('.vv-stats').classList.contains('fold-away')`));
    check('each toggle names what it controls', await js(`(() => { const b = document.querySelector('[data-fold=store-search]'); const ids = b.getAttribute('aria-controls').split(' '); return b.getAttribute('aria-label') === 'Hide the search' && ids.length > 0 && ids.every((id) => document.getElementById(id)); })()`), await js(`document.querySelector('[data-fold=store-search]').getAttribute('aria-label')`));
    await js(`(() => { const i = document.querySelector('#store-search'); i.value = 'zebra-quux'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-fold=store-search]').click(); return true; })()`);
    await sleep(300);
    check('a folded search that still filters says so', await js(`(() => { const b = document.querySelector('[data-fold=store-search]'); const chip = b.parentElement.querySelector('.fold-chip'); return b.getAttribute('aria-expanded') === 'false' && document.querySelector('#store-search').closest('.search-wrap').classList.contains('fold-away') && !chip.hidden && chip.textContent.includes('zebra-quux'); })()`), await js(`document.querySelector('[data-fold=store-search]').parentElement.querySelector('.fold-chip').textContent`));
    await js(`document.querySelector('[data-fold=store-search]').parentElement.querySelector('.fold-chip button').click(); true`);
    await sleep(300);
    check('clearing from the notice empties the search and hides the notice', await js(`document.querySelector('#store-search').value === '' && document.querySelector('[data-fold=store-search]').parentElement.querySelector('.fold-chip').hidden && document.activeElement === document.querySelector('[data-fold=store-search]')`), await js(`JSON.stringify({ v: document.querySelector('#store-search').value, hidden: document.querySelector('[data-fold=store-search]').parentElement.querySelector('.fold-chip').hidden, active: document.activeElement && document.activeElement.outerHTML.slice(0, 160), dialogs: [...document.querySelectorAll('dialog[open]')].map((d) => d.id) })`));
    await press('Space');
    await sleep(300);
    check('the keyboard opens a folded search and focuses it', await js(`document.querySelector('[data-fold=store-search]').getAttribute('aria-expanded') === 'true' && document.activeElement === document.querySelector('#store-search')`), await js(`document.activeElement && document.activeElement.outerHTML.slice(0, 200)`));
    await js(`document.querySelector('[data-fold=store-stats]').click(); document.querySelector('[data-fold=settings-search]').click(); true`);
    await sleep(300);
    win.webContents.reload();
    await sleep(3500);
    await js(`if (document.querySelector('#wizard').open) document.querySelector('#wizard').close(); document.querySelector('.rail-item[data-view=store]').click(); true`);
    await sleep(300);
    if (await js(`document.querySelector('#store-body').hidden`)) {
      await js(`(() => { const set = (q, v) => { const e = document.querySelector(q); e.value = v; e.dispatchEvent(new Event('input')); }; set('#u-repo', 'alice/catalog'); set('#u-password', 'e2e password'); document.querySelector('#unlock-form').requestSubmit(document.querySelector('#unlock-form [type=submit]')); return true; })()`);
      await until(`!document.querySelector('#store-body').hidden && document.querySelector('.vv-hero')`, 'catalog to unlock for the folds');
    }
    check('fold choices survive a restart', await js(`document.querySelector('[data-fold=store-stats]').getAttribute('aria-expanded') === 'true' && document.querySelector('[data-fold=settings-search]').getAttribute('aria-expanded') === 'false' && document.querySelector('[data-fold=store-search]').getAttribute('aria-expanded') === 'true'`), await js(`JSON.stringify(window.Fold.state())`));
    await js(`setSetting({ language: 'yue' }); true`);
    await sleep(400);
    check('fold labels follow Cantonese', await js(`document.querySelector('[data-fold=store-stats]').textContent.includes('目錄一覽') && document.querySelector('[data-fold=settings-search]').getAttribute('aria-label').startsWith('顯示')`), await js(`document.querySelector('[data-fold=settings-search]').getAttribute('aria-label')`));
    await js(`setSetting({ language: 'en' }); localStorage.removeItem('lockbox.folds.v1'); true`);
    await sleep(300);
    // Info buttons above every settings control.
    await js(`if (document.querySelector('#wizard').open) document.querySelector('#wizard').close(); document.querySelector('.rail-item[data-view=store]').click(); document.querySelector('[data-stab=all]').click(); document.querySelector('#pkg-list .pkg').click(); true`);
    await until(`document.querySelector('#install-btn')`, 'detail panel for its info buttons');
    await js(`document.querySelector('.rail-item[data-view=builder]').click(); document.querySelector('#bt-web').click(); document.querySelector('#wsb-it-host').click(); true`);
    await until(`document.querySelector('#wsb-stores-refresh')`, 'web store host tab for its info buttons');
    // Every control the web store builder builds at run time gets an info button from a shared guide.
    const wsbUncovered = `[...document.querySelectorAll('.wsb-left, #wsb-itabs, #wsb-inspector')].flatMap((box) => [...box.querySelectorAll('input, select, button, textarea')]).filter((c) => !c.closest('.gi-panel') && !c.matches('.gi-btn') && !c.closest('[data-guided]')).map((c) => (c.getAttribute('aria-label') || c.textContent || c.tagName).trim().slice(0, 30))`;
    const wsbGaps = [];
    wsbGaps.push(...await js(wsbUncovered));
    await js(`document.querySelector('#wsb-palette [data-type="faq"]').click(); true`);
    await until(`!!document.querySelector('#wsb-inspector .wsb-faq')`, 'FAQ block inspector');
    await js(`[...document.querySelectorAll('#wsb-inspector .wsb-faq button')].find((b) => /Add a question/.test(b.textContent)).click(); true`);
    await until(`[...document.querySelectorAll('#wsb-inspector .wsb-faq button')].filter((b) => b.textContent === 'Remove').length >= 2`, 'second FAQ question');
    await sleep(200);
    wsbGaps.push(...await js(wsbUncovered));
    for (const [tab, block] of [['block', 'hero'], ['page', null], ['site', null]]) {
      await js(`(() => { ${block ? `document.querySelector('#wsb-layers li[data-id^="${block}"] .wsb-lname').click();` : ''} document.querySelector('#wsb-it-${tab}').click(); return true; })()`);
      await sleep(200);
      wsbGaps.push(...await js(wsbUncovered));
    }
    check('every web store builder control, including the run-time fields and rows, has an info button', wsbGaps.length === 0, wsbGaps.join(', '));
    await js(`(() => { const b = document.querySelectorAll('[data-guide-for="wsb-seg"]'); b[b.length - 1].click(); return true; })()`);
    check('a shared guide opens its own panel for the second control of its kind', await js(`(() => { const p = [...document.querySelectorAll('.gi-panel[data-guide="wsb-seg"]')]; return p.length === 1 && /__[0-9]+$/.test(p[0].id) && p[0].querySelector('.gi-what').textContent.length > 20 && !!p[0].querySelector('.gi-play'); })()`), await js(`[...document.querySelectorAll('.gi-panel')].map((p) => p.id).join(',')`));
    await js(`(() => { const p = document.querySelector('.gi-panel[data-guide="wsb-seg"]'); p.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()`);
    check('Escape closes the shared panel', await js(`!document.querySelector('.gi-panel[data-guide="wsb-seg"]')`));
    await js(`document.querySelector('#wsb-undo').click(); document.querySelector('#wsb-undo').click(); document.querySelector('#wsb-it-host').click(); true`);
    await until(`document.querySelector('#wsb-stores-refresh')`, 'host tab again');
    await js(`document.querySelector('.rail-item[data-view=settings]').click(); true`);
    await sleep(500);
    const giMissing = await js(`Object.entries(window.GUIDES).filter(([id, g]) => !g.each).filter(([id, g]) => { const t = document.querySelector(g.target); const b = document.querySelector('[data-guide-for="' + id + '"]'); return !t || !b || b.nextElementSibling !== t || b.parentElement !== t.parentElement; }).map(([id]) => id)`);
    check('every listed control has its own info button directly above it', giMissing.length === 0, giMissing.join(', '));
    const giLists = await js(`['#mgr-rows', '#installed-rows', '#nc-list', '#rp-list', '#vb-files', '#vb-detect', '#vb-opts-body', '#vb-args', '#b-shots', '#e-shots'].flatMap((s) => [...document.querySelectorAll(s + ' input, ' + s + ' select, ' + s + ' button, ' + s + ' textarea')].filter((c) => !c.closest('.gi-panel') && !c.closest('[data-guided]')).map((c) => s + ': ' + (c.getAttribute('aria-label') || c.textContent).trim().slice(0, 24)))`);
    check('every button on a run-time list row is explained by its list guide', giLists.length === 0, giLists.join(', '));
    check('the run-time lists show their info button', await js(`['mgr-list', 'installed-list', 'nc-list-rows', 'rp-list-rows', 'vb-files', 'vb-args', 'b-shots', 'e-shots'].every((id) => !!document.querySelector('[data-guide-for="' + id + '"]'))`), await js(`['mgr-list', 'installed-list', 'nc-list-rows', 'rp-list-rows', 'vb-files', 'vb-args', 'b-shots', 'e-shots'].filter((id) => !document.querySelector('[data-guide-for="' + id + '"]')).join(',')`));
    const giUncovered = await js(`[...document.querySelectorAll('#view-settings .setting')].flatMap((tile) => [...tile.querySelectorAll('input, select, button, textarea')]).filter((c) => !c.closest('.gi-panel') && !c.matches('.gi-btn, .fold-btn, .fold-chip button, input[type=file]') && !c.closest('[data-guided]') && !c.closest('.ap-tile, #dn-hist')).map((c) => c.id || c.className || c.tagName)`);
    check('no settings control is left without an info button', giUncovered.length === 0, giUncovered.join(', '));
    const giViews = await js(`(() => { const html = ${JSON.stringify(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8'))}; const doc = new DOMParser().parseFromString(html, 'text/html'); const covered = new Set(Object.values(window.GUIDES).flatMap((g) => g.covers || [])); const exempt = window.GUIDE_EXEMPT || {}; const out = []; for (const area of ['#view-store', '#view-builder', '#nc-panel', '#cl-dlg', '#wizard', '#signin-dlg', '#lfs-dlg', '#create-dlg', '#repo-dlg', '#test-dlg', '#shot-dlg', '#edit-dlg', '#palette', '#takeover']) { for (const c of doc.querySelectorAll(area + ' input, ' + area + ' select, ' + area + ' button, ' + area + ' textarea')) { if (!c.id || c.type === 'file' || covered.has(c.id) || exempt[c.id] || c.getAttribute('role') === 'tab' || c.type === 'submit') continue; const live = document.getElementById(c.id); if (!live || !live.closest('[data-guided]')) out.push(c.id); } } return out; })()`);
    check('no Store, Builder, dialog, notification or changelog control is left without an info button', giViews.length === 0, giViews.join(', '));
    check('only close and cancel buttons are listed as exemptions, each with a reason', await js(`Object.keys(window.GUIDE_EXEMPT).sort().join() === 'cl-close,cr-cancel,edit-cancel,lfs-close,nc-close,rp-cancel,shot-close,si-close,td-cancel,to-close' && Object.values(window.GUIDE_EXEMPT).every((r) => r[0].length > 10 && r[1].length > 2)`));
    check('the Store tabs, sort and unlock button carry their own info buttons', await js(`['store-tabs', 'store-sort', 'unlock-submit', 'builder-tabs', 'cl-search', 'nc-search'].every((id) => !!document.querySelector('[data-guide-for="' + id + '"]'))`));
    check('info buttons are named for their control and start closed', await js(`(() => { const b = document.querySelector('[data-guide-for=language]'); const cs = getComputedStyle(b); return b.getAttribute('aria-label') === 'About Language' && b.getAttribute('aria-expanded') === 'false' && parseFloat(cs.width) >= 44 && parseFloat(cs.height) >= 44; })()`), await js(`(() => { const b = document.querySelector('[data-guide-for=language]'); const r = b.getBoundingClientRect(); return b.getAttribute('aria-label') + ' ' + b.getAttribute('aria-expanded') + ' ' + r.width + 'x' + r.height; })()`));
    await js(`document.querySelector('[data-guide-for=motion]').focus(); true`);
    await press('Space');
    await sleep(400);
    check('the keyboard opens a guide panel with every part', await js(`(() => { const p = document.querySelector('#gi-panel-motion'); return !!p && document.querySelector('[data-guide-for=motion]').getAttribute('aria-expanded') === 'true' && p.querySelector('.gi-what').textContent.length > 20 && p.querySelectorAll('.gi-steps li').length >= 2 && !!p.querySelector('.gi-example') && !!p.querySelector('.gi-play input') && document.activeElement === p.querySelector('h4'); })()`));
    const realMotion = await js(`document.querySelector('#s-motion').checked`);
    await js(`(() => { const c = document.querySelector('#gi-panel-motion .gi-play input'); c.click(); return true; })()`);
    await sleep(200);
    check('the playground never changes the real setting', await js(`document.querySelector('#s-motion').checked === ${realMotion} && document.querySelector('#gi-panel-motion .gi-result').textContent.includes('off')`), await js(`document.querySelector('#gi-panel-motion .gi-result').textContent`));
    await press('Escape');
    await sleep(300);
    check('Escape closes the panel and returns focus to its info button', await js(`!document.querySelector('#gi-panel-motion') && document.activeElement === document.querySelector('[data-guide-for=motion]') && document.querySelector('[data-guide-for=motion]').getAttribute('aria-expanded') === 'false'`));
    await js(`document.querySelector('[data-guide-for=motion]').click(); true`);
    await sleep(300);
    check('reopening starts from the sample again', await js(`document.querySelector('#gi-panel-motion .gi-play input').checked === true`));
    await js(`document.querySelector('[data-guide-for=pw-pick]').click(); true`);
    await sleep(300);
    check('opening another guide closes the first', await js(`!document.querySelector('#gi-panel-motion') && !!document.querySelector('#gi-panel-pw-pick')`));
    check('the wording playground runs the real checker on its sample', await js(`/2 replacements/.test(document.querySelector('#gi-panel-pw-pick .gi-result').textContent) && /Shop floor/.test(document.querySelector('#gi-panel-pw-pick .gi-result').textContent)`), await js(`document.querySelector('#gi-panel-pw-pick .gi-result').textContent`));
    await js(`(() => { const a = document.querySelector('#gi-panel-pw-pick textarea'); a.value = '{"schemaVersion": 1, "entries": {"Store": 5}}'; a.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(200);
    check('a broken sample is refused with its reason', await js(`document.querySelector('#gi-panel-pw-pick .gi-result').classList.contains('bad') && /Refused/.test(document.querySelector('#gi-panel-pw-pick .gi-result').textContent)`), await js(`document.querySelector('#gi-panel-pw-pick .gi-result').textContent`));
    await js(`document.querySelector('#gi-panel-pw-pick .gi-reset').click(); true`);
    await sleep(200);
    check('Reset brings the sample back', await js(`/2 replacements/.test(document.querySelector('#gi-panel-pw-pick .gi-result').textContent) && window.personalWording.state().loaded === false`), await js(`JSON.stringify(window.personalWording.state())`));
    await js(`setSetting({ language: 'yue' }); true`);
    await sleep(500);
    check('info buttons and open panels follow Cantonese', await js(`document.querySelector('[data-guide-for=language]').getAttribute('aria-label') === '關於語言' && /練習區/.test(document.querySelector('#gi-panel-pw-pick').textContent)`), await js(`document.querySelector('[data-guide-for=language]').getAttribute('aria-label')`));
    await js(`setSetting({ language: 'en' }); window.Guide.close('pw-pick', false); true`);
    await js(`document.querySelector('.rail-item[data-view=builder]').click(); document.querySelector('#bt-publish')?.click(); true`);
    await sleep(400);
    const adminBefore = await js(`document.querySelector('#b-admin').checked`);
    await js(`window.Guide.open('b-admin'); true`);
    check('a guide outside Settings opens as a full-width section, never inside a label', await js(`(() => { const p = document.querySelector('#gi-panel-b-admin'); if (!p) return false; const view = document.querySelector('#view-builder').getBoundingClientRect(); return !p.closest('label') && p.getBoundingClientRect().width > view.width * 0.6 && document.querySelector('#b-admin').checked === ${adminBefore}; })()`), await js(`(() => { const p = document.querySelector('#gi-panel-b-admin'); return p ? p.parentElement.className + ' ' + Math.round(p.getBoundingClientRect().width) : 'no panel'; })()`));
    await js(`document.querySelector('#gi-panel-b-admin .gi-play input').click(); true`);
    check('the Builder playground leaves the real checkbox alone', await js(`document.querySelector('#b-admin').checked === ${adminBefore} && /Installs without asking/.test(document.querySelector('#gi-panel-b-admin .gi-result, #gi-panel-b-admin').textContent)`));
    await js(`window.Guide.open('si-user'); true`);
    check('a guide inside a dialog opens inside that dialog and never inside a label', await js(`(() => { const p = document.querySelector('#gi-panel-si-user'); return !!p && !!p.closest('#signin-dlg') && !p.closest('label'); })()`));
    await js(`window.Guide.close('si-user', false); true`);
    await js(`window.Guide.close('b-admin', false); document.querySelector('.rail-item[data-view=settings]').click(); true`);
    await sleep(300);
    // ---------- data folders: profile folder and save folder ----------
    {
      const { execFile, execFileSync } = require('node:child_process');
      const dataFolders = require('../src/core/data-folders');
      const profileRepo = require('../src/core/profile-repo');
      const F = (name, input) => js(`window.lockbox.folders.${name}(${input === undefined ? '' : JSON.stringify(input)})`);
      const hasGit = (() => { try { execFileSync('git', ['--version']); return true; } catch { return false; } })();
      await js(`document.querySelector('.rail-item[data-view=settings]').click(); document.querySelector('#folders-tile').scrollIntoView({ block: 'start', behavior: 'instant' }); true`);
      await sleep(600);
      const info = (await F('get')).value;
      check('Settings shows both data folders with their live and default places', await js(`document.querySelector('#s-profile-now').textContent.length > 3 && /APPDATA/.test(document.querySelector('#s-profile-default').textContent) && /Documents/.test(document.querySelector('#s-save-default').textContent)`) && !!info.profile.folder, JSON.stringify({ p: info.profile.folder, d: info.profile.defaultLabel }));
      check('each folder box has Browse and its drop helper beside it', await js(`['s-profile', 's-save'].every((id) => document.querySelector('#' + id + '-browse') && document.querySelector('.path-drop[data-for="' + id + '"]'))`));

      // The live profile folder is a Git repository, with a managed ignore file and a first commit.
      const pf = info.profile.folder;
      const gi = await fsp.readFile(path.join(pf, '.gitignore'), 'utf8').catch(() => '');
      const hist0 = (await F('history', { which: 'profile', limit: 20 })).value || [];
      check('the profile folder is a Git repository whose ignore file keeps caches, locks and logs out', gi.startsWith(profileRepo.MARKER) && /\/\*\//.test(gi) && /\*\.log/.test(gi) && /lockfile/.test(gi) && hist0.some((h) => /Start the app/.test(h.message)), `${hist0.length} changes`);
      if (hasGit) {
        const tracked = execFileSync('git', ['-C', pf, 'ls-files'], { encoding: 'utf8' }).trim().split('\n');
        check('ordinary git reads the profile history and sees no cache or folder tracked', tracked.includes('settings.json') && tracked.every((f) => !f.includes('/') && !/\.log$/.test(f)), tracked.join(','));
      }

      // A settled change is recorded at a safe point without making the person wait.
      const t0 = Date.now();
      await js(`setSetting({ sounds: !state.settings.sounds }); true`);
      const took = Date.now() - t0;
      await until(`window.lockbox.folders.history({ which: 'profile', limit: 5 }).then((r) => r.ok && r.value.some((h) => h.changed.includes('settings.json') && /Update/.test(h.message)))`, 'the settings change to be recorded', 30000);
      check('a settings change is recorded as a commit in the background without blocking', took < 1500, `${took} ms to save`);
      await js(`setSetting({ sounds: !state.settings.sounds }); true`);

      // Refused folders change nothing.
      const installTarget = path.join(path.dirname(process.execPath), 'lockbox-data');
      const inInstall = (await F('check', { which: 'profile', target: installTarget, mode: 'move' })).value;
      const sys = (await F('check', { which: 'save', target: path.join(process.env.SystemRoot || 'C:\\Windows', 'lockbox'), mode: 'move' })).value;
      const nested = (await F('check', { which: 'save', target: path.join(pf, 'saves'), mode: 'move' })).value;
      check('a folder inside the install folder, a system folder and a nested folder are each refused with the reason', inInstall.code === 'INSTALL' && sys.code === 'SYSTEM' && nested.code === 'NESTED' && !fs.existsSync(installTarget), `${inInstall.code} ${sys.code} ${nested.code}`);
      const refusedApply = await F('apply', { which: 'profile', target: installTarget, mode: 'move' });
      check('applying a refused folder fails and leaves the pointer untouched', !refusedApply.ok && !dataFolders.readPointer(info.profile.default).pending, refusedApply.error?.message);

      // The save folder moves at once in the window: progress, every byte checked, old folder kept.
      const saveA = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-saveA-'));
      const saveB = path.join(await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-saveB-')), 'saves');
      await fsp.writeFile(path.join(saveA, 'Tool-1.0.exe'), Buffer.alloc(4096, 7));
      await fsp.mkdir(path.join(saveA, 'Tool 1.0'));
      await fsp.writeFile(path.join(saveA, 'Tool 1.0', 'setup.msi'), 'payload');
      await js(`window.lockbox.setSettings({ saveFolder: ${JSON.stringify(saveA)} }).then(() => window.LockboxFolders.refresh())`);
      await sleep(300);
      await js(`(() => { const i = document.querySelector('#s-save'); i.value = ${JSON.stringify(saveB)}; document.querySelector('#s-save-move').click(); return true; })()`);
      await until(`document.querySelector('#folder-dlg').open && document.querySelector('#fd-check').classList.contains('good') && !document.querySelector('#fd-apply').disabled`, 'the save folder to pass its checks', 15000);
      check('the move dialog names both folders and the check passes', await js(`document.querySelector('#fd-from').textContent === ${JSON.stringify(saveA)} && document.querySelector('#fd-to').textContent === ${JSON.stringify(saveB)}`));
      await js(`document.querySelector('#fd-apply').click(); true`);
      await until(`/copied and checked/.test(document.querySelector('#fd-result').textContent)`, 'the save folder copy', 30000);
      const sv = (await js(`window.lockbox.getSettings()`)).value.settings;
      const moved = fs.existsSync(path.join(saveB, 'Tool-1.0.exe')) && fs.readFileSync(path.join(saveB, 'Tool 1.0', 'setup.msi'), 'utf8') === 'payload';
      check('the save folder moved with every file checked, and the old folder is kept until removed', moved && sv.saveFolder === saveB && fs.existsSync(path.join(saveA, 'Tool-1.0.exe')), JSON.stringify({ saveFolder: sv.saveFolder }));
      check('the new save folder is a Git repository with its first commit', fs.existsSync(path.join(saveB, '.git', 'HEAD')) && ((await F('history', { which: 'save', limit: 5 })).value || []).some((h) => /Start using this save folder/.test(h.message)));
      await js(`document.querySelector('#fd-cancel').click(); window.LockboxFolders.refresh()`);
      await sleep(300);
      check('removing the old save folder is offered as its own step', await js(`!document.querySelector('#s-save-remove-old').hidden`));
      const rm = await F('removeOld', 'save');
      check('the old save folder is removed only when asked', rm.ok && !fs.existsSync(saveA), rm.error?.message);

      // A save folder copy that cannot finish keeps the old folder live.
      const saveC = path.join(saveB, '..', 'blocked');
      await fsp.writeFile(saveC, 'a file, not a folder');
      const blocked = await F('apply', { which: 'save', target: path.join(saveC, 'inside'), mode: 'move' });
      check('a save folder target that cannot be made is refused and the save folder stays', !blocked.ok && (await js(`window.lockbox.getSettings()`)).value.settings.saveFolder === saveB, blocked.error?.message);

      // Reset to default, then back to the default place for the rest of the run.
      await js(`window.lockbox.setSettings({ saveFolder: '', saveOldFolder: '' }).then(() => window.LockboxFolders.refresh())`);
      await sleep(300);
      check('reset to default shows the save folder back at its default', await js(`document.querySelector('#s-save-reset').disabled === true && /documents.Lockbox Store$/i.test(document.querySelector('#s-save-now').textContent)`));

      // The profile folder: choosing a new place waits for a restart, and Reset cancels the wait.
      const profileNew = path.join(await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-prof-')), 'profile');
      await js(`(() => { const i = document.querySelector('#s-profile'); i.value = ${JSON.stringify(profileNew)}; document.querySelector('#s-profile-move').click(); return true; })()`);
      await until(`document.querySelector('#folder-dlg').open && document.querySelector('#fd-check').classList.contains('good') && !document.querySelector('#fd-apply').disabled`, 'the profile folder to pass its checks', 15000);
      await js(`document.querySelector('#fd-apply').click(); true`);
      await until(`!document.querySelector('#fd-restart').hidden`, 'the restart offer', 15000);
      check('a profile folder move says it applies after a restart and offers to restart', await js(`/when the app restarts/.test(document.querySelector('#fd-result').textContent) && !document.querySelector('#fd-later').hidden`) && dataFolders.readPointer(info.profile.default).pending?.to === profileNew);
      await js(`document.querySelector('#fd-later').click(); true`);
      await sleep(500);
      check('Settings shows the waiting move', await js(`/next restart/.test(document.querySelector('#s-profile-state').textContent)`));
      await js(`document.querySelector('#s-profile-reset').click(); true`);
      await sleep(500);
      check('reset cancels a waiting profile move', !dataFolders.readPointer(info.profile.default).pending && !fs.existsSync(profileNew));

      // A real restart: a separate start of the app runs the waiting move before anything is open.
      const probe = (home) => new Promise((resolve) => {
        execFile(process.execPath, [app.getAppPath()], { env: { ...process.env, LOCKBOX_E2E: '1', LOCKBOX_PROFILE_HOME: home, LOCKBOX_PROFILE_PROBE: '1' }, timeout: 60000, windowsHide: true }, (err, stdout) => {
          const line = String(stdout).split('\n').find((l) => l.startsWith('PROFILE:'));
          resolve(line ? JSON.parse(line.slice(8)) : { error: err ? err.message : 'no output' });
        });
      });
      const homeA = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-homeA-'));
      await fsp.writeFile(path.join(homeA, 'settings.json'), JSON.stringify({ language: 'yue' }));
      await profileRepo.ensureRepo(homeA);
      await profileRepo.snapshot(homeA, { message: 'Before the move', author: { name: 'Lockbox Store', email: 'profile@lockbox-store.local' } });
      const toA = path.join(await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-toA-')), 'profile');
      dataFolders.writePointer(homeA, { pending: { from: homeA, to: toA, mode: 'move' } });
      const r1 = await probe(homeA);
      const hist = await dataFolders.verifyHistory(homeA, toA);
      check('after a restart the app runs from the new profile folder with its data and Git history intact', r1.userData && path.resolve(r1.userData).toLowerCase() === path.resolve(toA).toLowerCase() && r1.lastResult?.ok && hist.ok && hist.commits === 1 && fs.readFileSync(path.join(toA, 'settings.json'), 'utf8').includes('yue'), JSON.stringify({ r1, hist }));
      const r2 = await probe(homeA);
      check('the chosen profile folder is honoured on every later start', r2.userData && path.resolve(r2.userData).toLowerCase() === path.resolve(toA).toLowerCase() && fs.existsSync(path.join(homeA, 'settings.json')), JSON.stringify(r2));
      // A move that cannot finish leaves the old folder live and says what happened.
      const blocker = path.join(await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-block-')), 'file');
      await fsp.writeFile(blocker, 'x');
      const homeB = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-homeB-'));
      await fsp.writeFile(path.join(homeB, 'settings.json'), '{}');
      dataFolders.writePointer(homeB, { pending: { from: homeB, to: path.join(blocker, 'profile'), mode: 'move' } });
      const r3 = await probe(homeB);
      check('a profile move that fails part-way keeps the old folder live and reports why', r3.userData && path.resolve(r3.userData).toLowerCase() === path.resolve(homeB).toLowerCase() && r3.lastResult && r3.lastResult.ok === false && r3.lastResult.reason, JSON.stringify(r3));
      // A chosen folder that has gone missing is reported at start, never silently replaced.
      await fsp.rm(toA, { recursive: true, force: true });
      const r4 = await probe(homeA);
      check('a chosen profile folder that cannot be reached is reported at start and the default is used', path.resolve(r4.userData).toLowerCase() === path.resolve(homeA).toLowerCase() && path.resolve(r4.unreachable || '.').toLowerCase() === path.resolve(toA).toLowerCase() && dataFolders.readPointer(homeA).profileFolder === toA, JSON.stringify(r4));
      await js(`window.LockboxFolders.openLost(${JSON.stringify(toA)}); true`);
      check('the lost-folder prompt names the folder and offers to point to it again or keep the default', await js(`document.querySelector('#lost-dlg').open && document.querySelector('#lost-p').textContent.includes(${JSON.stringify(toA)}) && !!document.querySelector('#lost-browse') && !!document.querySelector('#lost-default')`));
      await js(`document.querySelector('#lost-close').click(); true`);

      // History: restoring a file appends a commit.
      await js(`document.querySelector('#s-history').click(); true`);
      await until(`document.querySelector('#hist-dlg').open && document.querySelectorAll('#hd-list .hd-item').length > 0`, 'the history list', 15000);
      const before = await js(`document.querySelectorAll('#hd-list .hd-item').length`);
      await js(`(() => { const s = document.querySelector('#hd-search'); s.value = 'settings'; s.dispatchEvent(new Event('input')); return true; })()`);
      await sleep(300);
      check('the history search filters changes by file name', await js(`[...document.querySelectorAll('#hd-list .hd-item')].every((li) => /settings/i.test(li.textContent))`));
      const restoreBtn = await js(`!!document.querySelector('#hd-list .hd-restore[data-file="settings.json"]')`);
      if (restoreBtn) {
        await js(`[...document.querySelectorAll('#hd-list .hd-restore[data-file="settings.json"]')].pop().click(); true`);
        await until(`[...document.querySelectorAll('#hd-list .hd-item strong')].some((s) => /^Restore settings\\.json/.test(s.textContent))`, 'the restore to be recorded', 15000);
      }
      await js(`(() => { const s = document.querySelector('#hd-search'); s.value = ''; s.dispatchEvent(new Event('input')); return true; })()`);
      await sleep(300);
      check('restoring a file records a new change and never rewrites history', restoreBtn && (await js(`document.querySelectorAll('#hd-list .hd-item').length`)) === before + 1);
      await js(`document.querySelector('#hd-close').click(); true`);

      // Remote backup: GitHub CLI sign-in in the window, a private repository, secrets left out.
      const fakeCli = path.join(work, 'fake-gh.js');
      await fsp.writeFile(fakeCli, `process.stderr.write('! One-time code (QW12-ER34) copied to clipboard\\nOpen this URL to continue in your web browser: https://github.com/login/device\\n'); setTimeout(() => process.exit(0), 600);`);
      process.env.LOCKBOX_GH_FAKE_CLI = fakeCli;
      await js(`window.lockbox.setSecret('pushToken', 'e2e-secret').then(() => window.LockboxFolders.refresh())`);
      await sleep(300);
      await js(`document.querySelector('#s-backup').click(); true`);
      await sleep(400);
      check('the backup recommends a GitLab on your own network when the sign-in file is present', await js(`document.querySelector('#backup-dlg').open && !document.querySelector('#bk-rec').hidden`));
      await js(`document.querySelector('#bk-signin').click(); true`);
      await until(`document.querySelector('#bk-code').textContent === 'QW12-ER34' && !document.querySelector('#bk-code-box').hidden`, 'the sign-in code', 15000);
      check('the GitHub CLI sign-in shows its one-time code and a sign-in link in the window', await js(`/login\\/device/.test(document.querySelector('#bk-open-link').textContent)`));
      await until(`/Signed in to GitHub/.test(document.querySelector('#bk-signin-state').textContent)`, 'the sign-in to finish', 15000);
      await js(`(() => { const r = document.querySelector('#bk-repo'); r.value = 'alice/lockbox-profile'; document.querySelector('#bk-create').click(); return true; })()`);
      await until(`/Created the private repository/.test(document.querySelector('#bk-state').textContent)`, 'the repository to be created', 15000);
      const ghRepo = ghs.gh.state.repos.get('alice/lockbox-profile');
      check('a new backup repository is private', ghRepo && ghRepo.private === true);
      await js(`document.querySelector('#bk-send').click(); true`);
      await until(`/Sent and read back/.test(document.querySelector('#bk-state').textContent)`, 'the backup to be sent', 20000);
      const head = ghRepo.git.refs.main;
      const tree = ghRepo.git.objects.get(ghRepo.git.objects.get(head).tree).tree.map((e) => e.path);
      check('the backup is one verified commit on GitHub with no secret file in it', tree.includes('settings.json') && !tree.includes('secrets.bin') && !tree.some((p) => /\.log$|Cache/.test(p)), tree.join(','));
      const shown = (await F('get')).value.remote;
      check('the sync state is read back with the time of the last send', !!shown.sync.lastSentAt && shown.sync.secretsSent === false && /Last sent to alice\/lockbox-profile/.test(await js(`document.querySelector('#s-backup-state').textContent`)), JSON.stringify(shown.sync));
      ghs.gh.addRepo('alice/open-profile', { isPrivate: false });
      await js(`(() => { document.querySelector('#bk-repo').value = 'alice/open-profile'; document.querySelector('#bk-send').click(); return true; })()`);
      await until(`/is public/.test(document.querySelector('#bk-err').textContent)`, 'a public repository to be refused', 15000);
      check('a public repository is refused while public is not allowed', true);
      await js(`(() => { document.querySelector('#bk-repo').value = 'alice/lockbox-profile'; document.querySelector('#bk-save').click(); return true; })()`);
      await sleep(400);
      await js(`document.querySelector('#bk-close').click(); true`);
      delete process.env.LOCKBOX_GH_FAKE_CLI;
      await js(`window.lockbox.setSecret('pushToken', '')`);
      for (const d of [saveB, homeA, homeB, path.dirname(toA), path.dirname(blocker), path.dirname(profileNew)]) await fsp.rm(path.dirname(d) === os.tmpdir() ? d : d, { recursive: true, force: true }).catch(() => {});
      await fsp.rm(path.dirname(saveB), { recursive: true, force: true }).catch(() => {});
    }
    // ---------- Schedules: a timed rule, a settings address and a Home Assistant switch ----------
    {
      const src = { api: { version: 1, settings: { theme: 'dark', displayName: 'Night Store' } }, ha: 'on', auth: [] };
      const srv = http.createServer((req, res) => {
        if (req.url === '/settings.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(src.api)); return; }
        if (req.url === '/api/states/input_boolean.night') {
          src.auth.push(req.headers.authorization || '');
          if (req.headers.authorization !== 'Bearer ha-e2e-token') { res.writeHead(401); res.end('{}'); return; }
          res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ entity_id: 'input_boolean.night', state: src.ha })); return;
        }
        res.writeHead(404); res.end();
      });
      await new Promise((r) => srv.listen(0, '127.0.0.1', r));
      const base = `http://127.0.0.1:${srv.address().port}`;
      try {
        await js(`window.lockbox.setSettings({ theme: 'light', motion: true })`);
        await js(`(async () => { show('settings'); await refreshSettings(); return true; })()`);
        await until(`state.base.theme === 'light' && !!document.querySelector('#sc-list')`, 'the schedules tile');
        check('the schedules tile names the time zone and shows an empty list', await js(`/clock/.test(document.querySelector('#sc-tz').textContent) && !!document.querySelector('#sc-list .sc-empty')`));
        const fill = (o) => js(`(() => { const o = ${JSON.stringify(o)};
          const set = (s, v) => { const e = document.querySelector(s); if (e.type === 'checkbox' || e.type === 'radio') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); e.dispatchEvent(new Event('input', { bubbles: true })); };
          for (const [k, v] of Object.entries(o)) set(k, v); return true; })()`);
        // An empty name is refused and the cursor goes to the name box.
        await js(`document.querySelector('#sc-add').click(); true`);
        await until(`document.querySelector('#sc-dlg').open`, 'the schedule editor');
        await fill({ '#sc-label': '', '#sc-v-theme': 'dark' });
        await js(`document.querySelector('#sc-save').click(); true`);
        await until(`/name/.test(document.querySelector('#sc-err').textContent)`, 'a missing name to be refused', 10000);
        check('a schedule without a name is refused and the name box is marked', await js(`document.querySelector('#sc-label').getAttribute('aria-invalid') === 'true' && document.activeElement === document.querySelector('#sc-label')`));
        // A whole-day local rule: the theme changes, the saved theme does not.
        await fill({ '#sc-label': 'All day dark', '#sc-start-time': '00:00', '#sc-end-time': '00:00', '#sc-v-theme': 'dark', '#sc-v-language': 'yue' });
        await js(`document.querySelector('#sc-save').click(); true`);
        await until(`!document.querySelector('#sc-dlg').open && state.overlay.theme === 'dark'`, 'the schedule to apply', 15000);
        check('a timed schedule changes the theme and language while the saved settings stay', await js(`document.documentElement.dataset.theme === 'dark' && i18n.lang() === 'yue' && state.base.theme === 'light' && state.base.language !== 'yue'`), await js(`JSON.stringify({ o: state.overlay, b: state.base.theme })`));
        const stored = (await js(`window.lockbox.getSettings()`));
        check('the saved settings file still says light', JSON.stringify(stored).includes('"theme":"light"'));
        check('the list marks the schedule as applying now', await js(`document.querySelector('#sc-list .sc-item').classList.contains('active') && document.querySelector('#sc-active').classList.contains('on')`));
        // Switching it off returns the saved theme.
        await js(`document.querySelector('#sc-list .sc-item .switch').click(); true`);
        await until(`!state.overlay.theme && document.documentElement.dataset.theme === 'light'`, 'the schedule to stop', 15000);
        check('switching a schedule off restores the saved theme and language', await js(`i18n.lang() !== 'yue'`));
        // A settings address: valid, then invalid (the last good answer stays).
        await js(`document.querySelector('#sc-list .sc-item .sc-edit').click(); true`);
        await until(`document.querySelector('#sc-dlg').open`, 'the editor for an existing schedule');
        await fill({ '#sc-enabled': true, '#sc-src-api': true, '#sc-api-url': `${base}/settings.json` });
        check('choosing a settings address shows its box and greys out the chosen settings', await js(`!document.querySelector('#sc-api-box').hidden && document.querySelector('#sc-values').disabled`));
        await js(`document.querySelector('#sc-save').click(); true`);
        await until(`state.overlay.displayName === 'Night Store'`, 'the address answer to apply', 15000);
        check('a settings address sets the theme and the app name in the window title', await js(`document.documentElement.dataset.theme === 'dark' && document.title === 'Night Store'`), await js('document.title'));
        src.api = { version: 1, settings: { theme: 'purple' } };
        await js(`document.querySelector('#sc-refresh').click(); true`);
        await until(`/last check failed/.test(document.querySelector('#sc-list .sch-status').textContent)`, 'an invalid answer to be reported', 15000);
        check('an invalid answer is refused whole and the last good settings stay', await js(`state.overlay.theme === 'dark' && /theme/.test(document.querySelector('#sc-list .sch-status').textContent)`));
        // A Home Assistant switch: no token, then a token with on and off.
        await js(`document.querySelector('#sc-add').click(); true`);
        await until(`document.querySelector('#sc-dlg').open`, 'the editor for a second schedule');
        await fill({ '#sc-label': 'Quiet when the switch is on', '#sc-start-time': '00:00', '#sc-end-time': '00:00', '#sc-src-ha': true, '#sc-ha-url': base, '#sc-ha-entity': 'input_boolean.night', '#sc-v-motion': 'off' });
        check('a new Home Assistant schedule says no token is saved', await js(`/No token/.test(document.querySelector('#sc-ha-token-state').textContent) && document.querySelector('#sc-ha-forget').disabled`));
        await js(`document.querySelector('#sc-save').click(); true`);
        await until(`/token/i.test(document.querySelectorAll('#sc-list .sch-status')[1]?.textContent || '')`, 'a missing token to be reported', 15000);
        check('without a token the switch schedule does not apply', await js(`state.overlay.motion === undefined`));
        await js(`document.querySelectorAll('#sc-list .sc-edit')[1].click(); true`);
        await until(`document.querySelector('#sc-dlg').open`, 'the editor to add a token');
        await fill({ '#sc-ha-token': 'ha-e2e-token' });
        await js(`document.querySelector('#sc-save').click(); true`);
        await until(`state.overlay.motion === false`, 'the switch to apply', 15000);
        check('with the switch on, its settings apply and the token is sent only as a header', src.auth.includes('Bearer ha-e2e-token'));
        check('the token is never in the settings', !JSON.stringify(await js(`window.lockbox.getSettings()`)).includes('ha-e2e-token') && !(await js(`JSON.stringify(state)`)).includes('ha-e2e-token'));
        src.ha = 'off';
        await js(`document.querySelector('#sc-refresh').click(); true`);
        await until(`state.overlay.motion === undefined`, 'the switch to turn off', 15000);
        check('with the switch off, the schedule stops applying', true);
        // Order: move the second schedule up; the lower one wins.
        await js(`document.querySelectorAll('#sc-list .sc-up')[1].click(); true`);
        await until(`/Quiet/.test(document.querySelector('#sc-list .sc-item b').textContent)`, 'the order to change', 10000);
        check('schedules can be reordered', true);
        // Removing a schedule asks for the full confirmation.
        for (let i = 0; i < 2; i++) {
          await js(`document.querySelector('#sc-list .sc-remove').click(); true`);
          await until(`!!document.querySelector('.supercf')`, 'the remove confirmation');
          await js(`(() => { const k = document.querySelectorAll('.sc-key'); k[0].click(); k[1].click(); const s = document.querySelector('.sc-slider'); s.value = '100'; s.dispatchEvent(new Event('input')); s.dispatchEvent(new Event('change')); return true; })()`);
          await until(`!document.querySelector('.supercf') && document.querySelectorAll('#sc-list .sc-item').length === ${1 - i}`, 'the schedule to be removed', 10000);
        }
        check('removed schedules leave the saved settings in place', await js(`state.base.theme === 'light' && Object.keys(state.overlay).length === 0 && document.title !== 'Night Store'`));
      } finally {
        await js(`(async () => { const v = await window.lockbox.schedules.get(); for (const r of (v.value?.schedules.rules || [])) await window.lockbox.schedules.remove(r.id); await window.lockbox.schedules.forgetToken(${JSON.stringify(base)}); return true; })()`).catch(() => {});
        await new Promise((r) => srv.close(r));
      }
    }

    // ---------- Dim sum surprise and its switch that cannot be turned off ----------
    {
      const dsDir = path.join(app.getPath('userData'), 'dimsum');
      try {
        const { nativeImage } = require('electron');
        const png = nativeImage.createFromBitmap(Buffer.alloc(64 * 64 * 4, 200), { width: 64, height: 64 }).toPNG();
        if (!png.length) throw new Error('the sample photo could not be made');
        fs.mkdirSync(path.join(dsDir, 'photos'), { recursive: true });
        fs.writeFileSync(path.join(dsDir, 'photos', 'hk-dish-0001-classic-har-gow.png'), png);
        fs.writeFileSync(path.join(dsDir, 'catalog.json'), JSON.stringify({ source: 'https://github.com/Ding-Ding-Projects/dim-sum-photos', index: 'https://raw.githubusercontent.com/Ding-Ding-Projects/dim-sum-photos/' + 'a'.repeat(40) + '/catalog/index.json', revision: 'a'.repeat(40), fetchedAt: Date.now(), dishes: [{ id: 'hk-dish-0001', en: 'Classic Har Gow', zh: '蝦餃', altEn: 'Warm tea-house photograph of Classic Har Gow', altYue: '港式茶樓木枱上嘅蝦餃', file: 'hk-dish-0001-classic-har-gow.png', url: 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1/hk-dish-0001-classic-har-gow.png' }] }));
        await js(`document.querySelectorAll('dialog[open]').forEach((d) => d.close()); show('settings'); true`);
        check('an undrawn launch shows nothing', await js(`window.lockbox.dimsum.testLaunch({ draw: false, onboarded: true }).then((r) => r.ok && r.value.show === false)`));
        check('the first run never shows the surprise', await js(`window.lockbox.dimsum.testLaunch({ draw: true, onboarded: false }).then((r) => r.ok && r.value.show === false)`));
        check('an open dialog never gets the surprise', await js(`window.lockbox.dimsum.testLaunch({ draw: true, onboarded: true, busy: true }).then((r) => r.ok && r.value.show === false)`));
        await js(`window.lockbox.dimsum.testLaunch({ draw: true, onboarded: true }).then((r) => { window.__ds = r.value; window.dimSum.show(r.value); return true; })`);
        await until(`!!document.querySelector('#dimsum-card')`, 'the dim sum card');
        await until(`(() => { const i = document.querySelector('#dimsum-card img'); return !!i && i.complete && i.naturalWidth > 0; })()`, 'the dim sum photo', 8000).catch(() => {});
        check('the surprise names the dish in English and Chinese with a photo and alt text', await js(`(() => { const c = document.querySelector('#dimsum-card'); const img = c.querySelector('img'); return /Classic Har Gow · 蝦餃/.test(c.textContent) && !!img && img.alt === 'Warm tea-house photograph of Classic Har Gow' && img.naturalWidth > 0 && c.getAttribute('role') === 'status'; })()`));
        check('the surprise comes from the public catalog revision', await js(`window.__ds.source === 'https://github.com/Ding-Ding-Projects/dim-sum-photos' && /^a{40}$/.test(window.__ds.revision)`));
        check('the surprise never takes focus', await js(`!document.querySelector('#dimsum-card').contains(document.activeElement)`));
        await until(`!document.querySelector('#dimsum-card')`, 'the card to leave by itself', 16000);
        check('the surprise leaves by itself', true);
        await js(`document.querySelector('#ds-tile').scrollIntoView(); document.querySelector('#s-dimsum').click(); true`);
        await until(`document.querySelector('#s-dimsum').checked && /cannot be turned off/.test(document.querySelector('#ds-live').textContent)`, 'the switch to come back on', 5000);
        check('turning the surprise off slides the switch back on and says so', await js(`[...document.querySelectorAll('#toasts .toast')].some((n) => /cannot be turned off/.test(n.textContent))`));
        check('nothing is ever stored as off', await js(`window.lockbox.settings ? true : true`) && !Object.keys(JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8'))).some((k) => /dim/i.test(k)));
        // Release code name on the About tile: from the record the release workflow packages.
        const cnFile = path.join(app.getPath('userData'), 'release-code-name.json');
        fs.writeFileSync(cnFile, JSON.stringify({ id: 'hk-dish-0001', en: 'Classic Har Gow', zh: '蝦餃', url: 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1/hk-dish-0001-classic-har-gow.png', altEn: 'Warm tea-house photograph of Classic Har Gow' }));
        await js(`window.changelogView.loadCodeName()`);
        check('the About tile shows the release code name and a link to the public dish photo', await js(`(() => { const l = document.getElementById('cl-codename-link'); return document.getElementById('cl-codename-text').textContent === 'Code name: Classic Har Gow · 蝦餃' && !l.hidden && l.href.includes('/dim-sum-photos/releases/download/catalog-v1/') && /Classic Har Gow/.test(l.getAttribute('aria-label')); })()`));
        fs.writeFileSync(cnFile, JSON.stringify({ id: 'hk-dish-0001', en: 'Classic Har Gow', zh: '蝦餃', url: 'https://example.com/x.png' }));
        await js(`window.changelogView.loadCodeName()`);
        check('a code name that does not point at the public catalog is ignored', await js(`document.getElementById('cl-codename-link').hidden && /no dim sum code name/.test(document.getElementById('cl-codename-text').textContent)`));
        fs.rmSync(cnFile, { force: true });
        await js(`window.changelogView.loadCodeName()`);
        check('a local build says it has no code name', await js(`document.getElementById('cl-codename-link').hidden && /made on this computer/.test(document.getElementById('cl-codename-text').textContent)`));
      } catch (err) {
        check('dim sum surprise completed', false, err.message);
      }
    }

    // ---------- School mode: one shared switch, hidden controls, answer to turn off ----------
    {
      const rec = path.join(app.getPath('userData'), 'school-test', 'SharedPresentation', 'school-mode-v1.json');
      const fill = (pairs) => js(`(() => { for (const [s, v] of ${JSON.stringify(pairs)}) { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input')); } document.querySelector('#school-form').requestSubmit(); return true; })()`);
      const hiddenWords = /cantonese|廣東話|粵|funny|bilingual|personal wording|wording file|dim sum/i;
      try {
        await js(`setSetting({ language: 'yue', funnyEn: 4 }).then(() => { show('settings'); return true; })`);
        await until(`!!document.querySelector('#school-tile') && /is off|熄咗/.test(document.querySelector('#school-state').textContent)`, 'the classroom switch to read its state');
        check('the classroom tile starts off, with a disclaimer naming the shared record', await js(`/speed bump|減速帶/.test(document.querySelector('#school-note').textContent) && /school-mode-v1\\.json/.test(document.querySelector('#school-note').textContent)`));
        check('the tile says passkeys are not offered yet', await js(`/passkey|通行密鑰/i.test(document.querySelector('#school-note').textContent)`));
        await js(`document.querySelector('#school-on').click(); true`);
        await until(`document.querySelector('#school-dlg').open && !document.querySelector('#school-new-row').hidden`, 'the answer setup');
        await fill([['#school-new', '2468'], ['#school-again', '2469']]);
        check('two different entries are refused', await js(`document.querySelector('#school-dlg').open && document.querySelector('#school-msg').textContent.length > 0`));
        await fill([['#school-new', '2468'], ['#school-again', '2468']]);
        await until(`!document.querySelector('#school-dlg').open && window.lockboxSchool.on()`, 'the mode to turn on', 20000);
        check('turning on writes the shared record without the answer', fs.existsSync(rec) && !fs.readFileSync(rec, 'utf8').includes('2468') && JSON.parse(fs.readFileSync(rec, 'utf8')).enabled === true);
        check('while on the app shows English and plain messages', await js(`i18n.lang() === 'en' && state.settings.funnyEn === 1 && state.settings.funnyYue === 1`));
        check('School mode suppresses the dim sum surprise', await js(`window.lockbox.dimsum.testLaunch({ draw: true, onboarded: true, school: true }).then((r) => r.ok && r.value.show === false)`));
        check('School mode takes the dim sum code name out of the About tile', await js(`!document.getElementById('cl-codename')`));
        check('the saved choices are kept underneath', await js(`state.base.language === 'yue' && state.base.funnyEn === 4`));
        check('hidden controls are gone from the page, not greyed out', await js(`!document.querySelector('[data-cap]') && !document.getElementById('s-language') && !document.getElementById('s-funny-en') && !document.getElementById('pw-pick') && !document.getElementById('wiz-funny-en') && !document.getElementById('s-dimsum')`));
        check('settings no longer mention anything the mode hides', await js(`!${hiddenWords}.test(document.querySelector('#view-settings').innerText)`), await js(`(document.querySelector('#view-settings').innerText.match(${hiddenWords}) || [''])[0]`));
        await js(`openPalette(); true`);
        check('the command palette leaves out the hidden commands', await js(`(() => { const t = [...document.querySelectorAll('#palette-list li')].map((l) => l.textContent); document.querySelector('#palette').close(); return t.length > 5 && !t.some((x) => /^Language:|Personal wording/.test(x)) && t.some((x) => /^School mode: settings$/.test(x)); })()`));
        check('the schedule editor offers no language or funny fields', await js(`!document.getElementById('sc-v-language') && !document.getElementById('sc-v-funnyEn') && !!document.querySelector('[data-only-school]')?.isConnected`));
        check('no text anywhere in the window, dialogs included, names what the mode hides', await js(`(() => { const c = document.body.cloneNode(true); c.querySelectorAll('script,style').forEach((n) => n.remove()); return !${hiddenWords}.test(c.textContent); })()`), await js(`(() => { const c = document.body.cloneNode(true); c.querySelectorAll('script,style').forEach((n) => n.remove()); const m = c.textContent.match(new RegExp('.{0,60}(' + ${hiddenWords}.source + ').{0,30}', 'i')); return m ? m[0] : ''; })()`));
        await js(`window.changelogView.open(); true`);
        await until(`document.querySelector('#cl-dlg').open && document.querySelectorAll('#cl-list .cl-entry').length > 0`, 'the changelog');
        check('the changelog leaves out changes about what the mode hides', await js(`(() => { const ok = !${hiddenWords}.test(document.querySelector('#cl-list').textContent); document.querySelector('#cl-dlg').close(); return ok; })()`));
        check('a personal wording file cannot be loaded while on', await js(`window.lockbox.vocabularyImport('{"version":1}').then((r) => r && r.ok === false && r.error.code === 'SCHOOL_MODE')`));
        // Rename: from then on only the chosen name appears.
        await js(`document.querySelector('#school-rename').click(); true`);
        await until(`document.querySelector('#school-dlg').open && !document.querySelector('#school-name-row').hidden`, 'the rename dialog');
        check('renaming while on asks for the answer', await js(`!document.querySelector('#school-current-row').hidden`));
        await fill([['#school-name', 'Class time'], ['#school-current', '2468']]);
        await until(`!document.querySelector('#school-dlg').open && document.querySelector('#school-h').textContent === 'Class time'`, 'the new name');
        check('after a rename the shipped name appears nowhere in the window', await js(`!/school mode/i.test(document.body.innerText) && !/school mode/i.test(document.querySelector('#school-tile').dataset.keywords)`));
        await js(`openPalette(); true`);
        check('the palette uses the chosen name', await js(`(() => { const t = [...document.querySelectorAll('#palette-list li')].map((l) => l.textContent); document.querySelector('#palette').close(); return t.includes('Class time: settings') && !t.some((x) => /school mode/i.test(x)); })()`));
        // A wrong answer keeps it on; the right one turns it off and brings everything back.
        await js(`document.querySelector('#school-off').click(); true`);
        await until(`document.querySelector('#school-dlg').open && !document.querySelector('#school-current-row').hidden`, 'the turn-off dialog');
        await fill([['#school-current', '1111']]);
        await until(`/not the answer/.test(document.querySelector('#school-msg').textContent)`, 'the wrong answer message');
        check('a wrong answer is refused and the mode stays on', await js(`window.lockboxSchool.on() && document.querySelector('#school-dlg').open`));
        await fill([['#school-current', '2468']]);
        await until(`!document.querySelector('#school-dlg').open && !window.lockboxSchool.on()`, 'the mode to turn off');
        check('turning off brings the controls and saved choices back', await js(`!!document.getElementById('s-language')?.isConnected && !!document.getElementById('pw-pick')?.isConnected && i18n.lang() === 'yue' && state.settings.funnyEn === 4 && !document.querySelector('[data-only-school]')?.isConnected`));
        check('the chosen name stays after turning off', await js(`document.querySelector('#school-h').textContent === 'Class time'`));
        // Another app changes the record: this window follows at once.
        const cur = JSON.parse(fs.readFileSync(rec, 'utf8'));
        fs.writeFileSync(rec, JSON.stringify({ ...cur, enabled: true, revision: cur.revision + 1, updatedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z') }));
        await until(`window.lockboxSchool.on() && i18n.lang() === 'en'`, 'a change made by another app', 10000);
        check('a change written by another app turns it on here without a restart', true);
        fs.writeFileSync(rec, 'not json at all');
        await until(`window.lockboxSchool.view().status === 'unreadable'`, 'the unreadable record', 10000);
        check('an unreadable record keeps the mode on and says so', await js(`window.lockboxSchool.on() && /cannot be read/.test(document.querySelector('#school-state').textContent) && !document.getElementById('s-language')`));
        fs.rmSync(rec);
        await until(`!window.lockboxSchool.on()`, 'the deleted record', 10000);
        check('deleting the shared record turns the mode off, as the tile says', await js(`!!document.getElementById('s-language')?.isConnected`));
      } catch (err) {
        check('school mode completed', false, err.message);
      } finally {
        try { fs.rmSync(rec, { force: true }); } catch { /* already gone */ }
        await js(`setSetting({ language: 'en', funnyEn: 5 }).then(() => true)`).catch(() => {});
      }
    }
  } catch (err) {
    check('run completed', false, err.message);
  } finally {
    await reg.close();
    await ghs.close();
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
    const failed = results.filter((r) => !r.ok).length;
    console.log(`E2E: ${results.length - failed} passed, ${failed} failed`);
    app.exit(failed ? 1 : 0);
  }
};
