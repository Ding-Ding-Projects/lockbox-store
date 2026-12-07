'use strict';
// Sends the profile folder's latest committed files to a remote: a private GitHub repository
// (through the REST Git data API, signed in with the GitHub CLI) or a self-hosted GitLab on the
// person's own network (through its commits API). Every send is one ordinary commit on top of
// the remote branch, never a force update, and it is read back before it is reported done.
// Secret files are left out unless the caller includes them; GitHub never receives them.
const lg = require('./local-git');

const GH_API = 'https://api.github.com';
const REPOSITORY_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

class RemoteError extends Error {
  constructor(message, { code = 'REMOTE', status = 0 } = {}) { super(message); this.code = code; this.status = status; }
}

const blobSha = (bytes) => lg.hashObject('blob', Buffer.from(bytes)).sha;

// Hosts on the person's own network: private IPv4 ranges, loopback and .local or bare names.
function isLanHost(urlText) {
  let u;
  try { u = new URL(urlText); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.lan') || h.endsWith('.home.arpa') || /^[a-z0-9-]+$/.test(h)) return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!m) return false;
  return isPrivateIPv4(Number(m[1]), Number(m[2]));
}

// The first two parts of an IPv4 address fall in a private or loopback range.
function isPrivateIPv4(a, b) {
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

async function readJson(res) { try { return await res.json(); } catch { return {}; } }

/** One commit with exactly `files` on the default branch of a GitHub repository. */
async function sendGitHub({ repository, token, files, message, fetchImpl = globalThis.fetch, allowPublic = false }) {
  if (!REPOSITORY_RE.test(repository || '')) throw new RemoteError('Enter the GitHub repository as owner/name.', { code: 'REPO' });
  const t = typeof token === 'function' ? await token() : token;
  if (!t) throw new RemoteError('Sign in to GitHub first.', { code: 'SIGNIN' });
  const headers = { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'lockbox-store', 'Content-Type': 'application/json' };
  const base = `${GH_API}/repos/${repository.split('/').map(encodeURIComponent).join('/')}`;
  const call = async (url, opts = {}, ok = [200, 201]) => {
    const res = await fetchImpl(url, { headers, ...opts });
    if (!ok.includes(res.status)) {
      const body = await readJson(res);
      throw new RemoteError(`GitHub answered ${res.status}${body.message ? `: ${body.message}` : ''}.`, { status: res.status, code: res.status === 401 ? 'SIGNIN' : 'REMOTE' });
    }
    return readJson(res);
  };
  const repo = await call(base);
  if (!repo.private && !allowPublic) throw new RemoteError(`${repository} is public. Profile backups go only to a private repository unless you choose otherwise.`, { code: 'PUBLIC' });
  if (repo.permissions && repo.permissions.push === false) throw new RemoteError(`The signed-in GitHub account cannot write to ${repository}.`, { code: 'READONLY' });
  const branch = repo.default_branch || 'main';
  let parent = null; let parentTree = null;
  const refRes = await fetchImpl(`${base}/git/ref/heads/${encodeURIComponent(branch)}`, { headers });
  if (refRes.status === 200) {
    parent = (await readJson(refRes)).object?.sha || null;
    if (parent) parentTree = (await call(`${base}/git/commits/${parent}`)).tree?.sha || null;
  } else if (![404, 409].includes(refRes.status)) throw new RemoteError(`GitHub answered ${refRes.status} for the branch.`, { status: refRes.status });
  const tree = [];
  for (const name of Object.keys(files).sort()) {
    const b = await call(`${base}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: Buffer.from(files[name]).toString('base64'), encoding: 'base64' }) }, [201]);
    tree.push({ path: name, mode: '100644', type: 'blob', sha: b.sha });
  }
  const newTree = (await call(`${base}/git/trees`, { method: 'POST', body: JSON.stringify({ tree }) }, [201])).sha;
  if (newTree === parentTree) return { unchanged: true, sha: parent, branch };
  const commit = (await call(`${base}/git/commits`, { method: 'POST', body: JSON.stringify({ message, tree: newTree, parents: parent ? [parent] : [] }) }, [201])).sha;
  if (parent) await call(`${base}/git/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit, force: false }) });
  else await call(`${base}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit }) }, [201]);
  const back = await call(`${base}/git/ref/heads/${encodeURIComponent(branch)}`);
  if (back.object?.sha !== commit) throw new RemoteError('GitHub did not keep the new commit. Nothing is reported as sent.', { code: 'UNVERIFIED' });
  return { unchanged: false, sha: commit, branch };
}

/** One commit with exactly `files` on the default branch of a GitLab project. */
async function sendGitLab({ baseUrl, project, token, files, message, fetchImpl = globalThis.fetch, allowPublic = false }) {
  if (!/^https?:\/\//i.test(baseUrl || '')) throw new RemoteError('Enter the GitLab address, starting with http:// or https://.', { code: 'URL' });
  if (!/^[\w.-]+(\/[\w.-]+)+$/.test(project || '')) throw new RemoteError('Enter the GitLab project as group/name.', { code: 'REPO' });
  if (!token) throw new RemoteError('Enter a GitLab access token with the api scope.', { code: 'SIGNIN' });
  const root = `${baseUrl.replace(/\/+$/, '')}/api/v4/projects/${encodeURIComponent(project)}`;
  const headers = { 'PRIVATE-TOKEN': token, 'Content-Type': 'application/json', 'User-Agent': 'lockbox-store' };
  const call = async (url, opts = {}, ok = [200, 201]) => {
    const res = await fetchImpl(url, { headers, ...opts });
    if (!ok.includes(res.status)) {
      const body = await readJson(res);
      throw new RemoteError(`GitLab answered ${res.status}${body.message ? `: ${typeof body.message === 'string' ? body.message : JSON.stringify(body.message)}` : ''}.`, { status: res.status, code: res.status === 401 ? 'SIGNIN' : 'REMOTE' });
    }
    return { body: await readJson(res), headers: res.headers };
  };
  const proj = (await call(root)).body;
  if (proj.visibility === 'public' && !allowPublic) throw new RemoteError(`${project} is public. Profile backups go only to a private project unless you choose otherwise.`, { code: 'PUBLIC' });
  const branch = proj.default_branch || 'main';
  const existing = new Map();
  if (proj.default_branch) {
    for (let page = 1; page && page < 50;) {
      const r = await call(`${root}/repository/tree?recursive=true&per_page=100&ref=${encodeURIComponent(branch)}&page=${page}`, {}, [200, 404]);
      for (const e of Array.isArray(r.body) ? r.body : []) if (e.type === 'blob') existing.set(e.path, e.id);
      page = Number(r.headers.get('x-next-page')) || 0;
    }
  }
  const actions = [];
  for (const name of Object.keys(files).sort()) {
    const sha = blobSha(files[name]);
    if (existing.get(name) === sha) continue;
    actions.push({ action: existing.has(name) ? 'update' : 'create', file_path: name, content: Buffer.from(files[name]).toString('base64'), encoding: 'base64' });
  }
  for (const p of existing.keys()) if (!(p in files)) actions.push({ action: 'delete', file_path: p });
  if (!actions.length) return { unchanged: true, branch };
  const made = (await call(`${root}/repository/commits`, { method: 'POST', body: JSON.stringify({ branch, commit_message: message, actions }) }, [201])).body;
  const back = (await call(`${root}/repository/branches/${encodeURIComponent(branch)}`)).body;
  if (!made.id || back.commit?.id !== made.id) throw new RemoteError('GitLab did not keep the new commit. Nothing is reported as sent.', { code: 'UNVERIFIED' });
  return { unchanged: false, sha: made.id, branch };
}

module.exports = { sendGitHub, sendGitLab, isLanHost, isPrivateIPv4, RemoteError, REPOSITORY_RE, blobSha };
