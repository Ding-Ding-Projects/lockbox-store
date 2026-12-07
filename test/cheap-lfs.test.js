'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const cheapLfs = require('../src/core/cheap-lfs');
const lockbox = require('../src/core/lockbox');
const { RegistryClient } = require('../src/core/registry');
const { startFakeRegistry } = require('./fake-registry');
const { fakeGitHub } = require('./fake-github');

function client(gh, extra = {}) {
  return cheapLfs.createClient({ repository: 'alice/vault', prefix: 'lbx-test', token: gh.token, fetchImpl: gh.fetchImpl, ...extra });
}

test('uploads verify, spill into numbered releases and never mark a release latest', async () => {
  const gh = fakeGitHub();
  gh.addRepo('alice/vault');
  const lfs = client(gh, { assetsPerRelease: 2 });
  for (const n of [1, 2, 3]) {
    const up = await lfs.upload(`p.${n}.lbx`, crypto.randomBytes(100 + n));
    assert.equal(up.verified, true);
  }
  const rels = gh.state.repos.get('alice/vault').releases;
  assert.deepEqual(rels.map((r) => r.tag_name), ['lbx-test-v1', 'lbx-test-v2']);
  for (const r of rels) { assert.equal(r.draft, false); assert.equal(r.prerelease, false); assert.equal(r.make_latest, 'false'); }
  assert.equal((await lfs.names()).length, 3);
  // The same bytes again count as already uploaded.
  const before = gh.assets().length;
  const again = await lfs.upload('p.1.lbx', (await lfs.download((await lfs.find('p.1.lbx')).asset)));
  assert.equal(again.verified, true);
  assert.equal(gh.assets().length, before);
});

test('an upload that does not verify is removed and refused, with or without a reported digest', async () => {
  for (const reportDigest of [true, false]) {
    const gh = fakeGitHub({ reportDigest });
    gh.addRepo('alice/vault');
    const lfs = client(gh);
    gh.state.corruptNextUpload = true;
    await assert.rejects(lfs.upload('x.lbx', crypto.randomBytes(500)), (e) => e.code === 'LFS_VERIFY');
    assert.equal(gh.assets().length, 0, 'the bad asset is removed');
  }
});

test('sign-in, names and repository errors are clear', async () => {
  const gh = fakeGitHub();
  gh.addRepo('alice/vault');
  assert.throws(() => cheapLfs.createClient({ repository: 'not a repo', prefix: 'lbx-a', token: gh.token, fetchImpl: gh.fetchImpl }), /owner\/name/);
  const nobody = cheapLfs.createClient({ repository: 'alice/vault', prefix: 'lbx-a', token: async () => '', fetchImpl: gh.fetchImpl });
  await assert.rejects(nobody.names(), (e) => e.code === 'LFS_SIGNIN');
  const wrong = cheapLfs.createClient({ repository: 'alice/vault', prefix: 'lbx-a', token: async () => 'nope', fetchImpl: gh.fetchImpl });
  await assert.rejects(wrong.names(), /refused the sign-in/);
  const missing = cheapLfs.createClient({ repository: 'alice/none', prefix: 'lbx-a', token: gh.token, fetchImpl: gh.fetchImpl });
  await assert.rejects(missing.names(), /could not find alice\/none/);
});

test('a private destination repository is created and verified; a public one is refused', async () => {
  const gh = fakeGitHub();
  const made = await cheapLfs.createPrivateRepository({ repository: 'alice/new-vault', token: gh.token, fetchImpl: gh.fetchImpl });
  assert.deepEqual(made, { repository: 'alice/new-vault', isPrivate: true, created: true });
  const again = await cheapLfs.createPrivateRepository({ repository: 'alice/new-vault', token: gh.token, fetchImpl: gh.fetchImpl });
  assert.equal(again.created, false, 'an existing private repository is accepted after readback');
  gh.addRepo('alice/open', { isPrivate: false });
  await assert.rejects(cheapLfs.createPrivateRepository({ repository: 'alice/open', token: gh.token, fetchImpl: gh.fetchImpl }), (e) => e.code === 'LFS_UNVERIFIED');
  const facts = await client(gh, { repository: 'alice/new-vault' }).inspect();
  assert.equal(facts.isPrivate, true);
  assert.equal(facts.writable, true);
});

