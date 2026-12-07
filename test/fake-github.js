'use strict';
// An in-memory stand-in for the parts of the GitHub REST API that the second
// destination uses: repositories, releases, release assets and uploads.
// It is passed as fetchImpl, so no network is involved.

const crypto = require('node:crypto');

function fakeGitHub({ login = 'alice', token = 'gh-token', reportDigest = true } = {}) {
  const repos = new Map(); // full name (lower) -> { full_name, private, push, default_branch, releases: [] }
  let nextId = 1;
  const state = { repos, corruptNextUpload: false, requests: [], reportDigest };
  const assetIndex = new Map(); // id -> { repo, release, asset }

  const reply = (status, body, headers = {}) => new Response(body === undefined ? null : (Buffer.isBuffer(body) ? body : JSON.stringify(body)), { status, headers });
  function addRepo(fullName, { isPrivate = true, push = true, branch = 'main' } = {}) {
    const r = { full_name: fullName, private: isPrivate, permissions: { push }, default_branch: branch, size: 1, releases: [], git: { objects: new Map(), refs: {} } };
    repos.set(fullName.toLowerCase(), r);
    return r;
  }
  const assetRow = (a) => ({ id: a.id, name: a.name, size: a.bytes.length, state: 'uploaded', digest: state.reportDigest ? `sha256:${crypto.createHash('sha256').update(a.bytes).digest('hex')}` : null });

  async function fetchImpl(url, opts = {}) {
    const u = new URL(url);
    const method = opts.method || 'GET';
    state.requests.push(`${method} ${u.pathname}`);
    if ((opts.headers?.Authorization || '') !== `Bearer ${token}`) return reply(401, { message: 'Bad credentials' });
    const body = opts.body ? Buffer.from(opts.body) : null;
    let m;
    if (u.pathname === '/user') return reply(200, { login });
    if (method === 'POST' && (u.pathname === '/user/repos' || /^\/orgs\/[^/]+\/repos$/.test(u.pathname))) {
      const { name, private: isPrivate } = JSON.parse(body.toString());
      const owner = u.pathname === '/user/repos' ? login : u.pathname.split('/')[2];
      if (repos.has(`${owner}/${name}`.toLowerCase())) return reply(422, { message: 'name already exists on this account' });
      return reply(201, addRepo(`${owner}/${name}`, { isPrivate }));
    }
    if ((m = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(u.pathname))) {
      const repo = repos.get(`${m[1]}/${m[2]}`.toLowerCase());
      if (!repo) return reply(404, { message: 'Not Found' });
      const rest = m[3] || '';
      if (!rest && method === 'GET') return reply(200, repo);
      if (rest === '/releases' && method === 'GET') return reply(200, repo.releases.map((r) => ({ id: r.id, tag_name: r.tag_name })));
      if (rest === '/releases' && method === 'POST') {
        const d = JSON.parse(body.toString());
        const rel = { id: nextId++, tag_name: d.tag_name, draft: d.draft, prerelease: d.prerelease, make_latest: d.make_latest, assets: [] };
        repo.releases.push(rel);
        return reply(201, { id: rel.id, tag_name: rel.tag_name });
      }
      // Git data API: blobs, trees, commits and refs, enough for the profile backup.
      if (rest.startsWith('/git/')) {
        const g = repo.git;
        const put = (o) => { const sha = crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex'); g.objects.set(sha, o); return sha; };
        const d = body ? JSON.parse(body.toString()) : {};
        if (rest === '/git/blobs' && method === 'POST') return reply(201, { sha: put({ type: 'blob', content: Buffer.from(d.content, 'base64').toString('base64') }) });
        if (rest === '/git/trees' && method === 'POST') return reply(201, { sha: put({ type: 'tree', tree: d.tree.map((e) => ({ path: e.path, sha: e.sha })) }) });
        if (rest === '/git/commits' && method === 'POST') return reply(201, { sha: put({ type: 'commit', message: d.message, tree: d.tree, parents: d.parents }) });
        let c;
        if ((c = /^\/git\/commits\/([0-9a-f]+)$/.exec(rest))) { const o = g.objects.get(c[1]); return o ? reply(200, { sha: c[1], tree: { sha: o.tree }, message: o.message, parents: o.parents.map((x) => ({ sha: x })) }) : reply(404, { message: 'Not Found' }); }
        if ((c = /^\/git\/trees\/([0-9a-f]+)$/.exec(rest))) { const o = g.objects.get(c[1]); return o ? reply(200, { sha: c[1], tree: o.tree }) : reply(404, { message: 'Not Found' }); }
        if ((c = /^\/git\/blobs\/([0-9a-f]+)$/.exec(rest))) { const o = g.objects.get(c[1]); return o ? reply(200, { content: o.content, encoding: 'base64' }) : reply(404, { message: 'Not Found' }); }
        if ((c = /^\/git\/ref\/heads\/(.+)$/.exec(rest)) && method === 'GET') return g.refs[c[1]] ? reply(200, { object: { sha: g.refs[c[1]] } }) : reply(409, { message: 'Git Repository is empty.' });
        if (rest === '/git/refs' && method === 'POST') { const b = d.ref.replace('refs/heads/', ''); if (g.refs[b]) return reply(422, { message: 'Reference already exists' }); g.refs[b] = d.sha; return reply(201, { object: { sha: d.sha } }); }
        if ((c = /^\/git\/refs\/heads\/(.+)$/.exec(rest)) && method === 'PATCH') {
          const cur = g.refs[c[1]]; const next = g.objects.get(d.sha);
          if (!d.force && cur && !(next && next.parents.includes(cur))) return reply(422, { message: 'Update is not a fast forward' });
          g.refs[c[1]] = d.sha; return reply(200, { object: { sha: d.sha } });
        }
      }
      let a;
      if ((a = /^\/releases\/(\d+)\/assets$/.exec(rest))) {
        const rel = repo.releases.find((r) => r.id === Number(a[1]));
        if (!rel) return reply(404, { message: 'Not Found' });
        if (method === 'GET') {
          const page = Number(u.searchParams.get('page') || 1), per = Number(u.searchParams.get('per_page') || 30);
          return reply(200, rel.assets.slice((page - 1) * per, page * per).map(assetRow));
        }
        if (method === 'POST' && u.host === 'uploads.github.com') {
          const name = u.searchParams.get('name');
          const bytes = Buffer.from(body);
          if (state.corruptNextUpload) { bytes[0] ^= 1; state.corruptNextUpload = false; }
          const asset = { id: nextId++, name, bytes };
          rel.assets.push(asset);
          assetIndex.set(asset.id, { repo, rel, asset });
          return reply(201, assetRow(asset));
        }
      }
      if ((a = /^\/releases\/assets\/(\d+)$/.exec(rest))) {
        const hit = assetIndex.get(Number(a[1]));
        if (!hit || hit.repo !== repo) return reply(404, { message: 'Not Found' });
        if (method === 'GET') return reply(200, hit.asset.bytes, { 'content-type': 'application/octet-stream' });
        if (method === 'DELETE') { hit.rel.assets = hit.rel.assets.filter((x) => x !== hit.asset); assetIndex.delete(hit.asset.id); return reply(204); }
        if (method === 'PATCH') { hit.asset.name = JSON.parse(body.toString()).name; return reply(200, assetRow(hit.asset)); }
      }
    }
    return reply(404, { message: `no route for ${method} ${u.pathname}` });
  }
  return { fetchImpl, addRepo, state, token: async () => token, assets: () => [...assetIndex.values()].map((h) => h.asset) };
}

module.exports = { fakeGitHub };
