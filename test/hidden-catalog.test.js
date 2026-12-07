'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const lockbox = require('../src/core/lockbox');
const { encryptBuffer, WrongPasswordError } = require('../src/core/crypto');
const { entryHeaders, padding, BLOCK } = require('../src/core/tar');
const { RegistryClient, MT } = require('../src/core/registry');
const { checkAccess } = require('../src/core/docker-auth');
const { startFakeRegistry } = require('./fake-registry');

const sha = (b) => `sha256:${crypto.createHash('sha256').update(b).digest('hex')}`;

async function publishOne(writer, repo, password, id = 'demo', name = 'Visible Name') {
  const src = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-hide-'));
  await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(70000));
  return lockbox.publishPackage({ client: writer, repo, password, sourceDir: src, catalogName: 'Hidden', meta: { id, name, version: '1.0.0', command: 'setup.exe', args: '/S' } });
}

// Writes a catalog the way releases before 0.2 did: fixed tag, labels, unpadded.
async function writeLegacyCatalog(writer, repo, password, catalog) {
  const enc = await encryptBuffer(password, Buffer.from(JSON.stringify(catalog)));
  const layer = Buffer.concat([entryHeaders('lockbox.bin', enc.length, '0', 0), enc, padding(enc.length), Buffer.alloc(BLOCK * 2, 0)]);
  const config = Buffer.from(JSON.stringify({ architecture: 'amd64', os: 'linux', config: { Labels: { 'dev.lockbox.kind': 'catalog' } }, rootfs: { type: 'layers', diff_ids: [sha(layer)] } }));
  await writer.uploadBlob(repo, { digest: sha(config), size: config.length, buffer: config });
  await writer.uploadBlob(repo, { digest: sha(layer), size: layer.length, buffer: layer });
  await writer.putManifest(repo, 'catalog', { schemaVersion: 2, mediaType: MT.ociManifest, config: { mediaType: MT.ociConfig, digest: sha(config), size: config.length }, layers: [{ mediaType: MT.ociLayerTar, digest: sha(layer), size: layer.length }], annotations: { 'dev.lockbox.kind': 'catalog' } });
}

test('size buckets round up, with at most 12.5% extra above 1 MiB', () => {
  assert.equal(lockbox.sizeBucket(1), 64 * 1024);
  assert.equal(lockbox.sizeBucket(64 * 1024 + 1), 128 * 1024);
  assert.equal(lockbox.sizeBucket(1024 * 1024), 1024 * 1024);
  for (const n of [1024 * 1024 + 1, 3_000_000, 123_456_789, 2_000_000_000]) {
    const b = lockbox.sizeBucket(n);
    assert.ok(b >= n && b <= n * 1.25 && b % BLOCK === 0, `${n} -> ${b}`);
  }
});

test('the registry cannot tell the catalog from a package, and sees no names, labels or exact sizes', async () => {
  const reg = await startFakeRegistry();
  try {
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const { entry } = await publishOne(writer, 'alice/hidden', 'right password');
    const tags = await writer.listTags('alice/hidden');
    assert.equal(tags.length, 2, 'one package and one catalog');
    assert.ok(tags.every((t) => /^p-[0-9a-f]{20}$/.test(t)), tags.join(', '));
    assert.ok(!tags.includes('catalog'));
    assert.ok(tags.includes(await lockbox.catalogTag('alice/hidden', 'right password')));
    for (const t of tags) {
      const { manifest } = await writer.getManifest('alice/hidden', t);
      assert.equal(manifest.annotations, undefined);
      assert.equal(manifest.layers[0].size, lockbox.sizeBucket(manifest.layers[0].size), 'layer size is a bucket');
    }
    for (const b of reg.blobs.values()) {
      assert.ok(!b.includes(Buffer.from('Visible Name')));
      assert.ok(!b.includes(Buffer.from('lockbox')), 'no Lockbox labels or history in configs');
    }
    assert.equal(entry.size, lockbox.sizeBucket(entry.size));
    // The padded layer still installs.
    const res = await lockbox.installPackage({ client: writer, repo: 'alice/hidden', password: 'right password', entry, runner: async () => ({ ok: true, exitCode: 0 }) });
    assert.equal(res.ok, true);
    // Without the password, the access check still sees that Lockbox data is there.
    const access = await checkAccess(writer, 'alice/hidden');
    assert.equal(access.catalogExists, true);
  } finally { await reg.close(); }
});

test('a wrong password is reported, not mistaken for an empty repository', async () => {
  const reg = await startFakeRegistry();
  try {
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    assert.equal(await lockbox.readCatalog(writer, 'alice/fresh', 'anything'), null, 'an empty repository has no catalog');
    await publishOne(writer, 'alice/fresh', 'right password');
    await assert.rejects(lockbox.readCatalog(writer, 'alice/fresh', 'wrong password'), WrongPasswordError);
    await assert.rejects(publishOne(writer, 'alice/fresh', 'wrong password', 'other'), WrongPasswordError, 'publishing with another password does not start a second catalog');
    await assert.rejects(lockbox.createCatalog({ client: writer, repo: 'alice/fresh', password: 'a long enough password' }), (e) => e.code === 'LBX_EXISTS');
  } finally { await reg.close(); }
});

test('a catalog under the older fixed tag is read, then moved to the hidden tag and retired', async () => {
  const reg = await startFakeRegistry();
  try {
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    await writeLegacyCatalog(writer, 'alice/old', 'old password', { format: 1, name: 'Old', updatedAt: '2026-01-01T00:00:00Z', packages: [] });
    const before = await lockbox.readCatalog(writer, 'alice/old', 'old password');
    assert.equal(before.name, 'Old');
    await assert.rejects(lockbox.readCatalog(writer, 'alice/old', 'nope'), WrongPasswordError);
    await publishOne(writer, 'alice/old', 'old password');
    const after = await lockbox.readCatalog(writer, 'alice/old', 'old password');
    assert.equal(after.name, 'Hidden');
    assert.equal(after.packages.length, 1);
    assert.equal(after.moved, undefined);
    // The fixed tag now holds only an encrypted "moved" marker of bucket size.
    const { manifest } = await writer.getManifest('alice/old', 'catalog');
    assert.equal(manifest.annotations, undefined);
    assert.equal(manifest.layers[0].size, lockbox.sizeBucket(manifest.layers[0].size));
    await assert.rejects(lockbox.readCatalog(writer, 'alice/old', 'nope'), WrongPasswordError);
  } finally { await reg.close(); }
});
