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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function runE2E(win, app) {
  const results = [];
  const check = (name, ok, detail = '') => { results.push({ name, ok: Boolean(ok), detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
  const js = (code) => win.webContents.executeJavaScript(code);
  async function until(code, label, ms = 60000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await js(code)) return true; await sleep(250); }
    throw new Error(`Timed out waiting for ${label}`);
  }
  const reg = await startFakeRegistry();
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
    await until(`document.querySelector('#remove-dlg').open`, 'remove dialog');
    check('remove dialog names the package', await js(`/Beta Tool 1\\.0\\.0/.test(document.querySelector('#rm-h').textContent)`));
    await js(`document.querySelector('#rm-go').click(); true`);
    await until(`!document.querySelector('#remove-dlg').open && document.querySelectorAll('#mgr-rows tr').length === 1`, 'remove to finish');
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
  } catch (err) {
    check('run completed', false, err.message);
  } finally {
    await reg.close();
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
    const failed = results.filter((r) => !r.ok).length;
    console.log(`E2E: ${results.length - failed} passed, ${failed} failed`);
    app.exit(failed ? 1 : 0);
  }
};
