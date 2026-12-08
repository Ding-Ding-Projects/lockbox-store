'use strict';
// Picks this release's dim sum code name: the next dish in the public dim sum photo catalog that
// has a published photo and that no earlier release of this repository has used. Earlier choices
// are read back from the hidden marker line in each release's notes, so the releases themselves
// are the record. The catalog being unreachable never stops a release: the build then gets its
// version alone and the notes say so.
//
// Usage: node scripts/release-code-name.js --repo owner/name --json <file> --notes <file>
//   --json   writes the chosen dish (or null) for the build to carry to its About tile
//   --notes  writes the release notes section
// GH_TOKEN, when set, is used for GitHub API reads (rate limits only; everything read is public).
const fs = require('fs');
const { fetchCatalog } = require('../src/dimsum-catalog');
const code = require('../src/core/codename');

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : '';
}

async function releasesOf(repo, token) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'lockbox-store' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, { headers, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`HTTP ${r.status} reading this repository's releases`);
    const list = await r.json();
    if (!Array.isArray(list) || !list.length) break;
    out.push(...list.map((x) => ({ tag: x.tag_name, body: x.body || '' })));
    if (list.length < 100) break;
  }
  return out;
}

async function choose({ repo, token, fetchImpl = globalThis.fetch, releases }) {
  try {
    const [catalog, past] = await Promise.all([fetchCatalog(fetchImpl, { token }), releases ? Promise.resolve(releases) : releasesOf(repo, token)]);
    const dish = code.next(catalog.dishes, code.usedIds(past));
    if (!dish) return { dish: null, reason: 'every dish with a published photo has already been used' };
    return { dish: { id: dish.id, en: dish.en, zh: dish.zh, url: dish.url, altEn: dish.altEn, altYue: dish.altYue, revision: catalog.revision }, reason: '' };
  } catch (err) {
    return { dish: null, reason: `the public dim sum catalog could not be read: ${err.message}` };
  }
}

async function main() {
  const repo = arg('--repo');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { console.error('Give --repo owner/name.'); process.exit(2); }
  const { dish, reason } = await choose({ repo, token: process.env.GH_TOKEN || '' });
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(dish));
  if (arg('--notes')) fs.writeFileSync(arg('--notes'), code.notes(dish, reason));
  console.log(dish ? `Code name: ${code.label(dish)} (${dish.id})` : `No code name: ${reason}`);
}

if (require.main === module) main();
module.exports = { choose };
