'use strict';
// Small client for the OCI distribution (Docker Registry HTTP API v2) protocol.
// Works with Docker Hub, GitHub Container Registry and self-hosted registries.
// Uses node:http/https directly so large uploads stream with an exact length.

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

const MT = {
  ociManifest: 'application/vnd.oci.image.manifest.v1+json',
  ociIndex: 'application/vnd.oci.image.index.v1+json',
  dockerManifest: 'application/vnd.docker.distribution.manifest.v2+json',
  dockerList: 'application/vnd.docker.distribution.manifest.list.v2+json',
  ociConfig: 'application/vnd.oci.image.config.v1+json',
  ociLayerTar: 'application/vnd.oci.image.layer.v1.tar',
};

class RegistryError extends Error {
  constructor(message, status, body) {
    super(message);
    this.code = 'LBX_REGISTRY';
    this.status = status;
    this.body = body;
  }
}

function normalizeHost(host) {
  let h = String(host || 'registry-1.docker.io').trim().replace(/\/+$/, '');
  if (h === 'docker.io' || h === 'index.docker.io' || h === 'hub.docker.com') h = 'registry-1.docker.io';
  if (!/^https?:\/\//.test(h)) h = `https://${h}`;
  return h;
}

function normalizeRepo(host, repo) {
  const r = String(repo || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*(?:\/[a-z0-9]+(?:[._-][a-z0-9]+)*)*$/.test(r)) {
    throw new RegistryError(`"${repo}" is not a valid repository name. Use lowercase letters, digits, dots, dashes and slashes, for example "yourname/catalog".`);
  }
  if (/registry-1\.docker\.io$/.test(host) && !r.includes('/')) return `library/${r}`;
  return r;
}

function parseChallenge(header) {
  if (!header) return null;
  const m = /^(\w+)\s+(.*)$/.exec(header.trim());
  if (!m) return null;
  const params = {};
  const re = /(\w+)="([^"]*)"/g;
  let x;
  while ((x = re.exec(m[2]))) params[x[1]] = x[2];
  return { scheme: m[1].toLowerCase(), params };
}

function rawRequest(urlString, { method = 'GET', headers = {}, body, timeoutMs = 120000 } = {}) {
  const url = new URL(urlString);
  const lib = url.protocol === 'http:' ? http : https;
  return new Promise((resolve, reject) => {
    const req = lib.request(url, { method, headers }, (res) => resolve(res));
    req.setTimeout(timeoutMs, () => req.destroy(new RegistryError(`The registry did not answer within ${Math.round(timeoutMs / 1000)} seconds.`)));
    req.on('error', reject);
    if (body == null) req.end();
    else if (Buffer.isBuffer(body) || typeof body === 'string') req.end(body);
    else body.on('error', (e) => req.destroy(e)).pipe(req);
  });
}

async function readAll(res, limit = 32 * 1024 * 1024) {
  const parts = [];
  let n = 0;
  for await (const c of res) {
    n += c.length;
    if (n > limit) throw new RegistryError('The registry response was larger than expected.');
    parts.push(c);
  }
  return Buffer.concat(parts);
}

class RegistryClient {
  constructor({ host, username, password, timeoutMs } = {}) {
    this.base = normalizeHost(host);
    this.username = username || '';
    this.password = password || '';
    this.timeoutMs = timeoutMs || 120000;
    this.tokens = new Map();
  }

  repo(name) { return normalizeRepo(this.base, name); }

  basicAuth() {
    if (!this.username && !this.password) return null;
    return `Basic ${Buffer.from(`${this.username}:${this.password}`).toString('base64')}`;
  }

