'use strict';
// Reads the public dim sum photo catalog: the index at its newest commit, and the asset lists of
// every catalog-v1* release, so only dishes with a published photo are kept. Shared by the app's
// dim sum surprise and the release code name script, so both read the catalog the same way.

const core = require('./core/dimsum');

async function fetchCatalog(fetchImpl = globalThis.fetch, { token = '' } = {}) {
  async function getJson(url, max) {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'lockbox-store' };
    if (token && new URL(url).host === 'api.github.com') headers.Authorization = `Bearer ${token}`;
    const r = await fetchImpl(url, { headers, signal: AbortSignal.timeout(60000), redirect: 'follow' });
    if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
    const len = Number(r.headers.get('content-length') || 0);
    if (len > max) throw new Error('response too large');
    const text = await r.text();
    if (text.length > max) throw new Error('response too large');
    return JSON.parse(text);
  }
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
  return { source: `https://github.com/${core.REPO}`, index: `https://raw.githubusercontent.com/${core.REPO}/${sha}/${core.INDEX_PATH}`, revision: sha, dishes };
}

module.exports = { fetchCatalog };
