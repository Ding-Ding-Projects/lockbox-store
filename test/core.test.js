'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const { encryptBuffer, decryptBuffer, WrongPasswordError } = require('../src/core/crypto');
const { packDirectory, createExtractStream, safeTarget } = require('../src/core/tar');
const { RegistryClient, normalizeRepo, normalizeHost } = require('../src/core/registry');
const lockbox = require('../src/core/lockbox');
const { resolveCommand } = require('../src/core/runner');
const { startFakeRegistry } = require('./fake-registry');

const FAST = { kdf: { log2N: 10, r: 8, p: 1 }, chunkSize: 1024 };

async function tmp(prefix) { return fsp.mkdtemp(path.join(os.tmpdir(), prefix)); }

test('encryption round trips at, below and above chunk boundaries', async () => {
  for (const n of [0, 1, 1023, 1024, 1025, 4096, 5000]) {
    const plain = crypto.randomBytes(n);
    const enc = await encryptBuffer('pw', plain, FAST);
    assert.deepEqual(await decryptBuffer('pw', enc), plain, `size ${n}`);
  }
});

test('wrong password, tampering and truncation are refused', async () => {
  const plain = crypto.randomBytes(3000);
  const enc = await encryptBuffer('right', plain, FAST);
  await assert.rejects(decryptBuffer('wrong', enc), WrongPasswordError);
  const bad = Buffer.from(enc); bad[bad.length - 30] ^= 1;
  await assert.rejects(decryptBuffer('right', bad), WrongPasswordError);
  // Drop the final chunk: everything left authenticates, but the end marker is missing.
  const cut = enc.subarray(0, 36 + 2 * (4 + 1024 + 16));
  await assert.rejects(decryptBuffer('right', cut), /cut short/);
  await assert.rejects(decryptBuffer('right', Buffer.from('nope')), /cut short|not a Lockbox/);
});

test('tar pack and extract keeps every file, including long and non-ASCII names', async () => {
  const src = await tmp('lbx-src-');
  const dst = await tmp('lbx-dst-');
  const deep = path.join(src, 'a'.repeat(60), 'b'.repeat(60));
  await fsp.mkdir(deep, { recursive: true });
  await fsp.writeFile(path.join(deep, '設定 file.txt'), 'hello');
  await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(70000));
  await fsp.mkdir(path.join(src, 'empty'));
  const { stream } = await packDirectory(src, null, { prefix: 'files/', extra: [{ name: 'meta.json', data: '{}' }] });
  const ex = createExtractStream(dst);
  await pipeline(stream, ex);
  await ex.done;
  assert.equal(await fsp.readFile(path.join(dst, 'files', 'a'.repeat(60), 'b'.repeat(60), '設定 file.txt'), 'utf8'), 'hello');
  assert.deepEqual(await fsp.readFile(path.join(dst, 'files', 'setup.exe')), await fsp.readFile(path.join(src, 'setup.exe')));
  assert.ok(fs.existsSync(path.join(dst, 'files', 'empty')));
  assert.equal(await fsp.readFile(path.join(dst, 'meta.json'), 'utf8'), '{}');
});

test('extraction refuses paths that escape the target folder', () => {
  assert.throws(() => safeTarget('C:/x', '../evil.exe'), /Unsafe/);
  assert.throws(() => safeTarget('C:/x', 'C:/Windows/evil.exe'), /Unsafe/);
  assert.throws(() => safeTarget('C:/x', '/etc/passwd'), /Unsafe/);
  assert.ok(safeTarget(os.tmpdir(), 'files/ok.txt'));
});

test('repository and host names are normalised', () => {
  assert.equal(normalizeHost('docker.io'), 'https://registry-1.docker.io');
  assert.equal(normalizeRepo('https://registry-1.docker.io', 'nginx'), 'library/nginx');
  assert.equal(normalizeRepo('https://ghcr.io', 'Me/Catalog'), 'me/catalog');
  assert.throws(() => normalizeRepo('https://ghcr.io', 'bad name'), /not a valid/);
});

test('install commands resolve to package files, MSI and system programs', async () => {
  const dir = await tmp('lbx-cmd-');
  await fsp.writeFile(path.join(dir, 'app.msi'), 'x');
  await fsp.writeFile(path.join(dir, 'setup.exe'), 'x');
  assert.equal(resolveCommand(dir, 'app.msi', '/qn').file, 'msiexec.exe');
  assert.equal(resolveCommand(dir, 'setup.exe', '/S').file, path.join(dir, 'setup.exe'));
  assert.equal(resolveCommand(dir, 'winget', 'install x').file, 'winget');
  assert.throws(() => resolveCommand(dir, '', ''), /no install command/);
});

