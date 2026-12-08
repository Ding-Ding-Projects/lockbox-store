'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const code = require('../src/core/codename');
const { choose } = require('../scripts/release-code-name');

const PHOTO = (f) => `https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1/${f}`;
const dishes = [
  { id: 'hk-dish-0001', en: 'Classic Har Gow', zh: '蝦餃', url: PHOTO('hk-dish-0001-classic-har-gow.png'), altEn: 'Photo of Classic Har Gow' },
  { id: 'hk-dish-0002', en: 'Pork Siu Mai', zh: '豬肉燒賣', url: PHOTO('hk-dish-0002-pork-siu-mai.png'), altEn: 'Photo of Pork Siu Mai' },
];

test('each release takes the next unused dish in catalog order, never one used before', () => {
  assert.strictEqual(code.next(dishes, new Set()).id, 'hk-dish-0001');
  const used = code.usedIds([{ body: code.notes(dishes[0]) }, { body: 'old release without a code name' }]);
  assert.deepStrictEqual([...used], ['hk-dish-0001']);
  assert.strictEqual(code.next(dishes, used).id, 'hk-dish-0002');
  assert.strictEqual(code.next(dishes, new Set(['hk-dish-0001', 'hk-dish-0002'])), null);
});

test('the notes carry the exact names, the public photo link with alt text, and read back the same', () => {
  const n = code.notes(dishes[1]);
  assert.match(n, /Code name: \*\*Pork Siu Mai · 豬肉燒賣\*\*/);
  assert.match(n, /\[!\[Photo of Pork Siu Mai\]\(https:\/\/github\.com\/Ding-Ding-Projects\/dim-sum-photos\/releases\/download\/catalog-v1\//);
  assert.match(n, /<!-- dim-sum-code-name: hk-dish-0002 -->/);
  assert.deepStrictEqual(code.fromNotes(`Windows installer built from abc.\n\n${n}`), { id: 'hk-dish-0002', en: 'Pork Siu Mai', zh: '豬肉燒賣', url: dishes[1].url, altEn: 'Photo of Pork Siu Mai' });
  assert.strictEqual(code.fromNotes('no marker here'), null);
});

test('without a dish the release says it has its version alone', () => {
  assert.match(code.notes(null, 'the public dim sum catalog could not be read'), /none for this release \(the public dim sum catalog could not be read\).*version alone/);
  assert.strictEqual(code.usedIds([{ body: code.notes(null) }]).size, 0);
});

test('a baked-in code name is used only when it points at the public catalog', () => {
  assert.ok(code.valid({ ...dishes[0] }));
  assert.ok(!code.valid({ ...dishes[0], url: 'https://example.com/hk-dish-0001.png' }));
  assert.ok(!code.valid({ ...dishes[0], id: '../x' }));
  assert.ok(!code.valid(null));
});

test('an unreachable catalog never blocks a release: no code name, and the reason is given', async () => {
  const r = await choose({ repo: 'x/y', fetchImpl: () => Promise.reject(new Error('offline')), releases: [] });
  assert.strictEqual(r.dish, null);
  assert.match(r.reason, /could not be read: offline/);
});

test('the picker skips dishes earlier releases took, using the published catalog', async () => {
  const sha = 'b'.repeat(40);
  const index = { dishes: [
    { id: 'hk-dish-0001', name: { en: 'Classic Har Gow', zhHant: '蝦餃' }, image: { path: 'images/hk-dish-0001-classic-har-gow.png', alt: { en: 'Photo of Classic Har Gow' } } },
    { id: 'hk-dish-0002', name: { en: 'Pork Siu Mai', zhHant: '豬肉燒賣' }, image: { path: 'images/hk-dish-0002-pork-siu-mai.png', alt: { en: 'Photo of Pork Siu Mai' } } },
    { id: 'hk-dish-0003', name: { en: 'Unpublished Bun', zhHant: '未出包' }, image: { path: 'images/hk-dish-0003-unpublished-bun.png' } },
  ] };
  const releases = [{ tag_name: 'catalog-v1', assets: ['hk-dish-0001-classic-har-gow.png', 'hk-dish-0002-pork-siu-mai.png'].map((n) => ({ name: n, browser_download_url: PHOTO(n) })) }];
  const reply = (body) => ({ ok: true, headers: { get: () => null }, text: async () => JSON.stringify(body) });
  const fetchImpl = async (url) => {
    if (url.includes('/commits?')) return reply([{ sha }]);
    if (url.includes('raw.githubusercontent.com')) return reply(index);
    if (url.includes('/releases?') && url.includes('page=1')) return reply(releases);
    return reply([]);
  };
  const r = await choose({ repo: 'x/y', fetchImpl, releases: [{ body: code.notes(dishes[0]) }] });
  assert.strictEqual(r.dish.id, 'hk-dish-0002');
  assert.strictEqual(r.dish.revision, sha);
  const all = await choose({ repo: 'x/y', fetchImpl, releases: [{ body: code.notes(dishes[0]) }, { body: code.notes(dishes[1]) }] });
  assert.strictEqual(all.dish, null, 'the unpublished dish is never chosen');
  assert.match(all.reason, /already been used/);
});

test('the website shows the latest release code name with the public photo and alt text', () => {
  const root = path.join(__dirname, '..');
  const file = path.join(root, 'latest-release.json');
  const had = fs.existsSync(file);
  if (had) return; // never overwrite a real file someone left there
  try {
    fs.writeFileSync(file, JSON.stringify({ tag_name: 'v0.2.99', body: `Windows installer.\n\n${code.notes(dishes[1])}` }));
    execFileSync(process.execPath, [path.join(root, 'scripts', 'build-site.js')], { cwd: root });
    const html = fs.readFileSync(path.join(root, 'site', 'index.html'), 'utf8');
    assert.match(html, /code name <strong lang="en">Pork Siu Mai<\/strong> · <strong lang="zh-Hant-HK">豬肉燒賣<\/strong>/);
    assert.match(html, /<img src="https:\/\/github\.com\/Ding-Ding-Projects\/dim-sum-photos\/releases\/download\/catalog-v1\/hk-dish-0002-pork-siu-mai\.png" alt="Photo of Pork Siu Mai"/);
  } finally {
    fs.rmSync(file, { force: true });
  }
});
