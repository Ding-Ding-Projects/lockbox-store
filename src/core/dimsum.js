'use strict';
// Dim sum surprise: pure rules. At each launch there is a fresh 10% draw; a dish is picked only from
// the public Ding-Ding-Projects/dim-sum-photos catalog, and only if its photo is published as a
// catalog-v1* release asset. Nothing here touches the network or the disk.

const CHANCE = 0.1;
const REPO = 'Ding-Ding-Projects/dim-sum-photos';
const INDEX_PATH = 'catalog/index.json';
const RELEASE_PREFIX = 'catalog-v1';
const MAX_INDEX_BYTES = 24 * 1024 * 1024;
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;

// One draw per launch, from a fresh random number. Returns true about one launch in ten.
function draws(random = Math.random) {
  const r = random();
  return typeof r === 'number' && r >= 0 && r < CHANCE;
}

const clean = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').trim().slice(0, max) : '');

// Reduces the public catalog to what the surprise needs, keeping only dishes whose photo file is
// one of the published release assets (assets: Map of file name -> download URL).
function slim(index, assets) {
  const dishes = [];
  for (const d of (index && Array.isArray(index.dishes) ? index.dishes : [])) {
    const file = d && d.image && typeof d.image.path === 'string' ? d.image.path.split('/').pop() : '';
    const url = file && assets.get(file);
    const en = clean(d && d.name && d.name.en, 120);
    const zh = clean(d && d.name && d.name.zhHant, 60);
    if (!url || !en || !zh || !/^[a-z0-9-]+\.png$/.test(file)) continue;
    if (!/^https:\/\/github\.com\/Ding-Ding-Projects\/dim-sum-photos\/releases\/download\/catalog-v1[a-z0-9-]*\//.test(url)) continue;
    dishes.push({ id: clean(d.id, 40), en, zh, altEn: clean(d.image.alt && d.image.alt.en, 200) || `Photo of ${en}`, altYue: clean(d.image.alt && d.image.alt.yue, 120) || `${zh}嘅相`, file, url });
  }
  return dishes;
}

// A cached catalog is used only if it has the expected shape; anything else is treated as absent.
function validCache(c) {
  return Boolean(c && c.source === `https://github.com/${REPO}` && typeof c.revision === 'string' && Array.isArray(c.dishes) && c.dishes.length > 0
    && c.dishes.every((d) => d && typeof d.en === 'string' && typeof d.zh === 'string' && typeof d.file === 'string' && /^[a-z0-9-]+\.png$/.test(d.file) && typeof d.url === 'string'));
}

function pick(dishes, random = Math.random) {
  if (!dishes || !dishes.length) return null;
  return dishes[Math.min(dishes.length - 1, Math.floor(random() * dishes.length))];
}

// Startup conditions under which the surprise never shows.
function allowed({ onboarded, school, updating, busy }) {
  return Boolean(onboarded) && !school && !updating && !busy;
}

// The name always reads correctly in both languages; the active mode decides the order shown.
function title(dish, lang) {
  if (lang === 'yue') return `${dish.zh} · ${dish.en}`;
  return `${dish.en} · ${dish.zh}`;
}

module.exports = { CHANCE, REPO, INDEX_PATH, RELEASE_PREFIX, MAX_INDEX_BYTES, MAX_PHOTO_BYTES, draws, slim, validCache, pick, allowed, title };