test('publish, list, download and install through a registry with token auth', async () => {
  const reg = await startFakeRegistry();
  try {
    const src = await tmp('lbx-app-');
    await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(200000));
    await fsp.writeFile(path.join(src, 'readme.txt'), 'demo');
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const stages = new Set();
    const { entry } = await lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'catalog pw', sourceDir: src, catalogName: 'Test',
      meta: { id: 'demo-app', name: 'Demo App', version: '1.0.0', command: 'setup.exe', args: '/S', successCodes: '0 3010' },
      onProgress: (p) => stages.add(p.stage),
    });
    for (const s of ['pack', 'encrypt', 'upload', 'catalog', 'done']) assert.ok(stages.has(s), s);
    assert.ok(reg.stats.patches >= 1, 'large layer uses a streamed PATCH upload');
    assert.match(entry.tag, /^p-[0-9a-f]{20}$/);

    // Nothing readable is stored: no blob contains the package name.
    for (const b of reg.blobs.values()) assert.ok(!b.includes(Buffer.from('Demo App')));

    const reader = new RegistryClient({ host: reg.host });
    const catalog = await lockbox.readCatalog(reader, 'alice/catalog', 'catalog pw');
    assert.equal(catalog.packages.length, 1);
    await assert.rejects(lockbox.readCatalog(reader, 'alice/catalog', 'nope'), WrongPasswordError);
    assert.equal(await lockbox.readCatalog(reader, 'alice/empty', 'x'), null);

    let ran = null;
    const result = await lockbox.installPackage({
      client: reader, repo: 'alice/catalog', password: 'catalog pw', entry: catalog.packages[0],
      runner: async (opts) => {
        ran = { ...opts, setupBytes: (await fsp.stat(path.join(opts.filesDir, 'setup.exe'))).size };
        return { ok: true, exitCode: 0 };
      },
    });
    assert.equal(result.ok, true);
    assert.equal(ran.command, 'setup.exe');
    assert.equal(ran.args, '/S');
    assert.equal(ran.setupBytes, 200000);
    assert.ok(!fs.existsSync(ran.filesDir), 'temporary files are removed after install');
    assert.ok(reg.stats.redirects >= 1, 'blob download followed a redirect without leaking auth');

    // Publishing a new version keeps history, and removal works.
    await lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'catalog pw', sourceDir: src,
      meta: { id: 'demo-app', name: 'Demo App', version: '1.1.0', command: 'setup.exe', args: '/S' },
    });
    const c2 = await lockbox.readCatalog(reader, 'alice/catalog', 'catalog pw');
    assert.equal(c2.packages[0].version, '1.1.0');
    assert.equal(c2.packages[0].history[0].version, '1.0.0');
    await assert.rejects(lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'other', sourceDir: src,
      meta: { id: 'x', name: 'X', version: '1', command: 'setup.exe' },
    }), WrongPasswordError);
    const c3 = await lockbox.removePackage({ client: writer, repo: 'alice/catalog', password: 'catalog pw', id: 'demo-app' });
    assert.equal(c3.packages.length, 0);
  } finally {
    await reg.close();
  }
});

test('publishing without write access is refused clearly', async () => {
  const reg = await startFakeRegistry();
  try {
    const src = await tmp('lbx-app-');
    await fsp.writeFile(path.join(src, 'setup.exe'), 'x');
    const anon = new RegistryClient({ host: reg.host });
    await assert.rejects(lockbox.publishPackage({
      client: anon, repo: 'alice/catalog', password: 'pw', sourceDir: src,
      meta: { id: 'x', name: 'X', version: '1', command: 'setup.exe' },
    }), /sign-in|denied|refused/i);
  } finally { await reg.close(); }
});

test('package metadata is validated', () => {
  assert.throws(() => lockbox.validateMeta({ id: 'Bad ID', name: '', version: '', command: '' }), /Package ID/);
  const ok = lockbox.validateMeta({ id: 'app', name: 'App', version: '1', command: 'setup.exe', successCodes: '0, 3010' });
  assert.deepEqual(ok.successCodes, [0, 3010]);
});

test('a real silent installer runs with its arguments and reports its exit code', { skip: process.platform !== 'win32' }, async () => {
  const { runInstaller } = require('../src/core/runner');
  const dir = await tmp('lbx-run-');
  await fsp.writeFile(path.join(dir, 'install.cmd'), '@echo off\r\necho installing %1 > marker.txt\r\necho done\r\nexit /b %2\r\n');
  const ok = await runInstaller({ filesDir: dir, command: 'install.cmd', args: 'quiet 3010', successCodes: [0, 3010] });
  assert.equal(ok.ok, true);
  assert.equal(ok.exitCode, 3010);
  assert.equal(ok.rebootRequired, true);
  assert.match(await fsp.readFile(path.join(dir, 'marker.txt'), 'utf8'), /installing quiet/);
  assert.ok(ok.outputTail.includes('done'));
  const bad = await runInstaller({ filesDir: dir, command: 'install.cmd', args: 'quiet 5', successCodes: [0] });
  assert.equal(bad.ok, false);
  assert.equal(bad.exitCode, 5);
});

