'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const lockbox = require('../src/core/lockbox');
const webstore = require('../src/core/webstore');
const { RegistryClient } = require('../src/core/registry');
const { startFakeRegistry } = require('./fake-registry');

const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(2000)]);

test('site designs are validated and templates are complete', () => {
  for (const name of Object.keys(webstore.TEMPLATES)) {
    const site = webstore.validateSite(webstore.templateSite(name, 'My store'));
    assert.equal(site.site.title, 'My store');
    assert.ok(site.pages.some((p) => p.slug === 'home'));
    for (const p of site.pages) for (const b of p.blocks) assert.ok(webstore.BLOCK_TYPES.includes(b.type));
  }
  const bad = webstore.validateSite({ site: { title: 'x', accent: 'red', logo: 'javascript:alert(1)' }, pages: [{ slug: 'home', title: 'Home', blocks: [{ type: 'hero', props: { image: 'http://evil/x.png', heading: 'Hi' } }, { type: 'script', props: {} }] }] });
  assert.equal(bad.site.accent, '#2f5fb3');
  assert.equal(bad.site.logo, '');
  assert.equal(bad.pages[0].blocks.length, 1, 'unknown block types are dropped');
  assert.equal(bad.pages[0].blocks[0].props.image, '', 'only embedded images are kept');
  assert.throws(() => webstore.validateSite({ site: {}, pages: [{ slug: 'Bad Slug', title: 'x', blocks: [] }] }), /address/);
  assert.throws(() => webstore.validateSite({ site: {}, pages: [{ slug: 'a', blocks: [] }, { slug: 'a', blocks: [] }] }), /same address/);
});

test('the generated web store signs in, lists apps, serves screenshots and verified files', async () => {
  const reg = await startFakeRegistry();
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-web-'));
  let child;
  try {
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const src = path.join(work, 'pkg');
    await fsp.mkdir(src);
    await fsp.writeFile(path.join(src, 'setup.exe'), Buffer.from('MZ installer bytes for the web store test'));
    await lockbox.publishPackage({ client: writer, repo: 'alice/web', password: 'web password', sourceDir: src, catalogName: 'Web', meta: { id: 'tool', name: 'Web Tool', version: '2.0.0', command: 'setup.exe', args: '/S', description: 'A tool for the web.' }, screenshots: [{ bytes: png(), caption: 'Main', width: 10, height: 10 }] });

    const out = path.join(work, 'site');
    const port = 20000 + crypto.randomInt(20000);
    const gen = await webstore.generateWebStore({
      outDir: out, siteDef: webstore.templateSite('showcase', 'Team Apps'), options: { port, allowDownloads: true },
      secrets: { registry: reg.host, repository: 'alice/web', pullUser: reg.user, pullToken: reg.token, catalogPassword: 'web password', passcode: 'open-sesame-123' },
    });
    for (const f of ['server.js', 'site.json', 'config.json', 'Dockerfile', 'compose.yaml', '.env', 'public/site-render.js', 'public/store.js', 'core/lockbox.js']) assert.ok(gen.files.includes(f), f);
    assert.match(await fsp.readFile(path.join(out, 'compose.yaml'), 'utf8'), new RegExp(`"${port}:8080"`));
    await assert.rejects(webstore.generateWebStore({ outDir: src, siteDef: webstore.templateSite() }), /not empty/);

    child = spawn(process.execPath, ['server.js'], { cwd: out, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`server did not start: ${log}`)), 15000);
      const on = (d) => { log += d; if (log.includes('LOCKBOX-WEBSTORE-READY')) { clearTimeout(t); resolve(); } };
      child.stdout.on('data', on); child.stderr.on('data', on);
      child.on('exit', (c) => reject(new Error(`server exited ${c}: ${log}`)));
    });
    const base = `http://127.0.0.1:${port}`;
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);
    assert.match(health.headers.get('content-security-policy'), /default-src 'self'/);
    const anon = await fetch(`${base}/api/catalog`);
    assert.equal(anon.status, 401, 'catalog needs sign-in');
    const home = await fetch(`${base}/`, { redirect: 'manual' });
    assert.equal(home.status, 303);
    const wrong = await fetch(`${base}/login`, { method: 'POST', body: 'passcode=nope', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, redirect: 'manual' });
    assert.match(wrong.headers.get('location'), /wrong=1/);
    const ok = await fetch(`${base}/login`, { method: 'POST', body: 'passcode=open-sesame-123', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, redirect: 'manual' });
    const cookie = ok.headers.get('set-cookie').split(';')[0];
    assert.match(cookie, /^lbx=/);
    const H = { headers: { cookie } };
    const listing = await (await fetch(`${base}/api/catalog`, H)).json();
    assert.equal(listing.packages[0].name, 'Web Tool');
    assert.equal(listing.packages[0].shots.length, 1);
    assert.equal(listing.packages[0].tag, undefined, 'internal tags are not exposed');
    const site = await (await fetch(`${base}/api/site`, H)).json();
    assert.equal(site.site.title, 'Team Apps');
    const shot = await fetch(`${base}/api/shot/tool/0`, H);
    assert.equal(shot.headers.get('content-type'), 'image/png');
    assert.equal((await shot.arrayBuffer()).byteLength, 2008);
    const files = await (await fetch(`${base}/api/files/tool`, H)).json();
    assert.deepEqual(files.files.map((f) => f.path), ['setup.exe']);
    const dl = await fetch(`${base}/api/download/tool/setup.exe`, H);
    assert.equal(Buffer.from(await dl.arrayBuffer()).toString(), 'MZ installer bytes for the web store test');
    assert.match(dl.headers.get('content-disposition'), /attachment/);
    const escape = await fetch(`${base}/api/download/tool/..%2F..%2Fserver.js`, H);
    assert.equal(escape.status, 404, 'no path escape');
    const page = await (await fetch(`${base}/`, H)).text();
    assert.match(page, /site-render\.js/);
  } finally {
    if (child) child.kill();
    await reg.close();
    await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
  }
});
