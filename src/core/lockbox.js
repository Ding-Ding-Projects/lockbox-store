'use strict';
// Lockbox catalog operations: publish a package, read and write the catalog,
// download and install a package. Everything stored in the registry is
// encrypted with the catalog password; only opaque tags are visible there.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Transform, Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const { createEncryptStream, createDecryptStream, encryptBuffer, decryptBuffer, WrongPasswordError } = require('./crypto');
const { packDirectory, createExtractStream, entryHeaders, padding, BLOCK } = require('./tar');
const { MT, sha256File, readAll } = require('./registry');
const { runInstaller } = require('./runner');
const cheapLfs = require('./cheap-lfs');

// Older releases stored the catalog under this tag. It is still read, and is
// replaced by an empty "moved" marker the first time the catalog is written.
const CATALOG_TAG = 'catalog';
const TAG_RE = /^p-[0-9a-f]{20}$/;
const LAYER_FILE = 'data'; // neutral name; readers use the size, not the name
const PACKAGE_MANIFEST = 'lockbox-package.json';
const FILES_PREFIX = 'files/';
const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function validateMeta(meta) {
  const errors = [];
  if (!ID_RE.test(meta.id || '')) errors.push('Package ID must be 1 to 64 lowercase letters, digits, dots, dashes or underscores.');
  if (!String(meta.name || '').trim()) errors.push('Package name is required.');
  if (!String(meta.version || '').trim()) errors.push('Version is required.');
  if (!String(meta.command || '').trim()) errors.push('Install command is required.');
  if (errors.length) { const e = new Error(errors.join(' ')); e.code = 'LBX_INVALID'; e.details = errors; throw e; }
  return {
    id: meta.id,
    name: String(meta.name).trim(),
    version: String(meta.version).trim(),
    publisher: String(meta.publisher || '').trim(),
    description: String(meta.description || '').trim(),
    command: String(meta.command).trim(),
    args: String(meta.args || '').trim(),
    requiresAdmin: Boolean(meta.requiresAdmin),
    noLaunch: Boolean(meta.noLaunch),
    successCodes: (Array.isArray(meta.successCodes) ? meta.successCodes : String(meta.successCodes ?? '0 3010').split(/[\s,]+/))
      .map(Number).filter(Number.isInteger),
  };
}

// Layer sizes are rounded up so the registry does not show exact sizes:
// powers of two from 64 KiB to 1 MiB, then steps of an eighth of the next
// power of two (at most 12.5% extra).
function sizeBucket(n) {
  let p = 64 * 1024;
  while (p < n) p *= 2;
  if (p <= 1024 * 1024) return p;
  const step = p / 8;
  return Math.ceil(n / step) * step;
}

// The registry layer is an uncompressed tar: the encrypted file, then a run of
// zeros in a second entry to reach the size bucket. Any registry that stores
// ordinary images also stores a Lockbox package; readers stop after the first entry.
function layerPlan(encSize) {
  const base = BLOCK + encSize + padding(encSize).length;
  const total = sizeBucket(base + BLOCK + BLOCK * 2);
  return { padBytes: total - base - BLOCK - BLOCK * 2, total };
}
function layerSizeFor(encSize) { return layerPlan(encSize).total; }
function layerStream(encPath, encSize) {
  const { padBytes } = layerPlan(encSize);
  async function* gen() {
    yield entryHeaders(LAYER_FILE, encSize, '0', 0);
    for await (const c of fs.createReadStream(encPath, { highWaterMark: 1024 * 1024 })) yield c;
    yield padding(encSize);
    yield entryHeaders('pad', padBytes, '0', 0);
    const zero = Buffer.alloc(Math.min(padBytes, 1024 * 1024) || 0, 0);
    for (let left = padBytes; left > 0; left -= zero.length) yield left >= zero.length ? zero : zero.subarray(0, left);
    yield Buffer.alloc(BLOCK * 2, 0);
  }
  return Readable.from(gen());
}

function layerBuffer(enc) {
  const { padBytes } = layerPlan(enc.length);
  return Buffer.concat([entryHeaders(LAYER_FILE, enc.length, '0', 0), enc, padding(enc.length), entryHeaders('pad', padBytes, '0', 0), Buffer.alloc(padBytes, 0), Buffer.alloc(BLOCK * 2, 0)]);
}

