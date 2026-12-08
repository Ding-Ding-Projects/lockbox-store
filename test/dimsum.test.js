'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const core = require('../src/core/dimsum');
const { createDimSum } = require('../src/dimsum');

const URL0 = 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1/';
const index = { dishes: [
  { id: 'hk-dish-0001', name: { en: 'Classic Har Gow', zhHant: '蝦餃' }, image: { path: 'images/hk-dish-0001-classic-har-gow.png', alt: { en: 'Har gow in a steamer', yue: '蒸籠入面嘅蝦餃' } } },
  { id: 'hk-dish-0002', name: { en: 'Siu Mai', zhHant: '燒賣' }, image: { path: 'images/hk-dish-0002-siu-mai.png', alt: {} } },
  { id: 'hk-dish-0003', name: { en: 'No Photo Yet', zhHant: '未有相' }, image: { path: 'images/hk-dish-0003-no-photo.png' } },
] };
const assets = new Map([['hk-dish-0001-classic-har-gow.png', URL0 + 'hk-dish-0001-classic-har-gow.png'], ['hk-dish-0002-siu-mai.png', URL0 + 'hk-dish-0002-siu-mai.png']]);

test('the draw is a fresh one-in-ten chance', () => {
  assert.strictEqual(core.draws(() => 0.05), true);
  assert.strictEqual(core.draws(() => 0.1), false);
  assert.strictEqual(core.draws(() => 0.99), false);
  let hits = 0; let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 20000; i++) if (core.draws(rnd)) hits++;
  assert.ok(hits > 1800 && hits < 2200, `about 10% (${hits / 200}%)`);
});

test('only dishes whose photo is a published catalog asset can be picked', () => {
  const d = core.slim(index, assets);
  assert.deepStrictEqual(d.map((x) => x.en), ['Classic Har Gow', 'Siu Mai']);
  assert.strictEqual(d[1].altEn, 'Photo of Siu Mai');
  assert.deepStrictEqual(core.slim(index, new Map([['hk-dish-0001-classic-har-gow.png', 'https://example.com/x.png']])), [], 'a photo from anywhere else is refused');
});

test('it never shows on the first run, during an update, with a dialog open or in School mode', () => {
  assert.strictEqual(core.allowed({ onboarded: true }), true);
  for (const bad of [{ onboarded: false }, { onboarded: true, school: true }, { onboarded: true, updating: true }, { onboarded: true, busy: true }]) assert.strictEqual(core.allowed(bad), false);
  assert.strictEqual(core.title({ en: 'Siu Mai', zh: '燒賣' }, 'yue'), '燒賣 · Siu Mai');
  assert.strictEqual(core.title({ en: 'Siu Mai', zh: '燒賣' }, 'en'), 'Siu Mai · 燒賣');
});

function fakeFetch(log) {
  const json = (v) => ({ ok: true, headers: new Map(), text: async () => JSON.stringify(v) });
  return async (url) => {
    log.push(url);
    if (url.includes('/commits?')) return json([{ sha: 'a'.repeat(40) }]);
    if (url.includes('raw.githubusercontent.com')) return json(index);
    if (url.includes('/releases?')) return json(url.includes('page=1') ? [{ tag_name: 'catalog-v1', assets: [...assets].map(([name, u]) => ({ name, browser_download_url: u })) }, { tag_name: 'desktop-1', assets: [] }] : []);
    if (url.startsWith(URL0)) { const b = Buffer.alloc(64); b.writeUInt32BE(0x89504e47, 0); return { ok: true, arrayBuffer: async () => b }; }
    return { ok: false, status: 404 };
  };
}

test('a launch decides once, caches the catalog and the photo, and records its source', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-ds-'));
  const log = [];
  const handlers = {};
  const ds = createDimSum({ handle: (n, f) => { handlers[n] = f; }, dir, fetchImpl: fakeFetch(log), random: () => 0.01, image: (f) => `data:${path.basename(f)}` });
  ds.register();
  const r = await ds.launch({ onboarded: true });
  assert.strictEqual(r.show, true);
  assert.strictEqual(r.dish.en, 'Classic Har Gow');
  assert.strictEqual(r.image, 'data:hk-dish-0001-classic-har-gow.png');
  assert.strictEqual(r.source, 'https://github.com/Ding-Ding-Projects/dim-sum-photos');
  assert.strictEqual(r.revision, 'a'.repeat(40));
  assert.deepStrictEqual((await ds.launch({ onboarded: true })).reason, 'once', 'never twice in one launch');
  const cache = JSON.parse(fs.readFileSync(path.join(dir, 'catalog.json'), 'utf8'));
  assert.match(cache.index, /raw\.githubusercontent\.com\/Ding-Ding-Projects\/dim-sum-photos\/a{40}\/catalog\/index\.json/);
  assert.ok(fs.existsSync(path.join(dir, 'photos', 'hk-dish-0001-classic-har-gow.png')));
});

test('a launch that is not drawn shows nothing, and an unreachable photo leaves the name only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-ds-'));
  const log = [];
  const quiet = createDimSum({ handle: () => {}, dir, fetchImpl: fakeFetch(log), random: () => 0.5, image: () => 'x' });
  assert.deepStrictEqual(await quiet.launch({ onboarded: true }), { show: false, reason: 'not drawn' });
  const f = fakeFetch([]);
  const noPhoto = createDimSum({ handle: () => {}, dir: fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-ds-')), fetchImpl: (u) => (u.startsWith(URL0) ? Promise.reject(new Error('offline')) : f(u)), random: () => 0.01, image: () => 'x' });
  const r = await noPhoto.launch({ onboarded: true });
  assert.strictEqual(r.show, true); assert.strictEqual(r.image, null);
  const offline = createDimSum({ handle: () => {}, dir: fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-ds-')), fetchImpl: () => Promise.reject(new Error('offline')), random: () => 0.01, image: () => 'x' });
  assert.deepStrictEqual(await offline.launch({ onboarded: true }), { show: false, reason: 'catalog unavailable' });
});
