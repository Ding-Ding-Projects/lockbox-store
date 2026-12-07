'use strict';
// In-memory registry that follows the Docker Hub flow closely enough to test
// the client: Bearer challenges, a token endpoint, PATCH/PUT uploads, digest
// checks, manifests by tag, and blob downloads that redirect to another origin.

const http = require('node:http');
const crypto = require('node:crypto');

function startFakeRegistry({ user = 'alice', token = 's3cret', publicRead = true } = {}) {
  const blobs = new Map();
  const uploads = new Map();
  const manifests = new Map();
  const stats = { patches: 0, redirects: 0, tokenRequests: 0 };
  let cdn;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const body = await new Promise((r) => { const p = []; req.on('data', (c) => p.push(c)); req.on('end', () => r(Buffer.concat(p))); });
    // Links it hands out use the host name the request came in on, so a container reaching it
    // through host.docker.internal gets links it can follow.
    const hostName = /^[a-z0-9.-]+$/i.test((req.headers.host || '').split(':')[0]) ? req.headers.host.split(':')[0] : '127.0.0.1';
    const base = `http://${hostName}:${server.address().port}`;

    if (url.pathname === '/token') {
      stats.tokenRequests += 1;
      const scope = url.searchParams.get('scope') || '';
      const auth = req.headers.authorization || '';
      const good = auth === `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}`;
      if (auth && !good) { res.writeHead(401); return res.end('{}'); }
      const wantsPush = scope.includes('push');
      if (wantsPush && !good) { res.writeHead(200); return res.end(JSON.stringify({ token: 'anon' })); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ token: good ? 'rw' : 'anon' }));
    }

    const bearer = (req.headers.authorization || '').replace(/^Bearer /, '');
    const isWrite = !['GET', 'HEAD'].includes(req.method);
    if (!bearer || (isWrite && bearer !== 'rw') || (!isWrite && !publicRead && bearer !== 'rw')) {
      res.writeHead(401, { 'WWW-Authenticate': `Bearer realm="${base}/token",service="fake"` });
      return res.end('{"errors":[{"code":"UNAUTHORIZED"}]}');
    }

    let m;
    if (url.pathname === '/v2/_catalog') {
      const repos = [...new Set([...manifests.keys()].map((k) => k.split('@')[0]))].sort();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ repositories: repos }));
    }
    if ((m = /^\/v2\/(.+)\/tags\/list$/.exec(url.pathname))) {
      const tags = [...manifests.keys()].filter((k) => k.startsWith(`${m[1]}@`)).map((k) => k.slice(m[1].length + 1)).filter((t) => !t.startsWith('sha256:')).sort();
      if (!tags.length) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"errors":[{"code":"NAME_UNKNOWN"}]}'); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ name: m[1], tags }));
    }
    if ((m = /^\/v2\/(.+)\/blobs\/uploads\/$/.exec(url.pathname)) && req.method === 'POST') {
      const id = crypto.randomUUID();
      uploads.set(id, []);
      res.writeHead(202, { Location: `/v2/${m[1]}/blobs/uploads/${id}` });
      return res.end();
    }
    if ((m = /^\/v2\/(.+)\/blobs\/uploads\/([\w-]+)$/.exec(url.pathname))) {
      const parts = uploads.get(m[2]);
      if (!parts) { res.writeHead(404); return res.end(); }
      if (req.method === 'DELETE') { uploads.delete(m[2]); res.writeHead(204); return res.end(); }
      if (req.method === 'PATCH') {
        stats.patches += 1;
        parts.push(body);
        res.writeHead(202, { Location: `/v2/${m[1]}/blobs/uploads/${m[2]}` });
        return res.end();
      }
      if (req.method === 'PUT') {
        parts.push(body);
        const data = Buffer.concat(parts);
        const digest = `sha256:${crypto.createHash('sha256').update(data).digest('hex')}`;
        if (digest !== url.searchParams.get('digest')) { res.writeHead(400); return res.end('{"errors":[{"code":"DIGEST_INVALID","message":"digest mismatch"}]}'); }
        blobs.set(digest, data);
        uploads.delete(m[2]);
        res.writeHead(201);
        return res.end();
      }
    }
    if ((m = /^\/v2\/(.+)\/blobs\/(sha256:[0-9a-f]{64})$/.exec(url.pathname))) {
      const data = blobs.get(m[2]);
      if (!data) { res.writeHead(404); return res.end(); }
      if (req.method === 'HEAD') { res.writeHead(200, { 'Content-Length': data.length }); return res.end(); }
      stats.redirects += 1;
      res.writeHead(307, { Location: `http://${hostName}:${cdn.address().port}/blob/${m[2]}` });
      return res.end();
    }
    if ((m = /^\/v2\/(.+)\/manifests\/(.+)$/.exec(url.pathname))) {
      const key = `${m[1]}@${decodeURIComponent(m[2])}`;
      if (req.method === 'PUT') { manifests.set(key, body); res.writeHead(201); return res.end(); }
      const data = manifests.get(key);
      if (!data) { res.writeHead(404); return res.end('{"errors":[{"code":"MANIFEST_UNKNOWN"}]}'); }
      res.writeHead(200, { 'Content-Type': JSON.parse(data).mediaType });
      return res.end(data);
    }
    res.writeHead(404);
    res.end();
  });

  cdn = http.createServer((req, res) => {
    if (req.headers.authorization) { res.writeHead(400); return res.end('auth leaked to cdn'); }
    const data = blobs.get(req.url.replace('/blob/', ''));
    if (!data) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Length': data.length });
    res.end(data);
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => cdn.listen(0, '127.0.0.1', () => resolve({
      host: `http://127.0.0.1:${server.address().port}`,
      user, token, blobs, manifests, stats,
      close: () => new Promise((r) => server.close(() => cdn.close(() => r()))),
    })));
  });
}

module.exports = { startFakeRegistry };