test('publish copies the encrypted layer in parts; installs fall back to it, verify it and catch tampering', async () => {
  const reg = await startFakeRegistry();
  const gh = fakeGitHub();
  gh.addRepo('alice/vault');
  const lfs = client(gh);
  try {
    const src = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-lfs-'));
    await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(50000));
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const stages = new Set();
    const { entry, mirrorError } = await lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'catalog pw', sourceDir: src, catalogName: 'T',
      meta: { id: 'demo', name: 'Demo Secret Name', version: '1.0.0', command: 'setup.exe', args: '/S' },
      mirror: { lfs, partBytes: 16384 }, onProgress: (p) => stages.add(p.stage),
    });
    assert.equal(mirrorError, null);
    assert.ok(stages.has('mirror'));
    assert.ok(entry.mirror.parts.length >= 3, 'the layer is split into parts');
    assert.equal(entry.mirror.parts.reduce((n, p) => n + p.size, 0), entry.size);
    for (const a of gh.assets()) {
      assert.ok(!a.bytes.includes(Buffer.from('Demo Secret Name')), 'only ciphertext is uploaded');
      assert.match(a.name, /^p-[0-9a-f]{20}\.\d{3}\.lbx$/);
    }

    // The catalog copy round trips, is encrypted, padded, and named like a package part.
    const catalog = await lockbox.readCatalog(writer, 'alice/catalog', 'catalog pw');
    const copyName = `${await lockbox.catalogTag('alice/catalog', 'catalog pw')}.001.lbx`;
    await lockbox.syncCatalogMirror({ lfs, password: 'catalog pw', catalog, repo: 'alice/catalog' });
    const copy = await lfs.download((await lfs.find(copyName)).asset);
    assert.ok(!copy.includes(Buffer.from('Demo Secret Name')));
    assert.equal(copy.length, lockbox.sizeBucket(copy.length), 'the catalog copy is padded to a size bucket');
    const fromMirror = await lockbox.readCatalogMirror({ lfs, password: 'catalog pw', repo: 'alice/catalog' });
    assert.equal(fromMirror.packages[0].tag, entry.tag);
    assert.equal((await lockbox.syncCatalogMirror({ lfs, password: 'catalog pw', catalog, repo: 'alice/catalog' })).unchanged, false);
    assert.ok((await lfs.names()).every((n) => /^p-[0-9a-f]{20}\.\d{3}\.lbx$/.test(n)), 'every stored name looks like a package part');
    assert.equal((await lfs.names()).filter((n) => n === copyName).length, 1, 'the staged copy was swapped in');

    // Registry copy gone: the install comes from the second destination.
    assert.ok(reg.manifests.delete(`alice/catalog@${entry.tag}`));
    const runner = async () => ({ ok: true, exitCode: 0 });
    await assert.rejects(lockbox.installPackage({ client: writer, repo: 'alice/catalog', password: 'catalog pw', entry, runner }), /missing from the registry/);
    const res = await lockbox.installPackage({ client: writer, repo: 'alice/catalog', password: 'catalog pw', entry, runner, mirror: { lfs } });
    assert.equal(res.ok, true);
    assert.equal(res.source, 'cheaplfs');

    // A changed part is caught.
    const victim = gh.assets().find((a) => a.name === entry.mirror.parts[1].name);
    victim.bytes[10] ^= 1;
    await assert.rejects(lockbox.installPackage({ client: writer, repo: 'alice/catalog', password: 'catalog pw', entry, runner, mirror: { lfs } }), /does not match/);
  } finally {
    await reg.close();
  }
});

test('a failed copy to the second destination does not lose the publish', async () => {
  const reg = await startFakeRegistry();
  const gh = fakeGitHub();
  try {
    const src = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-lfs-'));
    await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(1000));
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const out = await lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'catalog pw', sourceDir: src,
      meta: { id: 'demo', name: 'Demo', version: '1.0.0', command: 'setup.exe' },
      mirror: { lfs: client(gh) },
    });
    assert.match(out.mirrorError, /could not find alice\/vault/);
    assert.equal(out.entry.mirror, undefined);
    assert.equal(out.catalog.packages.length, 1);
  } finally {
    await reg.close();
  }
});

