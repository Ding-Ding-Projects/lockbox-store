'use strict';
// Lockbox web store: a small read-only web page for one encrypted catalog.
// It keeps the catalog password on the server, signs visitors in with a
// passcode, and serves screenshots and verified installer files.
// No dependencies beyond Node.js; the core/ folder is copied from Lockbox Store.
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const lockbox = require('./core/lockbox');
const { RegistryClient } = require('./core/registry');

function loadEnvFile(file) {
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
    }
  } catch { /* no .env: the environment is used as it is */ }
}
loadEnvFile(path.join(__dirname, '.env'));

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const siteDef = JSON.parse(fs.readFileSync(path.join(__dirname, 'site.json'), 'utf8'));
config.title = siteDef.site?.title || config.title || 'Store';
const env = process.env;
const PORT = Number(env.PORT || config.port || 8080);
const HOST = env.HOST || '0.0.0.0';
const missing = ['REGISTRY', 'REPOSITORY', 'CATALOG_PASSWORD', 'STORE_PASSCODE'].filter((k) => !env[k]);
if (missing.length) {
  console.error(`Missing settings: ${missing.join(', ')}. Put them in .env next to server.js (Lockbox Store can write it for you).`);
  process.exit(2);
}
const SESSION_SECRET = env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const CACHE_DIR = env.CACHE_DIR || path.join(os.tmpdir(), 'lockbox-webstore-cache');
const client = new RegistryClient({ host: env.REGISTRY, username: env.PULL_USER || '', password: env.PULL_TOKEN || '' });
const repo = env.REPOSITORY;
const password = env.CATALOG_PASSWORD;

// ---------- sessions ----------
const SESSION_HOURS = 12;
function sign(value) { return crypto.createHmac('sha256', SESSION_SECRET).update(value).digest('base64url'); }
function makeCookie() {
  const exp = String(Date.now() + SESSION_HOURS * 3600e3);
  return `lbx=${exp}.${sign(exp)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_HOURS * 3600}`;
}
function signedIn(req) {
  const m = /(?:^|;\s*)lbx=(\d+)\.([\w-]+)/.exec(req.headers.cookie || '');
  if (!m || Number(m[1]) < Date.now()) return false;
  const want = Buffer.from(sign(m[1]));
  const got = Buffer.from(m[2]);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
const attempts = new Map();
function tooMany(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 60e3);
  attempts.set(ip, list);
  return list.length >= 10;
}
function passcodeOk(given) {
  const a = crypto.createHash('sha256').update(String(given)).digest();
  const b = crypto.createHash('sha256').update(env.STORE_PASSCODE).digest();
  return crypto.timingSafeEqual(a, b);
}

// ---------- catalog, screenshots, files ----------
let cached = null;
async function catalog() {
  if (cached && Date.now() - cached.at < 60e3) return cached.value;
  const value = await lockbox.readCatalog(client, repo, password);
  if (!value) throw new Error('This repository has no catalog yet.');
  cached = { at: Date.now(), value };
  return value;
}
function publicEntry(p) {
  const run = { command: p.command, args: p.args, requiresAdmin: p.requiresAdmin, ...(p.install || {}) };
  return {
    id: p.id, name: p.name, version: p.version, publisher: p.publisher || '', description: p.description || '',
    size: p.size, payloadSize: p.payloadSize, fileCount: p.fileCount, createdAt: p.createdAt, requiresAdmin: Boolean(run.requiresAdmin),
    command: config.showCommands ? `${run.command} ${run.args || ''}`.trim() : undefined,
    shots: config.showScreenshots === false ? [] : (p.screenshots || []).map((s, n) => ({ n, caption: s.caption || '', width: s.width, height: s.height })),
  };
}
const shotCache = new Map();
async function shotBytes(entry, n) {
  const shot = entry.screenshots?.[n];
  if (!shot) return null;
  if (!shotCache.has(shot.digest)) {
    if (shotCache.size > 64) shotCache.delete(shotCache.keys().next().value);
    shotCache.set(shot.digest, lockbox.readScreenshot({ client, repo, password, shot }).catch((err) => { shotCache.delete(shot.digest); throw err; }));
  }
  return { bytes: await shotCache.get(shot.digest), mime: shot.mime || 'image/png' };
}
const unpacking = new Map();
async function packageFiles(entry) {
  const key = entry.layerDigest.replace(/[^a-f0-9]/gi, '').slice(-32);
  const dir = path.join(CACHE_DIR, key);
  const done = path.join(dir, '.ready');
  if (!fs.existsSync(done)) {
    if (!unpacking.has(key)) {
      unpacking.set(key, (async () => {
        await fsp.rm(dir, { recursive: true, force: true });
        const out = await lockbox.downloadPackage({ client, repo, password, entry, destDir: dir });
        await fsp.writeFile(done, out.filesDir);
      })().finally(() => unpacking.delete(key)));
    }
    await unpacking.get(key);
  }
  const root = (await fsp.readFile(done, 'utf8')).trim();
  const files = [];
  async function walk(d) {
    for (const ent of await fsp.readdir(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) await walk(full);
      else files.push({ path: path.relative(root, full).split(path.sep).join('/'), size: (await fsp.stat(full)).size });
    }
  }
  await walk(root);
  return { root, files };
}

