'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const lockbox = require('../src/core/lockbox');
const { RegistryClient } = require('../src/core/registry');
const { startFakeRegistry } = require('./fake-registry');

// A tiny real PNG header followed by a recognisable marker, so we can prove it is never stored in the clear.
function fakePng(marker) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, Buffer.from(`IHDR-${marker}-`), crypto.randomBytes(3000)]);
}

async function publishWithShots(writer, repo, password, shots) {
  const src = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-shot-'));
  await fsp.writeFile(path.join(src, 'setup.exe'), crypto.randomBytes(50000));
  return lockbox.publishPackage({ client: writer, repo, password, sourceDir: src, catalogName: 'Shots', meta: { id: 'demo', name: 'Demo', version: '1.0.0', command: 'setup.exe', args: '/S' }, screenshots: shots });
}

test('screenshots are encrypted, padded, listed in the catalog and read back intact', async () => {
  const reg = await startFakeRegistry();
  try {
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const a = fakePng('SECRET-SHOT-A');
    const b = fakePng('SECRET-SHOT-B');
    const { entry } = await publishWithShots(writer, 'alice/shots', 'pw for shots', [
      { bytes: a, caption: 'Main window', width: 1280, height: 800 },
      { bytes: b, caption: '', width: 640, height: 400 },
    ]);
    assert.equal(entry.screenshots.length, 2);
    assert.equal(entry.screenshots[0].caption, 'Main window');
    assert.equal(entry.screenshots[0].mime, 'image/png');
    for (const s of entry.screenshots) assert.match(s.tag, /^p-[0-9a-f]{20}$/);
    const back = await lockbox.readScreenshot({ client: writer, repo: 'alice/shots', password: 'pw for shots', shot: entry.screenshots[0] });
    assert.ok(back.equals(a), 'bytes round-trip');
    for (const blob of reg.blobs.values()) {
      assert.ok(!blob.includes(Buffer.from('SECRET-SHOT')), 'no screenshot bytes in the clear');
      assert.ok(!blob.includes(Buffer.from('Main window')), 'no caption in the clear');
    }
    for (const t of await writer.listTags('alice/shots')) {
      const { manifest } = await writer.getManifest('alice/shots', t);
      assert.equal(manifest.layers[0].size, lockbox.sizeBucket(manifest.layers[0].size));
    }
    await assert.rejects(lockbox.readScreenshot({ client: writer, repo: 'alice/shots', password: 'wrong', shot: entry.screenshots[0] }));
  } finally { await reg.close(); }
});

test('only images are accepted, and at most eight', async () => {
  const reg = await startFakeRegistry();
  try {
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    await assert.rejects(publishWithShots(writer, 'alice/bad', 'pw', [{ bytes: Buffer.from('not an image at all'), caption: '' }]), /PNG, JPEG or WebP/);
    const nine = Array.from({ length: 9 }, (_, i) => ({ bytes: fakePng(`n${i}`), caption: '' }));
    await assert.rejects(publishWithShots(writer, 'alice/many', 'pw', nine), /8/);
    assert.equal(lockbox.sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), 'jpeg');
    assert.equal(lockbox.sniffImage(Buffer.from('RIFF0000WEBPVP8 ')), 'webp');
  } finally { await reg.close(); }
});

test('screenshots can be kept, re-captioned, reordered and added after publishing', async () => {
  const reg = await startFakeRegistry();
  try {
    const writer = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    const { entry } = await publishWithShots(writer, 'alice/edit', 'pw edit', [{ bytes: fakePng('one'), caption: 'One' }, { bytes: fakePng('two'), caption: 'Two' }]);
    const [one, two] = entry.screenshots;
    const out = await lockbox.setScreenshots({
      client: writer, repo: 'alice/edit', password: 'pw edit', id: 'demo',
      keep: [{ tag: two.tag, caption: 'Second, renamed' }],
      add: [{ bytes: fakePng('three'), caption: 'Three' }],
      order: ['a:0', `k:${two.tag}`],
    });
    assert.deepEqual(out.entry.screenshots.map((s) => s.caption), ['Three', 'Second, renamed']);
    assert.ok(!out.entry.screenshots.some((s) => s.tag === one.tag), 'removed shot is gone from the list');
    const stored = await lockbox.readCatalog(writer, 'alice/edit', 'pw edit');
    assert.deepEqual(stored.packages[0].screenshots.map((s) => s.caption), ['Three', 'Second, renamed']);
  } finally { await reg.close(); }
});