test('copy everything now brings packages published earlier into the second destination', async () => {
  const reg = await startFakeRegistry();
  const gh = fakeGitHub();
  gh.addRepo('alice/vault');
  const lfs = client(gh);
  try {
    const src = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-lfs-'));
    await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(30000));
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const { entry } = await lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'catalog pw', sourceDir: src,
      meta: { id: 'old', name: 'Old', version: '1', command: 'setup.exe' },
    });
    assert.equal(entry.mirror, undefined);
    const first = await lockbox.mirrorExisting({ client: writer, repo: 'alice/catalog', password: 'catalog pw', lfs, partBytes: 8192 });
    assert.deepEqual(first.results.map((r) => r.state), ['copied']);
    const second = await lockbox.mirrorExisting({ client: writer, repo: 'alice/catalog', password: 'catalog pw', lfs });
    assert.deepEqual(second.results.map((r) => r.state), ['already']);
    const copied = first.catalog.packages[0];
    assert.ok(reg.manifests.delete(`alice/catalog@${copied.tag}`));
    const res = await lockbox.installPackage({ client: writer, repo: 'alice/catalog', password: 'catalog pw', entry: copied, mirror: { lfs }, runner: async () => ({ ok: true, exitCode: 0 }) });
    assert.equal(res.source, 'cheaplfs');
  } finally {
    await reg.close();
  }
});

const png = (marker) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`IHDR-${marker}-`), crypto.randomBytes(2000)]);

test('screenshots go to the second destination and are read from it when the registry copy is gone', async () => {
  const reg = await startFakeRegistry();
  const gh = fakeGitHub();
  gh.addRepo('alice/vault');
  const lfs = client(gh);
  try {
    const src = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-lfs-'));
    await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(20000));
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const shotBytes = png('mirrored-shot');
    const { entry } = await lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'catalog pw', sourceDir: src, mirror: { lfs },
      meta: { id: 'shots', name: 'Shots', version: '1', command: 'setup.exe' }, screenshots: [{ bytes: shotBytes, caption: 'Main window' }],
    });
    const shot = entry.screenshots[0];
    assert.equal(shot.mirror.name, `${shot.tag}.001.lbx`);
    assert.equal(`sha256:${shot.mirror.sha256}`, shot.digest);
    // Only ciphertext reached GitHub.
    const stored = await lfs.download((await lfs.find(shot.mirror.name)).asset);
    assert.equal(stored.includes(Buffer.from('mirrored-shot')), false);
    // Registry copy gone: the screenshot still opens, from the second destination.
    assert.ok(reg.manifests.delete(`alice/catalog@${shot.tag}`));
    await assert.rejects(lockbox.readScreenshot({ client: writer, repo: 'alice/catalog', password: 'catalog pw', shot }), /missing from the registry/);
    const back = await lockbox.readScreenshot({ client: writer, repo: 'alice/catalog', password: 'catalog pw', shot, mirror: { lfs } });
    assert.ok(back.equals(shotBytes));
    // A changed copy is refused.
    await assert.rejects(lockbox.readScreenshot({ client: writer, repo: 'alice/catalog', password: 'catalog pw', shot: { ...shot, digest: `sha256:${'0'.repeat(64)}`, mirror: { ...shot.mirror, sha256: '0'.repeat(64) } }, mirror: { lfs } }), /does not match/);
  } finally {
    await reg.close();
  }
});

test('copy everything now also copies screenshots published before the second destination was on', async () => {
  const reg = await startFakeRegistry();
  const gh = fakeGitHub();
  gh.addRepo('alice/vault');
  const lfs = client(gh);
  try {
    const src = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-lfs-'));
    await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(20000));
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    await lockbox.publishPackage({
      client: writer, repo: 'alice/catalog', password: 'catalog pw', sourceDir: src, mirror: { lfs },
      meta: { id: 'later', name: 'Later', version: '1', command: 'setup.exe' },
    });
    // Screenshot added afterwards without the second destination, so it has no copy yet.
    await lockbox.setScreenshots({ client: writer, repo: 'alice/catalog', password: 'catalog pw', id: 'later', add: [{ bytes: png('late-shot'), caption: '' }] });
    const out = await lockbox.mirrorExisting({ client: writer, repo: 'alice/catalog', password: 'catalog pw', lfs });
    assert.deepEqual(out.results.map((r) => [r.state, r.shots]), [['copied', 1]]);
    const shot = out.catalog.packages[0].screenshots[0];
    assert.equal(`sha256:${shot.mirror.sha256}`, shot.digest);
    const again = await lockbox.mirrorExisting({ client: writer, repo: 'alice/catalog', password: 'catalog pw', lfs });
    assert.deepEqual(again.results.map((r) => r.state), ['already']);
  } finally {
    await reg.close();
  }
});