// The catalog's tag is derived from the catalog password and repository, and
// looks exactly like a package tag, so the registry cannot tell which image is
// the catalog. Cached per process because scrypt is deliberately slow.
const tagCache = new Map();
async function catalogTag(repo, password) {
  const key = `${String(repo).toLowerCase()}\0${crypto.createHash('sha256').update(String(password)).digest('hex')}`;
  if (tagCache.has(key)) return tagCache.get(key);
  const bytes = await new Promise((resolve, reject) => crypto.scrypt(String(password).normalize('NFC'), `lockbox-catalog-tag/${String(repo).toLowerCase()}`, 10,
    { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, out) => (err ? reject(err) : resolve(out))));
  const tag = `p-${bytes.toString('hex')}`;
  tagCache.set(key, tag);
  return tag;
}

// Whether the repository already holds Lockbox data (any package-shaped tag,
// or a catalog from an older release), without needing the password.
async function hasLockboxData(client, repo) {
  const tags = await client.listTags(repo).catch(() => []);
  return tags.some((t) => TAG_RE.test(t) || t === CATALOG_TAG);
}

function digestOf(buf) { return `sha256:${crypto.createHash('sha256').update(buf).digest('hex')}`; }

async function uploadImage(client, repo, tag, kind, layer) {
  const config = Buffer.from(JSON.stringify({
    architecture: 'amd64',
    os: 'linux',
    rootfs: { type: 'layers', diff_ids: [layer.digest] },
  }));
  const configDigest = digestOf(config);
  await client.uploadBlob(repo, { digest: configDigest, size: config.length, buffer: config });
  await client.uploadBlob(repo, layer);
  const manifest = {
    schemaVersion: 2,
    mediaType: MT.ociManifest,
    config: { mediaType: MT.ociConfig, digest: configDigest, size: config.length },
    layers: [{ mediaType: MT.ociLayerTar, digest: layer.digest, size: layer.size }],
  };
  void kind; // catalogs and packages are stored identically on purpose
  return client.putManifest(repo, tag, manifest);
}

