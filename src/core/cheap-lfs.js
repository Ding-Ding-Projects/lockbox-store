'use strict';
// Cheap LFS: a second, encrypted destination for a catalog. Packages are
// copied as GitHub release assets in a private repository. Only ciphertext
// leaves the computer: each package's registry layer (already encrypted with
// the catalog password) is split into parts of at most 1.5 GB, and the catalog
// is stored as one encrypted asset. Asset names are opaque.
//
// Limits enforced before any upload:
// - one asset is at most MAX_ASSET_BYTES (1.5 GB, decimal), below GitHub's 2 GiB ceiling;
// - one release holds at most ASSETS_PER_RELEASE assets, so parts spill into
//   numbered releases <prefix>-v1, <prefix>-v2 and so on.
// Every upload is verified by size and SHA-256 (downloaded again and hashed
// when GitHub reports no digest). Releases are normal and never marked latest.

const crypto = require('node:crypto');
const { Readable } = require('node:stream');

const MAX_ASSET_BYTES = 1_500_000_000;
const DEFAULT_PART_BYTES = 500_000_000;
const ASSETS_PER_RELEASE = 900;
const REPOSITORY_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/[A-Za-z0-9._-]{1,100}$/;
const PREFIX_RE = /^[a-z0-9][a-z0-9._-]{0,47}$/;
const CATALOG_ASSET = 'catalog.lbx';
const API = 'https://api.github.com';
const UPLOADS = 'https://uploads.github.com';