test('catalog edits change the install command, rollback restores, and download-only saves files', async () => {
  const reg = await startFakeRegistry();
  try {
    const src = await tmp('lbx-app-');
    await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(5000));
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const reader = new RegistryClient({ host: reg.host });
    const repo = 'alice/catalog';
    const pw = 'catalog pw';
    for (const version of ['1.0.0', '1.1.0']) {
      await lockbox.publishPackage({ client: writer, repo, password: pw, sourceDir: src, meta: { id: 'app', name: 'App', version, command: 'setup.exe', args: '/S' } });
    }

    const edited = await lockbox.editPackage({ client: writer, repo, password: pw, id: 'app', changes: { description: 'Edited', args: '/S /norestart', requiresAdmin: true, successCodes: '0 1641' } });
    assert.equal(edited.entry.description, 'Edited');
    assert.deepEqual(edited.entry.install, { args: '/S /norestart', requiresAdmin: true, successCodes: [0, 1641] });
    assert.equal(edited.entry.args, '/S', 'the published arguments stay, so the package still verifies');
    await assert.rejects(lockbox.editPackage({ client: writer, repo, password: pw, id: 'app', changes: { command: '' } }), /command/);

    let ran = null;
    const stored = await lockbox.readCatalog(reader, repo, pw);
    const r = await lockbox.installPackage({ client: reader, repo, password: pw, entry: stored.packages[0], runner: async (o) => { ran = o; return { ok: true, exitCode: 0 }; } });
    assert.equal(r.ok, true);
    assert.equal(ran.args, '/S /norestart');
    assert.equal(ran.requiresAdmin, true);
    assert.deepEqual(ran.successCodes, [0, 1641]);

    // Editing back to the published values clears the override.
    const back = await lockbox.editPackage({ client: writer, repo, password: pw, id: 'app', changes: { args: '/S', requiresAdmin: false, successCodes: '0 3010' } });
    assert.equal(back.entry.install, undefined);

    const rolled = await lockbox.rollbackPackage({ client: writer, repo, password: pw, id: 'app', version: '1.0.0' });
    assert.equal(rolled.entry.version, '1.0.0');
    assert.equal(rolled.entry.history[0].version, '1.1.0');
    const again = await lockbox.rollbackPackage({ client: writer, repo, password: pw, id: 'app', version: '1.1.0' });
    assert.equal(again.entry.version, '1.1.0');
    await assert.rejects(lockbox.rollbackPackage({ client: writer, repo, password: pw, id: 'app', version: '9' }), /not in the history/);

    const dest = await tmp('lbx-save-');
    const saved = await lockbox.savePackage({ client: reader, repo, password: pw, entry: again.entry, destDir: dest });
    assert.equal(saved.files, 1);
    assert.deepEqual(await fsp.readFile(path.join(dest, 'setup.exe')), await fsp.readFile(path.join(src, 'setup.exe')));
    assert.deepEqual(await fsp.readdir(dest), ['setup.exe'], 'no staging folder is left behind');
    await assert.rejects(lockbox.savePackage({ client: reader, repo, password: pw, entry: again.entry, destDir: dest }), /already exist/);
  } finally { await reg.close(); }
});

test('install only closes what the installer started, and leaves it running otherwise', { skip: process.platform !== 'win32' }, async () => {
  const { runInstaller } = require('../src/core/runner');
  const dir = await tmp('lbx-nolaunch-');
  // An installer that starts a long-running program at the end, then exits.
  await fsp.writeFile(path.join(dir, 'setup.cmd'), '@echo off\r\nstart "" /b PING.EXE -n 60 127.0.0.1 >nul\r\nexit /b 0\r\n');
  const running = () => new Promise((resolve) => require('node:child_process').execFile('powershell.exe', ['-NoProfile', '-Command',
    `@(Get-CimInstance Win32_Process -Filter "Name='PING.EXE'" | Where-Object { $_.CommandLine -like '*-n 60 127.0.0.1*' }).Count`], (e, out) => resolve(Number(String(out).trim()) || 0)));
  const before = await running();
  const off = await runInstaller({ filesDir: dir, command: 'setup.cmd', args: '', successCodes: [0] });
  assert.equal(off.ok, true, JSON.stringify(off));
  assert.deepEqual(off.closedAfter, []);
  assert.ok(await running() > before, 'without the flag, the started program keeps running');
  const on = await runInstaller({ filesDir: dir, command: 'setup.cmd', args: '', successCodes: [0], noLaunch: true });
  assert.equal(on.ok, true);
  assert.ok(on.closedAfter.some((n) => /ping/i.test(n)), JSON.stringify(on.closedAfter));
  // Clean up the copy started by the first run.
  await new Promise((resolve) => require('node:child_process').execFile('powershell.exe', ['-NoProfile', '-Command',
    `Get-CimInstance Win32_Process -Filter "Name='PING.EXE'" | Where-Object { $_.CommandLine -like '*-n 60 127.0.0.1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], resolve));
});
