'use strict';
// Docker quick sign-in and assisted catalog creation.
// - Finds a sign-in that Docker Desktop or `docker login` already saved on this
//   computer (credential helper or config.json), without asking for a password.
// - Checks read and write access against the real registry.
// - Creates a Docker Hub repository through the Docker Hub API when asked.
// Secrets returned here stay in the main process; only usernames reach the UI.

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { normalizeHost } = require('./registry');

const HUB_KEYS = ['https://index.docker.io/v1/', 'index.docker.io', 'https://registry-1.docker.io', 'registry-1.docker.io', 'docker.io'];

function isDockerHub(host) {
  return /(^|\/\/)(registry-1\.docker\.io|index\.docker\.io|docker\.io)(\/|$)/.test(normalizeHost(host || 'docker.io'));
}

function configKeys(host) {
  if (isDockerHub(host)) return HUB_KEYS;
  const bare = String(host).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return [bare, `https://${bare}`, `http://${bare}`];
}

function readDockerConfig(configDir) {
  const dir = configDir || process.env.DOCKER_CONFIG || path.join(os.homedir(), '.docker');
  try { return JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); } catch { return null; }
}

// Runs docker-credential-<helper> get, with the server key on standard input.
function runHelper(helper, key, { timeoutMs = 10000 } = {}) {
  if (!/^[a-z0-9_-]{1,40}$/i.test(helper)) return Promise.resolve(null);
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    let child;
    try { child = spawn(`docker-credential-${helper}`, ['get'], { windowsHide: true, shell: process.platform === 'win32' }); } catch { return finish(null); }
    const timer = setTimeout(() => { child.kill(); finish(null); }, timeoutMs);
    child.on('error', () => { clearTimeout(timer); finish(null); });
    child.stdout.on('data', (c) => { out += c; if (out.length > 65536) child.kill(); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return finish(null);
      try {
        const j = JSON.parse(out);
        finish(j.Username && j.Secret ? { username: j.Username, secret: j.Secret } : null);
      } catch { finish(null); }
    });
    child.stdin.end(key);
  });
}

async function findDockerCredentials({ host = 'registry-1.docker.io', configDir, helperRunner = runHelper } = {}) {
  const cfg = readDockerConfig(configDir);
  if (!cfg) return null;
  for (const key of configKeys(host)) {
    const helper = cfg.credHelpers?.[key] || (cfg.auths && key in cfg.auths && cfg.credsStore) || null;
    if (helper) {
      const c = await helperRunner(helper, key);
      if (c) return { ...c, source: /desktop/i.test(helper) ? 'Docker Desktop' : `Docker credential helper "${helper}"`, key };
    }
    const a = cfg.auths?.[key];
    if (a?.auth) {
      const plain = Buffer.from(a.auth, 'base64').toString('utf8');
      const i = plain.indexOf(':');
      if (i > 0) return { username: plain.slice(0, i), secret: plain.slice(i + 1), source: 'docker login (config.json)', key };
    }
    if (a?.identitytoken) return null;
  }
  // A global store with no per-registry entry: ask it directly.
  if (cfg.credsStore) {
    for (const key of configKeys(host)) {
      const c = await helperRunner(cfg.credsStore, key);
      if (c) return { ...c, source: /desktop/i.test(cfg.credsStore) ? 'Docker Desktop' : `Docker credential helper "${cfg.credsStore}"`, key };
    }
  }
  return null;
}

// Read access: fetch the catalog manifest (404 means readable but empty).
// Write access: start a blob upload and cancel it straight away.
async function checkAccess(client, repoName) {
  const repo = client.repo(repoName);
  const out = { read: false, write: false, catalogExists: false, message: '' };
  try {
    const res = await client.request('GET', `/v2/${repo}/manifests/catalog`, {
      scope: client.scope(repo, false), okStatus: [200, 404],
      headers: { Accept: 'application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json' },
    });
    out.read = true;
    out.catalogExists = res.statusCode === 200;
    res.resume?.();
    // Catalogs written by this release hide among package-shaped tags.
    if (!out.catalogExists && typeof client.listTags === 'function') {
      const tags = await client.listTags(repoName).catch(() => []);
      out.catalogExists = tags.some((t) => /^p-[0-9a-f]{20}$/.test(t));
    }
  } catch (err) { out.message = err.message; return out; }
  try {
    const res = await client.request('POST', `/v2/${repo}/blobs/uploads/`, { scope: client.scope(repo, true), headers: { 'Content-Length': 0 }, okStatus: [202] });
    out.write = true;
    res.resume?.();
    const loc = res.headers.location;
    if (loc) {
      const del = await client.request('DELETE', loc, { scope: client.scope(repo, true), okStatus: [200, 202, 204, 404, 405] }).catch(() => null);
      del?.resume?.();
    }
  } catch (err) { out.message = err.message; }
  return out;
}