// ---------- HTTP ----------
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
function send(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(status, { ...SECURITY, 'Content-Type': type, ...extra });
  res.end(body);
}
const json = (res, status, value) => send(res, status, JSON.stringify(value), 'application/json; charset=utf-8');
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
function servePublic(res, name) {
  const file = path.join(PUBLIC, name);
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file)) return send(res, 404, 'Not found');
  send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
}
function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > limit) { reject(new Error('Too large')); req.destroy(); } });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://store');
  const p = url.pathname;
  try {
    if (p === '/healthz') return json(res, 200, { ok: true, title: config.title });
    if (['/store.css', '/store.js', '/login.js', '/site-render.js'].includes(p)) return servePublic(res, p.slice(1));
    if (p === '/login' && req.method === 'GET') return servePublic(res, 'login.html');
    if (p === '/login' && req.method === 'POST') {
      const ip = req.socket.remoteAddress || '';
      if (tooMany(ip)) return send(res, 429, 'Too many attempts. Wait a minute and try again.');
      attempts.get(ip).push(Date.now());
      const form = new URLSearchParams(await readBody(req));
      if (!passcodeOk(form.get('passcode') || '')) return send(res, 303, '', 'text/plain', { Location: '/login?wrong=1' });
      return send(res, 303, '', 'text/plain', { Location: '/', 'Set-Cookie': makeCookie() });
    }
    if (p === '/logout') return send(res, 303, '', 'text/plain', { Location: '/login', 'Set-Cookie': 'lbx=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    if (p === '/api/config') return json(res, 200, { title: config.title, accent: siteDef.site?.accent, theme: siteDef.site?.theme, allowDownloads: config.allowDownloads !== false, showScreenshots: config.showScreenshots !== false });
    if (!signedIn(req)) {
      if (p.startsWith('/api/')) return json(res, 401, { error: 'Sign in first.' });
      return send(res, 303, '', 'text/plain', { Location: '/login' });
    }
    if (p === '/' || p === '/index.html') return servePublic(res, 'index.html');
    if (p === '/api/site') return json(res, 200, siteDef);
    if (p === '/api/catalog') {
      const c = await catalog();
      return json(res, 200, { name: c.name, updatedAt: c.updatedAt, packages: c.packages.map(publicEntry) });
    }
    let m = /^\/api\/shot\/([a-z0-9._-]+)\/(\d+)$/.exec(p);
    if (m) {
      const entry = (await catalog()).packages.find((x) => x.id === m[1]);
      const got = entry && config.showScreenshots !== false ? await shotBytes(entry, Number(m[2])) : null;
      if (!got) return send(res, 404, 'Not found');
      return send(res, 200, got.bytes, got.mime, { 'Cache-Control': 'private, max-age=3600' });
    }
    m = /^\/api\/files\/([a-z0-9._-]+)$/.exec(p);
    if (m) {
      if (config.allowDownloads === false) return json(res, 403, { error: 'Downloads are turned off for this store.' });
      const entry = (await catalog()).packages.find((x) => x.id === m[1]);
      if (!entry) return json(res, 404, { error: 'No such app.' });
      const { files } = await packageFiles(entry);
      return json(res, 200, { files });
    }
    m = /^\/api\/download\/([a-z0-9._-]+)\/(.+)$/.exec(p);
    if (m) {
      if (config.allowDownloads === false) return send(res, 403, 'Downloads are turned off for this store.');
      const entry = (await catalog()).packages.find((x) => x.id === m[1]);
      if (!entry) return send(res, 404, 'Not found');
      const { root } = await packageFiles(entry);
      const rel = decodeURIComponent(m[2]);
      const file = path.resolve(root, rel);
      if (!file.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found');
      const name = path.basename(file).replace(/[^\w.\- ()]/g, '_');
      res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Content-Disposition': `attachment; filename="${name}"` });
      return fs.createReadStream(file).pipe(res);
    }
    return send(res, 404, 'Not found');
  } catch (err) {
    console.error(`${req.method} ${p}: ${err.message}`);
    if (!res.headersSent) json(res, 502, { error: err.code === 'LBX_WRONG_PASSWORD' ? 'The catalog password in .env does not open this catalog.' : err.message });
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => {
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${PORT}/`);
  console.log(`${config.title} is running on port ${PORT}.`);
  for (const u of lan) console.log(`  Open ${u}`);
  console.log('LOCKBOX-WEBSTORE-READY');
});