// Reads the single file out of a layer tar stream and passes it on.
function unwrapLayer() {
  let head = Buffer.alloc(0);
  let remaining = null;
  return new Transform({
    transform(chunk, _e, cb) {
      if (remaining === null) {
        head = Buffer.concat([head, chunk]);
        if (head.length < BLOCK) return cb();
        const size = parseInt(head.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
        if (!Number.isFinite(size)) return cb(new Error('The downloaded package layer is damaged.'));
        remaining = size;
        chunk = head.subarray(BLOCK);
      }
      if (remaining > 0 && chunk.length) {
        const take = chunk.subarray(0, Math.min(remaining, chunk.length));
        remaining -= take.length;
        this.push(take);
      }
      cb();
    },
    flush(cb) { cb(remaining === 0 ? null : new Error('The downloaded package layer ended early.')); },
  });
}

const MAX_HISTORY = 20;
const EDITABLE = ['name', 'publisher', 'description'];
const INSTALL_FIELDS = ['command', 'args', 'requiresAdmin', 'successCodes', 'noLaunch'];

// A history item is the earlier catalog entry itself, without its own history,
// so it can be restored later.
function snapshot(entry) {
  const { history, ...rest } = entry;
  return rest;
}

// The install settings that actually run: catalog edits override what the
// package was published with.
function effectiveInstall(entry) {
  const base = { command: entry.command, args: entry.args, requiresAdmin: entry.requiresAdmin, successCodes: entry.successCodes, noLaunch: Boolean(entry.noLaunch) };
  return { ...base, ...(entry.install || {}) };
}

function emptyCatalog(name) {
  return { format: 1, name: name || 'Lockbox catalog', updatedAt: new Date().toISOString(), packages: [] };
}

function wrongPassword() {
  const e = new WrongPasswordError('No catalog opens with this password. The password is wrong, or this repository\'s catalog was made with a different one.');
  return e;
}

async function readCatalogImage(client, repo, tag, password) {
  const found = await client.getManifest(repo, tag);
  if (!found) return null;
  const layer = found.manifest.layers?.[0];
  if (!layer) throw new Error('The catalog in this repository has no data layer.');
  if (layer.size > 64 * 1024 * 1024) throw new Error('The catalog is larger than allowed.');
  const res = await client.getBlobStream(repo, layer.digest);
  const blob = await readAll(res, 64 * 1024 * 1024);
  if (digestOf(blob) !== layer.digest) throw new Error('The downloaded catalog does not match its digest.');
  const size = parseInt(blob.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
  const plain = await decryptBuffer(password, blob.subarray(BLOCK, BLOCK + size));
  const catalog = JSON.parse(plain.toString('utf8'));
  if (catalog.format !== 1 || !Array.isArray(catalog.packages)) throw new Error('The catalog format is not recognised.');
  return catalog;
}

// Reads the catalog from its password-derived tag, then from the older fixed
// tag. Returns null only for a repository with no Lockbox data at all; data
// that no catalog opens for this password is a wrong-password error.
async function readCatalog(client, repo, password) {
  const hidden = await readCatalogImage(client, repo, await catalogTag(repo, password), password);
  if (hidden) return hidden;
  const legacy = await readCatalogImage(client, repo, CATALOG_TAG, password);
  if (legacy && !legacy.moved) return legacy;
  if (legacy && legacy.moved) throw wrongPassword();
  if (await hasLockboxData(client, repo)) throw wrongPassword();
  return null;
}

async function writeCatalog(client, repo, password, catalog) {
  const { moved, ...rest } = catalog;
  void moved;
  const next = { ...rest, updatedAt: new Date().toISOString() };
  const enc = await encryptBuffer(password, Buffer.from(JSON.stringify(next), 'utf8'));
  const buf = layerBuffer(enc);
  await uploadImage(client, repo, await catalogTag(repo, password), 'catalog', { digest: digestOf(buf), size: buf.length, buffer: buf });
  // Retire a catalog left under the older fixed tag by an earlier release.
  if (await client.getManifest(repo, CATALOG_TAG)) {
    const marker = await encryptBuffer(password, Buffer.from(JSON.stringify({ format: 1, moved: true, packages: [] }), 'utf8'));
    const mb = layerBuffer(marker);
    await uploadImage(client, repo, CATALOG_TAG, 'catalog', { digest: digestOf(mb), size: mb.length, buffer: mb });
  }
  return next;
}

// Assisted creation: writes a new, empty encrypted catalog and reads it back.
// Refuses to overwrite a catalog that is already there.
async function createCatalog({ client, repo, password, name }) {
  if (!password || String(password).length < 12) throw new Error('Choose a catalog password of at least 12 characters.');
  if (await hasLockboxData(client, repo)) {
    const err = new Error('This repository already holds Lockbox data. Unlock its catalog in the Store instead of creating a new one.');
    err.code = 'LBX_EXISTS';
    throw err;
  }
  const written = await writeCatalog(client, repo, password, emptyCatalog(String(name || '').trim().slice(0, 80) || 'Lockbox catalog'));
  const back = await readCatalog(client, repo, password);
  if (!back || back.name !== written.name || back.packages.length !== 0) throw new Error('The new catalog could not be read back.');
  return back;
}

async function publishPackage({ client, repo, password, sourceDir, meta, catalogName, mirror = null, screenshots = [], onProgress = () => {}, tmpDir = os.tmpdir() }) {
  const clean = validateMeta(meta);
  const st = await fsp.stat(sourceDir).catch(() => null);
  if (!st || !st.isDirectory()) throw new Error(`The installer folder was not found: ${sourceDir}`);
  // Read the catalog first so a wrong password fails before a long upload.
  onProgress({ stage: 'catalog-check' });
  const existing = (await readCatalog(client, repo, password)) || emptyCatalog(catalogName);

  const work = await fsp.mkdtemp(path.join(tmpDir, 'lockbox-pub-'));
  const encPath = path.join(work, 'package.lbx');
  try {
    const createdAt = new Date().toISOString();
    const inner = { ...clean, createdAt, format: 1 };
    const packed = await packDirectory(sourceDir, (done, total) => onProgress({ stage: 'pack', done, total }), {
      prefix: FILES_PREFIX,
      extra: [{ name: PACKAGE_MANIFEST, data: JSON.stringify(inner, null, 2) }],
    });
    const resolved = path.resolve(sourceDir, clean.command);
    const hasFile = packed.entries.some((e) => e.type === '0' && path.resolve(e.abs) === resolved);
    onProgress({ stage: 'encrypt' });
    await pipeline(packed.stream, createEncryptStream(password), fs.createWriteStream(encPath));
    const encSize = (await fsp.stat(encPath)).size;
    const layerSize = layerSizeFor(encSize);
    onProgress({ stage: 'digest' });
    const crypt = crypto.createHash('sha256');
    for await (const c of layerStream(encPath, encSize)) crypt.update(c);
    const layerDigest = `sha256:${crypt.digest('hex')}`;
    const tag = `p-${crypto.randomBytes(10).toString('hex')}`;
    onProgress({ stage: 'upload', done: 0, total: layerSize });
    await uploadImage(client, repo, tag, 'package', {
      digest: layerDigest, size: layerSize,
      makeStream: () => layerStream(encPath, encSize),
      onProgress: (done, total) => onProgress({ stage: 'upload', done, total }),
    });
    // Second destination: the same encrypted layer bytes, split into parts.
    let mirrorRecord = null, mirrorError = null;
    if (mirror && mirror.lfs) {
      try {
        mirrorRecord = await cheapLfs.mirrorLayer({
          lfs: mirror.lfs, tag, layerDigest, size: layerSize, partBytes: mirror.partBytes,
          makeStream: () => layerStream(encPath, encSize), onProgress,
        });
      } catch (err) {
        mirrorError = err.message;
      }
    }
    let shots = [];
    if (screenshots.length) { onProgress({ stage: 'screenshots' }); shots = await uploadScreenshots({ client, repo, password, shots: screenshots, lfs: mirror?.lfs || null }); }
    onProgress({ stage: 'catalog' });
    const entry = {
      ...clean, createdAt, tag, layerDigest, size: layerSize, payloadSize: packed.totalBytes,
      fileCount: packed.entries.filter((e) => e.type === '0').length, commandInPackage: hasFile,
    };
    if (mirrorRecord) entry.mirror = mirrorRecord;
    if (shots.length) entry.screenshots = shots;
    const prior = existing.packages.find((p) => p.id === clean.id);
    if (prior) entry.history = [snapshot(prior), ...(prior.history || [])].slice(0, MAX_HISTORY);
    const packages = existing.packages.filter((p) => p.id !== clean.id).concat(entry).sort((a, b) => a.name.localeCompare(b.name));
    const catalog = await writeCatalog(client, repo, password, { ...existing, name: catalogName || existing.name, packages });
    onProgress({ stage: 'done' });
    return { entry, catalog, mirrorError };
  } finally {
    await fsp.rm(work, { recursive: true, force: true });
  }
}

async function removePackage({ client, repo, password, id }) {
  const catalog = await readCatalog(client, repo, password);
  if (!catalog) throw new Error('This repository has no catalog yet.');
  const packages = catalog.packages.filter((p) => p.id !== id);
  if (packages.length === catalog.packages.length) throw new Error(`No package with ID "${id}" is in the catalog.`);
  return writeCatalog(client, repo, password, { ...catalog, packages });
}

async function editPackage({ client, repo, password, id, changes }) {
  const catalog = await readCatalog(client, repo, password);
  if (!catalog) throw new Error('This repository has no catalog yet.');
  const entry = catalog.packages.find((p) => p.id === id);
  if (!entry) throw new Error(`No package with ID "${id}" is in the catalog.`);
  const next = { ...entry };
  for (const k of EDITABLE) if (k in changes) next[k] = String(changes[k] ?? '').trim();
  if (!next.name) throw new Error('Package name is required.');
  const merged = { ...effectiveInstall(entry) };
  for (const k of INSTALL_FIELDS) if (k in changes) merged[k] = changes[k];
  const checked = validateMeta({ id, name: next.name, version: entry.version, ...merged });
  const install = {};
  for (const k of INSTALL_FIELDS) {
    if (JSON.stringify(checked[k]) !== JSON.stringify(entry[k])) install[k] = checked[k];
  }
  if (Object.keys(install).length) next.install = install; else delete next.install;
  next.editedAt = new Date().toISOString();
  const packages = catalog.packages.map((p) => (p.id === id ? next : p)).sort((a, b) => a.name.localeCompare(b.name));
  const written = await writeCatalog(client, repo, password, { ...catalog, packages });
  return { entry: next, catalog: written };
}

async function rollbackPackage({ client, repo, password, id, version, tag }) {
  const catalog = await readCatalog(client, repo, password);
  if (!catalog) throw new Error('This repository has no catalog yet.');
  const entry = catalog.packages.find((p) => p.id === id);
  if (!entry) throw new Error(`No package with ID "${id}" is in the catalog.`);
  const history = entry.history || [];
  const idx = history.findIndex((h) => (tag ? h.tag === tag : h.version === version));
  if (idx < 0) throw new Error(`Version ${version || tag} is not in the history of ${entry.name}.`);
  const target = history[idx];
  if (!target.layerDigest || !target.size) throw new Error(`Version ${target.version} was published by an older release without the details needed to restore it. Publish it again instead.`);
  const rest = history.filter((_, i) => i !== idx);
  const restored = { ...target, history: [snapshot(entry), ...rest].slice(0, MAX_HISTORY), restoredAt: new Date().toISOString() };
  const packages = catalog.packages.map((p) => (p.id === id ? restored : p)).sort((a, b) => a.name.localeCompare(b.name));
  const written = await writeCatalog(client, repo, password, { ...catalog, packages });
  return { entry: restored, catalog: written };
}

// Download, verify and decrypt a package into a folder of the user's choice,
// without running anything. Existing files are never overwritten.
async function savePackage({ client, repo, password, entry, destDir, mirror = null, onProgress = () => {} }) {
  await fsp.mkdir(destDir, { recursive: true });
  const stage = path.join(destDir, `.lockbox-${crypto.randomBytes(4).toString('hex')}`);
  try {
    const pkg = await downloadPackage({ client, repo, password, entry, destDir: stage, mirror, onProgress });
    const names = await fsp.readdir(pkg.filesDir).catch(() => []);
    const clash = [];
    for (const n of names) if (await fsp.stat(path.join(destDir, n)).catch(() => null)) clash.push(n);
    if (clash.length) {
      const e = new Error(`These names already exist in ${destDir}: ${clash.slice(0, 5).join(', ')}${clash.length > 5 ? ' and more' : ''}. Choose an empty folder.`);
      e.code = 'LBX_EXISTS';
      throw e;
    }
    for (const n of names) await fsp.rename(path.join(pkg.filesDir, n), path.join(destDir, n));
    onProgress({ stage: 'done' });
    return { destDir, files: names.length, command: effectiveInstall(entry), source: pkg.source };
  } finally {
    await fsp.rm(stage, { recursive: true, force: true }).catch(() => {});
  }
}

// Opens the package layer from the registry. Returns null when the registry
// copy is missing or the registry cannot be reached, so the caller can try the
// second destination; a copy that does not match the catalog is an error.
async function openRegistryLayer(client, repo, entry) {
  let found;
  try { found = await client.getManifest(repo, entry.tag); } catch (err) {
    if (err.status === 401 || err.status === 403) throw err;
    return { missing: err.message };
  }
  if (!found) return { missing: `The package data for ${entry.name} ${entry.version} is missing from the registry.` };
  const layer = found.manifest.layers?.[0];
  if (!layer || layer.digest !== entry.layerDigest) throw new Error('The package in the registry does not match the catalog. It may have been replaced.');
  const res = await client.getBlobStream(repo, layer.digest);
  return { stream: res, total: Number(res.headers['content-length']) || layer.size, digest: layer.digest };
}

async function downloadPackage({ client, repo, password, entry, destDir, mirror = null, onProgress = () => {} }) {
  const canMirror = Boolean(mirror && mirror.lfs && entry.mirror && entry.mirror.layerDigest === entry.layerDigest && entry.mirror.parts?.length);
  let opened = null, source = 'registry';
  if (!(canMirror && mirror.prefer)) opened = await openRegistryLayer(client, repo, entry);
  if (!opened || opened.missing) {
    if (!canMirror) throw new Error(opened?.missing || `The package data for ${entry.name} ${entry.version} is missing from the registry.`);
    opened = { stream: cheapLfs.openMirror({ lfs: mirror.lfs, mirror: entry.mirror }), total: entry.mirror.size, digest: entry.layerDigest };
    source = 'cheaplfs';
    onProgress({ stage: 'source', source });
  }
  const layer = { digest: opened.digest };
  const res = opened.stream;
  const total = opened.total;
  const hash = crypto.createHash('sha256');
  let done = 0;
  const meter = new Transform({
    transform(c, _e, cb) { hash.update(c); done += c.length; onProgress({ stage: 'download', done, total }); cb(null, c); },
  });
  await fsp.mkdir(destDir, { recursive: true });
  const extractor = createExtractStream(destDir);
  await pipeline(res, meter, unwrapLayer(), createDecryptStream(password), extractor);
  const files = await extractor.done;
  if (`sha256:${hash.digest('hex')}` !== layer.digest) throw new Error('The download does not match its digest.');
  const inner = JSON.parse(await fsp.readFile(path.join(destDir, PACKAGE_MANIFEST), 'utf8'));
  if (inner.id !== entry.id || inner.version !== entry.version || inner.command !== entry.command || inner.args !== entry.args) {
    throw new Error('The package contents do not match the catalog entry.');
  }
  return { filesDir: path.join(destDir, FILES_PREFIX.slice(0, -1)), files, manifest: inner, source };
}

async function installPackage({ client, repo, password, entry, mirror = null, workRoot = path.join(os.tmpdir(), 'lockbox-install'), keepFiles = false, onProgress = () => {}, runner = runInstaller }) {
  const destDir = path.join(workRoot, `${entry.id}-${crypto.randomBytes(4).toString('hex')}`);
  const started = Date.now();
  try {
    onProgress({ stage: 'download', done: 0, total: entry.size });
    const pkg = await downloadPackage({ client, repo, password, entry, destDir, mirror, onProgress });
    // Catalog edits (inside the same encrypted catalog) override the published settings.
    const run = { ...{ command: pkg.manifest.command, args: pkg.manifest.args, requiresAdmin: pkg.manifest.requiresAdmin, successCodes: pkg.manifest.successCodes, noLaunch: Boolean(pkg.manifest.noLaunch) }, ...(entry.install || {}) };
    onProgress({ stage: 'run', command: `${run.command} ${run.args}`.trim() });
    const result = await runner({
      filesDir: pkg.filesDir, command: run.command, args: run.args,
      requiresAdmin: run.requiresAdmin, successCodes: run.successCodes, noLaunch: run.noLaunch,
      onOutput: (text) => onProgress({ stage: 'output', text }),
    });
    return { ...result, totalMs: Date.now() - started, keptAt: keepFiles ? destDir : null, source: pkg.source };
  } finally {
    onProgress({ stage: 'cleanup' });
    if (!keepFiles) await fsp.rm(destDir, { recursive: true, force: true }).catch(() => {});
  }
}

// Copies a package's screenshots that are not yet in the second destination, checking each digest.
// Returns the same object when nothing changed.
async function mirrorPackageShots({ client, repo, lfs, p, results }) {
  const shots = p.screenshots || [];
  if (!shots.length || shots.every((s) => shotMirrorUsable(s, lfs))) return p;
  const next = [];
  let copied = 0; let failed = 0;
  for (const s of shots) {
    if (shotMirrorUsable(s, lfs)) { next.push(s); continue; }
    try {
      const blob = await readShotFromRegistry(client, repo, s);
      next.push({ ...s, mirror: await mirrorShotBuffer(lfs, s.tag, blob) }); copied += 1;
    } catch { next.push(s); failed += 1; }
  }
  if (!copied) { if (failed) results.push({ id: p.id, name: p.name, state: 'failed', error: 'Its screenshots could not be copied.' }); return p; }
  results.push({ id: p.id, name: p.name, state: 'copied', parts: 0, shots: copied });
  return { ...p, screenshots: next };
}

// Copies every current package that is not yet in the second destination,
// straight from the registry layer, and records the copies in the catalog.
// Earlier versions kept in history are not copied.
async function mirrorExisting({ client, repo, password, lfs, partBytes, onProgress = () => {} }) {
  const catalog = await readCatalog(client, repo, password);
  if (!catalog) throw new Error('This repository has no catalog yet.');
  const results = [];
  const packages = [];
  for (const p of catalog.packages) {
    const m = p.mirror;
    if (m && m.repository === lfs.repository && m.prefix === lfs.prefix && m.layerDigest === p.layerDigest) {
      const withShots = await mirrorPackageShots({ client, repo, lfs, p, results });
      packages.push(withShots); if (withShots === p) results.push({ id: p.id, name: p.name, state: 'already' }); continue;
    }
    try {
      const opened = await openRegistryLayer(client, repo, p);
      if (opened.missing) throw new Error(opened.missing);
      const hash = crypto.createHash('sha256');
      const tee = new Transform({ transform(c, _e, cb) { hash.update(c); cb(null, c); } });
      opened.stream.pipe(tee);
      const record = await cheapLfs.mirrorLayer({
        lfs, tag: p.tag, layerDigest: p.layerDigest, size: p.size, partBytes,
        makeStream: () => tee, onProgress: (x) => onProgress({ ...x, id: p.id, name: p.name }),
      });
      if (`sha256:${hash.digest('hex')}` !== p.layerDigest) throw new Error('The registry layer does not match the catalog, so it was not recorded.');
      const withShots = await mirrorPackageShots({ client, repo, lfs, p: { ...p, mirror: record }, results: [] });
      packages.push(withShots); results.push({ id: p.id, name: p.name, state: 'copied', parts: record.parts.length, shots: (withShots.screenshots || []).filter((s) => shotMirrorUsable(s, lfs)).length });
    } catch (err) {
      packages.push(p); results.push({ id: p.id, name: p.name, state: 'failed', error: err.message });
    }
  }
  const written = results.some((r) => r.state === 'copied') ? await writeCatalog(client, repo, password, { ...catalog, packages }) : catalog;
  return { catalog: written, results };
}

// ---------- Package screenshots ----------
// Each screenshot is its own encrypted, padded image under a random tag, so
// the registry sees one more package-shaped image and nothing else. The
// catalog entry lists them; the Store loads them only when a package is opened.
const MAX_SHOTS = 8;
const MAX_SHOT_BYTES = 8 * 1024 * 1024;
const SHOT_MIME = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
function sniffImage(buf) {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length > 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}
async function uploadScreenshots({ client, repo, password, shots = [], lfs = null }) {
  if (shots.length > MAX_SHOTS) throw new Error(`A package can have at most ${MAX_SHOTS} screenshots.`);
  const out = [];
  for (const shot of shots) {
    const bytes = Buffer.from(shot.bytes);
    const type = sniffImage(bytes);
    if (!type) throw new Error('Screenshots must be PNG, JPEG or WebP images.');
    if (bytes.length > MAX_SHOT_BYTES) throw new Error('A screenshot is larger than 8 MB. Use a smaller image.');
    const enc = await encryptBuffer(password, bytes);
    const buf = layerBuffer(enc);
    const tag = `p-${crypto.randomBytes(10).toString('hex')}`;
    const digest = digestOf(buf);
    await uploadImage(client, repo, tag, 'shot', { digest, size: buf.length, buffer: buf });
    const rec = { tag, digest, size: buf.length, mime: SHOT_MIME[type], width: shot.width || null, height: shot.height || null, caption: String(shot.caption || '').trim().slice(0, 200) };
    if (lfs) rec.mirror = await mirrorShotBuffer(lfs, tag, buf).catch(() => null);
    out.push(rec);
  }
  return out;
}
// The same encrypted, padded screenshot image, stored as one file in the second destination.
async function mirrorShotBuffer(lfs, tag, buf) {
  const name = `${tag}.001.lbx`;
  const up = await lfs.upload(name, buf);
  return { kind: 'cheaplfs', repository: lfs.repository, prefix: lfs.prefix, name, size: buf.length, sha256: up.sha256 };
}
function shotMirrorUsable(shot, lfs) {
  const m = shot.mirror;
  return Boolean(lfs && m && m.name && m.repository === lfs.repository && m.prefix === lfs.prefix && `sha256:${m.sha256}` === shot.digest);
}
async function readShotFromMirror(lfs, shot) {
  const found = await lfs.find(shot.mirror.name);
  if (!found) throw new Error('This screenshot is missing from the second destination.');
  if (found.asset.size > MAX_SHOT_BYTES * 2) throw new Error('This screenshot is larger than allowed.');
  const blob = await lfs.download(found.asset);
  if (digestOf(blob) !== shot.digest) throw new Error('The screenshot from the second destination does not match its digest.');
  return blob;
}
async function readShotFromRegistry(client, repo, shot) {
  const found = await client.getManifest(repo, shot.tag);
  if (!found) throw new Error('This screenshot is missing from the registry.');
  const layer = found.manifest.layers?.[0];
  if (!layer || layer.digest !== shot.digest) throw new Error('This screenshot does not match the catalog.');
  if (layer.size > MAX_SHOT_BYTES * 2) throw new Error('This screenshot is larger than allowed.');
  const blob = await readAll(await client.getBlobStream(repo, layer.digest), MAX_SHOT_BYTES * 2);
  if (digestOf(blob) !== layer.digest) throw new Error('The downloaded screenshot does not match its digest.');
  return blob;
}
// Reads a screenshot from the registry, or from the second destination when the
// registry copy is missing (or first, when the second destination is preferred).
async function readScreenshot({ client, repo, password, shot, mirror = null }) {
  const lfs = mirror?.lfs;
  const canMirror = shotMirrorUsable(shot, lfs);
  let blob;
  if (canMirror && mirror.prefer) blob = await readShotFromMirror(lfs, shot);
  else {
    try { blob = await readShotFromRegistry(client, repo, shot); } catch (err) {
      if (!canMirror) throw err;
      blob = await readShotFromMirror(lfs, shot);
    }
  }
  const size = parseInt(blob.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
  const bytes = await decryptBuffer(password, blob.subarray(BLOCK, BLOCK + size));
  if (!sniffImage(bytes)) throw new Error('This screenshot is not an image.');
  return bytes;
}
// Replaces a package's screenshot list: keep (in the given order, with
// captions) plus newly uploaded ones. Nothing else in the entry changes.
// order (optional): the final sequence as 'k:<tag>' for a kept shot or 'a:<n>' for the nth added one.
async function setScreenshots({ client, repo, password, id, keep = [], add = [], order = null, lfs = null }) {
  const catalog = await readCatalog(client, repo, password);
  if (!catalog) throw new Error('This repository has no catalog yet.');
  const entry = catalog.packages.find((p) => p.id === id);
  if (!entry) throw new Error(`No package with ID "${id}" is in the catalog.`);
  const have = new Map((entry.screenshots || []).map((s) => [s.tag, s]));
  const kept = keep.filter((k) => have.has(k.tag)).map((k) => ({ ...have.get(k.tag), caption: String(k.caption ?? have.get(k.tag).caption ?? '').trim().slice(0, 200) }));
  if (kept.length + add.length > MAX_SHOTS) throw new Error(`A package can have at most ${MAX_SHOTS} screenshots.`);
  const added = await uploadScreenshots({ client, repo, password, shots: add, lfs });
  let shots = [...kept, ...added];
  if (Array.isArray(order) && order.length === shots.length) {
    const byKey = new Map([...kept.map((k) => [`k:${k.tag}`, k]), ...added.map((a, i) => [`a:${i}`, a])]);
    const sorted = order.map((key) => byKey.get(key)).filter(Boolean);
    if (sorted.length === shots.length && new Set(sorted).size === shots.length) shots = sorted;
  }
  const next = { ...entry, screenshots: shots, editedAt: new Date().toISOString() };
  const packages = catalog.packages.map((p) => (p.id === id ? next : p));
  const written = await writeCatalog(client, repo, password, { ...catalog, packages });
  return { entry: next, catalog: written };
}

// The encrypted catalog for the second destination (a fresh encryption of the same JSON).
async function syncCatalogMirror({ lfs, password, catalog, repo }) {
  const enc = await encryptBuffer(password, Buffer.from(JSON.stringify(catalog), 'utf8'));
  return cheapLfs.mirrorCatalog({ lfs, encrypted: layerBuffer(enc), name: `${await catalogTag(repo, password)}.001.lbx` });
}

async function readCatalogMirror({ lfs, password, repo }) {
  const blob = await cheapLfs.readMirroredCatalog({ lfs, name: `${await catalogTag(repo, password)}.001.lbx` });
  if (!blob) return null;
  const size = parseInt(blob.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
  const catalog = JSON.parse((await decryptBuffer(password, blob.subarray(BLOCK, BLOCK + size))).toString('utf8'));
  if (catalog.format !== 1 || !Array.isArray(catalog.packages)) throw new Error('The catalog format is not recognised.');
  return catalog;
}

module.exports = {
  syncCatalogMirror, readCatalogMirror, mirrorExisting, uploadScreenshots, readScreenshot, setScreenshots, sniffImage, MAX_SHOTS,
  publishPackage, createCatalog, removePackage, editPackage, rollbackPackage, savePackage, readCatalog, writeCatalog, downloadPackage, installPackage,
  validateMeta, emptyCatalog, effectiveInstall, WrongPasswordError, CATALOG_TAG, catalogTag, hasLockboxData, sizeBucket, layerSizeFor,
};