const HUB = 'https://hub.docker.com';

async function hubToken({ username, secret, fetchImpl = fetch }) {
  let r = await fetchImpl(`${HUB}/v2/auth/token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier: username, secret }) });
  if (r.ok) { const j = await r.json(); if (j.access_token) return j.access_token; }
  r = await fetchImpl(`${HUB}/v2/users/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: secret }) });
  if (!r.ok) throw new Error(`Docker Hub refused the sign-in (HTTP ${r.status}). Check the Docker ID and access token.`);
  const j = await r.json();
  if (!j.token) throw new Error('Docker Hub did not return a session.');
  return j.token;
}

// Creates <namespace>/<name> on Docker Hub. An existing repository is reported, not an error.
async function createHubRepository({ username, secret, namespace, name, isPrivate = true, description = '', fetchImpl = fetch }) {
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(name || '') || name.length < 2 || name.length > 255) {
    throw new Error('Repository names use 2 to 255 lowercase letters, digits, dots, dashes or underscores.');
  }
  const ns = namespace || username;
  const jwt = await hubToken({ username, secret, fetchImpl });
  const auth = { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' };
  const r = await fetchImpl(`${HUB}/v2/repositories/`, {
    method: 'POST', headers: auth,
    body: JSON.stringify({ namespace: ns, name, is_private: Boolean(isPrivate), description: description.slice(0, 100) }),
  });
  if (r.status === 201 || r.status === 200) return { created: true, repository: `${ns}/${name}`, isPrivate: Boolean(isPrivate) };
  const check = await fetchImpl(`${HUB}/v2/repositories/${ns}/${name}/`, { headers: auth });
  if (check.ok) { const j = await check.json().catch(() => ({})); return { created: false, repository: `${ns}/${name}`, isPrivate: Boolean(j.is_private) }; }
  let detail = '';
  try { const j = await r.json(); detail = j.message || j.detail || JSON.stringify(j).slice(0, 200); } catch { /* no body */ }
  throw new Error(`Docker Hub did not create ${ns}/${name} (HTTP ${r.status}). ${detail}`.trim());
}

// Lists repositories the account can see on Docker Hub: its own and its organizations'.
async function listHubRepositories({ username, secret, namespace, fetchImpl = fetch, maxPages = 10 }) {
  const jwt = await hubToken({ username, secret, fetchImpl });
  const auth = { Authorization: `Bearer ${jwt}` };
  const namespaces = new Set([String(namespace || username).toLowerCase()]);
  if (!namespace) {
    const r = await fetchImpl(`${HUB}/v2/user/orgs/?page_size=100`, { headers: auth }).catch(() => null);
    if (r?.ok) { const j = await r.json().catch(() => ({})); for (const o of j.results || []) if (o.orgname) namespaces.add(String(o.orgname).toLowerCase()); }
  }
  const out = [];
  for (const ns of namespaces) {
    let url = `${HUB}/v2/repositories/${encodeURIComponent(ns)}/?page_size=100&ordering=last_updated`;
    for (let page = 0; url && page < maxPages; page += 1) {
      const r = await fetchImpl(url, { headers: auth });
      if (!r.ok) { if (ns === username.toLowerCase()) throw new Error(`Docker Hub did not list repositories for ${ns} (HTTP ${r.status}).`); break; }
      const j = await r.json();
      for (const x of j.results || []) {
        out.push({
          repository: `${x.namespace || ns}/${x.name}`, namespace: x.namespace || ns, name: x.name,
          isPrivate: Boolean(x.is_private), lastUpdated: x.last_updated || null, pullCount: x.pull_count ?? null,
          description: String(x.description || '').slice(0, 200),
        });
      }
      url = j.next && String(j.next).startsWith(HUB) ? j.next : null;
    }
  }
  return out;
}

// Other registries: the standard catalog endpoint, which many registries allow for signed-in users.
async function listRegistryRepositories(client) {
  const res = await client.request('GET', '/v2/_catalog?n=1000', { scope: 'registry:catalog:*', okStatus: [200] });
  const chunks = [];
  for await (const c of res) chunks.push(c);
  const j = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  return (j.repositories || []).map((r) => ({ repository: r, namespace: r.split('/')[0], name: r.split('/').slice(1).join('/') || r, isPrivate: null, lastUpdated: null, pullCount: null, description: '' }));
}

module.exports = {
  listHubRepositories, listRegistryRepositories, findDockerCredentials, checkAccess, createHubRepository, hubToken, isDockerHub, configKeys, runHelper, readDockerConfig };
