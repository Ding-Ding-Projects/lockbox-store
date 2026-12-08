'use strict';
// Main-process side of the dim sum surprise: keeps a small cache of the public catalog and the few
// photos it has shown in the app data folder (never in the repository), and decides once per launch.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const core = require('./core/dimsum');

const WEEK = 7 * 24 * 3600 * 1000;
const KEEP_PHOTOS = 8;

function createDimSum({ handle, dir, fetchImpl = globalThis.fetch, random = Math.random, now = () => Date.now(), image, updating = false, forced = null }) {
  const catalogPath = path.join(dir, 'catalog.json');
  let decided = null; // the launch's one decision
  let refreshing = null;

  const readCache = () => { try { const c = JSON.parse(fs.readFileSync(catalogPath, 'utf8')); return core.validCache(c) ? c : null; } catch { return null; } };

  async function getJson(url, max) {
    const r = await fetchImpl(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'lockbox-store' }, signal: AbortSignal.timeout(60000), redirect: 'follow' });
    if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
    const len = Number(r.headers.get('content-length') || 0);
    if (len > max) throw new Error('response too large');
    const text = await r.text();
    if (text.length > max) throw new Error('response too large');
    return JSON.parse(text);
  }

  // Refreshes the cached catalog at most once a week: the index at its newest commit, and the
  // asset lists of every catalog-v1* release so only published photos are ever picked.
  async function refresh(force = false) {
    const c = readCache();
    if (!force && c && now() - (c.fetchedAt || 0) < WEEK) return c;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const api = `https://api.github.com/repos/${core.REPO}`;
      const commits = await getJson(`${api}/commits?path=${core.INDEX_PATH}&per_page=1`, 1024 * 1024);
      const sha = commits && commits[0] && /^[0-9a-f]{40}$/.test(commits[0].sha) ? commits[0].sha : null;
      if (!sha) throw new Error('no catalog revision');
      const index = await getJson(`https://raw.githubusercontent.com/${core.REPO}/${sha}/${core.INDEX_PATH}`, core.MAX_INDEX_BYTES);
      const releases = [];
      for (let page = 1; page <= 10; page++) {
        const list = await getJson(`${api}/releases?per_page=100&page=${page}`, 8 * 1024 * 1024);
        if (!Array.isArray(list) || !list.length) break;
        releases.push(...list);
        if (list.length < 100) break;
      }
      const assets = new Map();
      for (const rel of releases) if (typeof rel.tag_name === 'string' && rel.tag_name.startsWith(core.RELEASE_PREFIX)) {
        for (const a of rel.assets || []) if (typeof a.name === 'string' && typeof a.browser_download_url === 'string') assets.set(a.name, a.browser_download_url);
      }
      const dishes = core.slim(index, assets);
      if (!dishes.length) throw new Error('no published photos');
      const next = { source: `https://github.com/${core.REPO}`, index: `https://raw.githubusercontent.com/${core.REPO}/${sha}/${core.INDEX_PATH}`, revision: sha, fetchedAt: now(), dishes };
      await fsp.mkdir(dir, { recursive: true });
      await fsp.writeFile(catalogPath + '.tmp', JSON.stringify(next));
      await fsp.rename(catalogPath + '.tmp', catalogPath);
      return next;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  async function photo(dish) {
    const file = path.join(dir, 'photos', dish.file);
    if (!fs.existsSync(file)) {
      const r = await fetchImpl(dish.url, { signal: AbortSignal.timeout(20000), redirect: 'follow' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > core.MAX_PHOTO_BYTES || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG photo');
      await fsp.mkdir(path.dirname(file), { recursive: true });
      await fsp.writeFile(file, buf);
      // Keep only the newest few photos so the cache stays small.
      const all = (await fsp.readdir(path.dirname(file))).map((n) => path.join(path.dirname(file), n));
      const old = all.map((p) => [p, fs.statSync(p).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(KEEP_PHOTOS);
      for (const [p] of old) await fsp.rm(p, { force: true });
    }
    return image(file); // a small data URL made by the caller
  }

  // The launch decision: called once by the window after it knows whether a surprise may show.
  async function launch({ onboarded, school, busy }) {
    if (decided) return { show: false, reason: 'once' };
    decided = { at: now() };
    if (!core.allowed({ onboarded, school, updating, busy })) return { show: false, reason: 'not now' };
    if (!(forced ? forced.draw : core.draws(random))) { refresh().catch(() => {}); return { show: false, reason: 'not drawn' }; }
    let list = readCache();
    if (!list) { try { list = await refresh(); } catch { return { show: false, reason: 'catalog unavailable' }; } }
    const dish = core.pick(list.dishes, random);
    if (!dish) return { show: false, reason: 'catalog empty' };
    let src = null;
    try { src = await photo(dish); } catch { src = null; } // no published photo reachable: name only
    return { show: true, dish: { en: dish.en, zh: dish.zh, altEn: dish.altEn, altYue: dish.altYue, url: dish.url }, image: src, source: list.source, revision: list.revision };
  }

  function register({ testing = false } = {}) {
    handle('dimsum:launch', (input) => launch(input || {}));
    // Isolated test runs only: start a fresh launch with the draw forced on or off.
    if (testing) handle('dimsum:test-launch', ({ draw, ...input }) => { decided = null; forced = { draw: Boolean(draw) }; return launch(input); });
  }
  return { register, launch, refresh, readCache };
}

module.exports = { createDimSum };