  async fetchToken(challenge, scope) {
    if (challenge.scheme === 'basic') return { header: this.basicAuth() };
    const { realm, service } = challenge.params;
    if (!realm) throw new RegistryError('The registry asked for sign-in but did not say where.');
    const u = new URL(realm);
    if (service) u.searchParams.set('service', service);
    if (scope) u.searchParams.set('scope', scope);
    const headers = { 'User-Agent': 'lockbox-store' };
    const basic = this.basicAuth();
    if (basic) headers.Authorization = basic;
    const res = await rawRequest(u.toString(), { headers, timeoutMs: this.timeoutMs });
    const body = await readAll(res, 1024 * 1024);
    if (res.statusCode === 401 || res.statusCode === 403) {
      throw new RegistryError('The registry refused the sign-in. Check the username and access token.', res.statusCode);
    }
    if (res.statusCode >= 300) throw new RegistryError(`Sign-in failed with HTTP ${res.statusCode}.`, res.statusCode);
    const json = JSON.parse(body.toString('utf8'));
    const token = json.token || json.access_token;
    if (!token) throw new RegistryError('The registry sign-in returned no token.');
    return { header: `Bearer ${token}` };
  }

  // Sends a request, answering one auth challenge. `makeBody` is called per attempt.
  async request(method, pathOrUrl, { scope, headers = {}, makeBody, okStatus, followRedirects = false } = {}) {
    let url = /^https?:/.test(pathOrUrl) ? pathOrUrl : `${this.base}${pathOrUrl}`;
    const key = scope || '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const h = { 'User-Agent': 'lockbox-store', ...headers };
      const auth = this.tokens.get(key);
      if (auth && new URL(url).origin === new URL(this.base).origin) h.Authorization = auth;
      let res = await rawRequest(url, { method, headers: h, body: makeBody ? makeBody() : undefined, timeoutMs: this.timeoutMs });
      let hops = 0;
      while (followRedirects && [301, 302, 303, 307, 308].includes(res.statusCode) && hops < 5) {
        res.resume();
        const next = new URL(res.headers.location, url).toString();
        const nh = { 'User-Agent': 'lockbox-store' };
        if (new URL(next).origin === new URL(this.base).origin && auth) nh.Authorization = auth;
        url = next;
        res = await rawRequest(url, { method: 'GET', headers: nh, timeoutMs: this.timeoutMs });
        hops += 1;
      }
      if (res.statusCode === 401 && attempt === 0) {
        res.resume();
        const ch = parseChallenge(res.headers['www-authenticate']);
        if (!ch) throw new RegistryError('The registry needs sign-in but gave no challenge.', 401);
        const t = await this.fetchToken(ch, scope);
        if (!t.header) throw new RegistryError('This registry needs a username and access token.', 401);
        this.tokens.set(key, t.header);
        continue;
      }
      if (okStatus && !okStatus.includes(res.statusCode)) {
        const body = await readAll(res, 1024 * 1024).catch(() => Buffer.alloc(0));
        let detail = '';
        try { const j = JSON.parse(body.toString('utf8')); detail = j.errors?.map((e) => e.message || e.code).join('; ') || ''; } catch { detail = body.toString('utf8').slice(0, 200); }
        const what = res.statusCode === 404 ? 'not found' : res.statusCode === 401 || res.statusCode === 403 ? 'access denied' : `HTTP ${res.statusCode}`;
        throw new RegistryError(`${method} ${new URL(url).pathname}: ${what}${detail ? ` (${detail})` : ''}`, res.statusCode, detail);
      }
      return res;
    }
    throw new RegistryError('The registry kept asking for sign-in.', 401);
  }

  scope(repo, push) { return `repository:${repo}:${push ? 'pull,push' : 'pull'}`; }

  async getManifest(repoName, reference) {
    const repo = this.repo(repoName);
    const res = await this.request('GET', `/v2/${repo}/manifests/${encodeURIComponent(reference)}`, {
      scope: this.scope(repo, false),
      headers: { Accept: [MT.ociManifest, MT.dockerManifest, MT.ociIndex, MT.dockerList].join(', ') },
      okStatus: [200, 404],
    });
    if (res.statusCode === 404) { res.resume(); return null; }
    const body = await readAll(res, 4 * 1024 * 1024);
    const manifest = JSON.parse(body.toString('utf8'));
    const digest = `sha256:${crypto.createHash('sha256').update(body).digest('hex')}`;
    if (manifest.manifests && !manifest.layers) {
      const pick = manifest.manifests[0];
      if (!pick) throw new RegistryError('The manifest list is empty.');
      return this.getManifest(repoName, pick.digest);
    }
    return { manifest, digest };
  }

  // Every tag in a repository, following the Link header for further pages.
  async listTags(repoName, maxPages = 50) {
    const repo = this.repo(repoName);
    const tags = [];
    let next = `/v2/${repo}/tags/list?n=1000`;
    for (let page = 0; next && page < maxPages; page++) {
      const res = await this.request('GET', next, { scope: this.scope(repo, false), okStatus: [200, 404] });
      if (res.statusCode === 404) { res.resume(); return tags; }
      const link = String(res.headers.link || '');
      const body = JSON.parse((await readAll(res, 16 * 1024 * 1024)).toString('utf8'));
      tags.push(...(body.tags || []));
      const m = /<([^>]+)>;\s*rel="next"/.exec(link);
      next = m ? m[1] : null;
    }
    return tags;
  }

  async putManifest(repoName, reference, manifest) {
    const repo = this.repo(repoName);
    const body = Buffer.from(JSON.stringify(manifest));
    const res = await this.request('PUT', `/v2/${repo}/manifests/${encodeURIComponent(reference)}`, {
      scope: this.scope(repo, true),
      headers: { 'Content-Type': manifest.mediaType || MT.ociManifest, 'Content-Length': body.length },
      makeBody: () => body,
      okStatus: [200, 201, 202],
    });
    res.resume();
    return `sha256:${crypto.createHash('sha256').update(body).digest('hex')}`;
  }

  async blobExists(repoName, digest) {
    const repo = this.repo(repoName);
    const res = await this.request('HEAD', `/v2/${repo}/blobs/${digest}`, { scope: this.scope(repo, true), okStatus: [200, 404], followRedirects: true });
    res.resume();
    return res.statusCode === 200;
  }

  // source: { buffer } or { makeStream: () => Readable }. size and digest are required.
  async uploadBlob(repoName, { digest, size, buffer, makeStream, onProgress }) {
    const repo = this.repo(repoName);
    if (await this.blobExists(repoName, digest)) { if (onProgress) onProgress(size, size); return { skipped: true }; }
    const start = await this.request('POST', `/v2/${repo}/blobs/uploads/`, {
      scope: this.scope(repo, true), headers: { 'Content-Length': 0 }, okStatus: [202],
    });
    start.resume();
    let location = new URL(start.headers.location, this.base).toString();
    const withDigest = (loc) => { const u = new URL(loc); u.searchParams.set('digest', digest); return u.toString(); };
    if (buffer) {
      const res = await this.request('PUT', withDigest(location), {
        scope: this.scope(repo, true),
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': buffer.length },
        makeBody: () => buffer, okStatus: [201],
      });
      res.resume();
      if (onProgress) onProgress(size, size);
      return { skipped: false };
    }
    let sent = 0;
    const patch = await this.request('PATCH', location, {
      scope: this.scope(repo, true),
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': size },
      makeBody: () => {
        sent = 0;
        const s = makeStream();
        s.on('data', (c) => { sent += c.length; if (onProgress) onProgress(sent, size); });
        return s;
      },
      okStatus: [202, 204],
    });
    patch.resume();
    if (patch.headers.location) location = new URL(patch.headers.location, this.base).toString();
    const done = await this.request('PUT', withDigest(location), {
      scope: this.scope(repo, true), headers: { 'Content-Length': 0 }, okStatus: [201],
    });
    done.resume();
    return { skipped: false };
  }

  async getBlobStream(repoName, digest) {
    const repo = this.repo(repoName);
    return this.request('GET', `/v2/${repo}/blobs/${digest}`, { scope: this.scope(repo, false), okStatus: [200], followRedirects: true });
  }
}

async function sha256File(filePath) {
  const h = crypto.createHash('sha256');
  let size = 0;
  for await (const c of fs.createReadStream(filePath)) { h.update(c); size += c.length; }
  return { digest: `sha256:${h.digest('hex')}`, size };
}

async function sha256Stream(stream) {
  const h = crypto.createHash('sha256');
  let size = 0;
  for await (const c of stream) { h.update(c); size += c.length; }
  return { digest: `sha256:${h.digest('hex')}`, size };
}

module.exports = { RegistryClient, RegistryError, MT, normalizeHost, normalizeRepo, parseChallenge, sha256File, sha256Stream, readAll, Readable };