class CheapLfsError extends Error {
  constructor(message, { status = null, code = 'LFS_ERROR' } = {}) { super(message); this.status = status; this.code = code; }
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const gb = (n) => `${(n / 1e9).toFixed(2)} GB`;
const newPrefix = () => `lbx-${crypto.randomBytes(6).toString('hex')}`;
const digestOf = (row) => (typeof row.digest === 'string' ? row.digest.replace(/^sha256:/, '') : null);

function createClient({ repository, prefix, token, fetchImpl = globalThis.fetch, assetsPerRelease = ASSETS_PER_RELEASE, timeoutMs = 300000 }) {
  if (!REPOSITORY_RE.test(repository || '')) throw new CheapLfsError('Enter the GitHub repository as owner/name.', { code: 'LFS_REPO' });
  if (!PREFIX_RE.test(prefix || '')) throw new CheapLfsError('The release name for this catalog is invalid.');
  const [owner, name] = repository.split('/');
  const base = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  let releases = null;

  async function call(url, { method = 'GET', body, accept = 'application/vnd.github+json', contentType, ok = [200, 201, 204], signal } = {}) {
    const t = await token();
    if (!t) throw new CheapLfsError('Sign in to GitHub first. The second destination uploads with your GitHub account.', { code: 'LFS_SIGNIN' });
    const headers = { Authorization: `Bearer ${t}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'lockbox-store' };
    if (contentType) headers['Content-Type'] = contentType;
    if (Buffer.isBuffer(body)) headers['Content-Length'] = String(body.length);
    const timer = AbortSignal.timeout(timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, { method, body, headers, redirect: 'follow', signal: signal ? AbortSignal.any([signal, timer]) : timer });
    } catch (err) {
      throw new CheapLfsError(`GitHub could not be reached (${err?.message || 'network error'}).`, { code: 'LFS_OFFLINE' });
    }
    if (!ok.includes(res.status)) {
      let detail = '';
      try { const d = await res.json(); if (d?.message) detail = `: ${String(d.message).slice(0, 200)}`; } catch { /* no body */ }
      const msg = res.status === 401 ? 'GitHub refused the sign-in. Sign in to GitHub again.'
        : res.status === 403 ? `GitHub refused access to ${repository}${detail}. The account needs write access to its releases.`
        : res.status === 404 ? `GitHub could not find ${repository}. Check the name and that the signed-in account can see it.`
        : `GitHub answered ${res.status}${detail}.`;
      throw new CheapLfsError(msg, { status: res.status });
    }
    return res;
  }
  const json = async (url, o) => (await call(url, o)).json();

  async function listAssets(id) {
    const map = new Map();
    for (let page = 1; page <= 20; page++) {
      const rows = await json(`${base}/releases/${id}/assets?per_page=100&page=${page}`);
      for (const r of rows) map.set(r.name, { id: r.id, name: r.name, size: r.size, digest: digestOf(r), state: r.state });
      if (rows.length < 100) break;
    }
    return map;
  }
  async function load(force = false) {
    if (releases && !force) return releases;
    const re = new RegExp(`^${prefix.replace(/[.]/g, '\\.')}-v(\\d{1,4})$`);
    const found = [];
    for (let page = 1; page <= 20; page++) {
      const rows = await json(`${base}/releases?per_page=100&page=${page}`);
      for (const r of rows) { const m = re.exec(r.tag_name || ''); if (m) found.push({ id: r.id, tag: r.tag_name, volume: Number(m[1]), assets: null }); }
      if (rows.length < 100) break;
    }
    found.sort((a, b) => a.volume - b.volume);
    for (const r of found) r.assets = await listAssets(r.id);
    releases = found;
    return releases;
  }
  async function createRelease(volume) {
    const tag = `${prefix}-v${volume}`;
    let row;
    try {
      row = await json(`${base}/releases`, {
        method: 'POST', contentType: 'application/json', ok: [201],
        body: JSON.stringify({ tag_name: tag, name: `Encrypted storage ${tag}`, draft: false, prerelease: false, make_latest: 'false',
          body: 'Encrypted files written by Lockbox Store. Every file here is ciphertext and cannot be read without the catalog password. Do not delete them while a catalog still lists this destination.' }),
      });
    } catch (err) {
      if (err.status === 422) throw new CheapLfsError(`GitHub could not create the release ${tag}. The repository needs at least one commit before it can hold releases.`, { status: 422 });
      throw err;
    }
    const rel = { id: row.id, tag, volume, assets: new Map() };
    releases.push(rel); releases.sort((a, b) => a.volume - b.volume);
    return rel;
  }
  async function find(assetName) {
    for (const r of await load()) { const a = r.assets.get(assetName); if (a) return { release: r, asset: a }; }
    return null;
  }
  async function openStream(asset, signal) {
    const res = await call(`${base}/releases/assets/${asset.id}`, { accept: 'application/octet-stream', signal });
    return Readable.fromWeb(res.body);
  }
  async function download(asset) {
    if (asset.size > MAX_ASSET_BYTES) throw new CheapLfsError('A stored file is larger than the 1.5 GB limit and was not downloaded.');
    const res = await call(`${base}/releases/assets/${asset.id}`, { accept: 'application/octet-stream' });
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length !== asset.size) throw new CheapLfsError('A stored file downloaded incompletely.');
    return buf;
  }
  async function remove(asset) {
    await call(`${base}/releases/assets/${asset.id}`, { method: 'DELETE', ok: [204, 404] });
    for (const r of releases || []) if (r.assets.get(asset.name)?.id === asset.id) r.assets.delete(asset.name);
  }
  async function upload(assetName, bytes) {
    if (bytes.length > MAX_ASSET_BYTES) throw new CheapLfsError(`This encrypted part is ${gb(bytes.length)}, above the 1.5 GB limit per file.`, { code: 'LFS_TOO_BIG' });
    const digest = sha256(bytes);
    const existing = await find(assetName);
    if (existing) {
      if (existing.asset.size === bytes.length && (existing.asset.digest || sha256(await download(existing.asset))) === digest) return { ...existing.asset, sha256: digest, verified: true };
      await remove(existing.asset);
    }
    const list = await load();
    const rel = list.find((r) => r.assets.size < assetsPerRelease) || await createRelease((list.at(-1)?.volume || 0) + 1);
    const row = await json(`${UPLOADS}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/releases/${rel.id}/assets?name=${encodeURIComponent(assetName)}`,
      { method: 'POST', body: Buffer.from(bytes), contentType: 'application/octet-stream', ok: [201] });
    const asset = { id: row.id, name: row.name, size: row.size, digest: digestOf(row), state: row.state };
    rel.assets.set(asset.name, asset);
    const bad = asset.name !== assetName || asset.size !== bytes.length || (asset.state && asset.state !== 'uploaded')
      || (asset.digest ? asset.digest !== digest : sha256(await download(asset)) !== digest);
    if (bad) { await remove(asset).catch(() => {}); throw new CheapLfsError('An upload to the second destination did not verify and was removed. Try again.', { code: 'LFS_VERIFY' }); }
    return { ...asset, sha256: digest, verified: true };
  }
  async function rename(asset, next) {
    const row = await json(`${base}/releases/assets/${asset.id}`, { method: 'PATCH', contentType: 'application/json', body: JSON.stringify({ name: next }) });
    for (const r of releases || []) if (r.assets.get(asset.name)?.id === asset.id) { r.assets.delete(asset.name); r.assets.set(row.name, { ...asset, name: row.name }); }
    return { ...asset, name: row.name };
  }
  /** Repository facts for the setup screen: private, writable, has a default branch. */
  async function inspect() {
    const r = await json(base);
    return { fullName: r.full_name, isPrivate: r.private === true, writable: r.permissions?.push === true, defaultBranch: r.default_branch || '', empty: !r.default_branch || r.size === 0 };
  }
  return {
    repository, prefix, find, upload, download, openStream, remove, rename, inspect,
    async names() { const out = []; for (const r of await load()) out.push(...r.assets.keys()); return out; },
    async storedBytes() { let n = 0; for (const r of await load()) for (const a of r.assets.values()) n += a.size; return n; },
    refresh: () => load(true),
  };
}

/** Creates a private repository with one commit (needed for releases) and verifies it by reading it back. */
async function createPrivateRepository({ repository, token, fetchImpl = globalThis.fetch, description = 'Encrypted second destination for a Lockbox Store catalog' }) {
  if (!REPOSITORY_RE.test(repository || '')) throw new CheapLfsError('Enter the GitHub repository as owner/name.', { code: 'LFS_REPO' });
  const t = await token();
  if (!t) throw new CheapLfsError('Sign in to GitHub first.', { code: 'LFS_SIGNIN' });
  const headers = { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'lockbox-store', 'Content-Type': 'application/json' };
  const me = await fetchImpl(`${API}/user`, { headers });
  if (me.status !== 200) throw new CheapLfsError('GitHub refused the sign-in. Sign in to GitHub again.', { status: me.status, code: 'LFS_SIGNIN' });
  const login = String((await me.json()).login || '');
  const [owner, name] = repository.split('/');
  const endpoint = login.toLowerCase() === owner.toLowerCase() ? `${API}/user/repos` : `${API}/orgs/${encodeURIComponent(owner)}/repos`;
  const res = await fetchImpl(endpoint, { method: 'POST', headers, body: JSON.stringify({ name, private: true, auto_init: true, description }) });
  if (res.status !== 201 && res.status !== 422) {
    let detail = ''; try { detail = (await res.json()).message || ''; } catch { /* none */ }
    throw new CheapLfsError(`GitHub could not create ${repository}${detail ? `: ${detail}` : ''}.`, { status: res.status });
  }
  // Created now or already there (422): require a private, writable repository either way.
  const back = await fetchImpl(`${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, { headers });
  const r = back.status === 200 ? await back.json() : null;
  const verified = r && String(r.full_name).toLowerCase() === repository.toLowerCase() && r.private === true && r.permissions?.push === true && Boolean(r.default_branch);
  if (!verified) throw new CheapLfsError(`Could not verify a private, writable repository at ${repository}. Check that the signed-in account can create and write repositories under this owner.`, { code: 'LFS_UNVERIFIED' });
  return { repository: r.full_name, isPrivate: true, created: res.status === 201 };
}

/**
 * Copies a package layer to the second destination. makeStream() yields the
 * same encrypted layer bytes that went to the registry, so the catalog's
 * layer digest also proves the copy. Returns the mirror record for the entry.
 */
async function mirrorLayer({ lfs, tag, layerDigest, size, makeStream, partBytes = DEFAULT_PART_BYTES, onProgress = () => {} }) {
  const limit = Math.min(Math.max(1, partBytes), MAX_ASSET_BYTES);
  const parts = [];
  let buf = [], len = 0, done = 0;
  const flush = async () => {
    if (!len) return;
    const bytes = Buffer.concat(buf, len); buf = []; len = 0;
    const name = `${tag}.${String(parts.length + 1).padStart(3, '0')}.lbx`;
    const up = await lfs.upload(name, bytes);
    parts.push({ name, size: bytes.length, sha256: up.sha256 });
    done += bytes.length;
    onProgress({ stage: 'mirror', done, total: size });
  };
  onProgress({ stage: 'mirror', done: 0, total: size });
  for await (const chunk of makeStream()) {
    let c = Buffer.from(chunk);
    while (c.length) {
      const take = Math.min(c.length, limit - len);
      buf.push(c.subarray(0, take)); len += take; c = c.subarray(take);
      if (len === limit) await flush();
    }
  }
  await flush();
  return { kind: 'cheaplfs', repository: lfs.repository, prefix: lfs.prefix, layerDigest, size, parts, copiedAt: new Date().toISOString() };
}

/** One stream over every part of a mirrored layer, checking each part's size and SHA-256 as it ends. */
function openMirror({ lfs, mirror, signal }) {
  async function* gen() {
    for (const part of mirror.parts) {
      const found = await lfs.find(part.name);
      if (!found) throw new CheapLfsError(`The second destination is missing part ${part.name}.`, { code: 'LFS_MISSING' });
      const h = crypto.createHash('sha256');
      let n = 0;
      for await (const c of await lfs.openStream(found.asset, signal)) { h.update(c); n += c.length; yield c; }
      if (n !== part.size || h.digest('hex') !== part.sha256) throw new CheapLfsError(`Part ${part.name} from the second destination does not match its digest.`, { code: 'LFS_VERIFY' });
    }
  }
  return Readable.from(gen());
}

/** Stores the encrypted catalog: uploaded under a temporary name, then swapped in, so a failure leaves the last copy readable. */
async function mirrorCatalog({ lfs, encrypted, name = CATALOG_ASSET }) {
  const current = await lfs.find(name);
  if (current && current.asset.size === encrypted.length && current.asset.digest === sha256(encrypted)) return { unchanged: true };
  const staged = await lfs.upload(`p-${crypto.randomBytes(10).toString('hex')}.001.lbx`, encrypted);
  if (current) await lfs.remove(current.asset);
  await lfs.rename(staged, name);
  return { unchanged: false, size: encrypted.length };
}

async function readMirroredCatalog({ lfs, name = CATALOG_ASSET }) {
  const found = await lfs.find(name);
  return found ? lfs.download(found.asset) : null;
}

module.exports = {
  createClient, createPrivateRepository, mirrorLayer, openMirror, mirrorCatalog, readMirroredCatalog, newPrefix,
  CheapLfsError, MAX_ASSET_BYTES, DEFAULT_PART_BYTES, ASSETS_PER_RELEASE, REPOSITORY_RE, CATALOG_ASSET,
};

