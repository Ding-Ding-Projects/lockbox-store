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

const CATALOG_TAG = 'catalog';
const LAYER_FILE = 'lockbox.bin';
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
    successCodes: (Array.isArray(meta.successCodes) ? meta.successCodes : String(meta.successCodes ?? '0 3010').split(/[\s,]+/))
      .map(Number).filter(Number.isInteger),
  };
}

// The registry layer is an uncompressed tar holding one file, so any registry
// that stores ordinary images will also store a Lockbox package.
function layerStream(encPath, encSize) {
  async function* gen() {
    yield entryHeaders(LAYER_FILE, encSize, '0', 0);
    for await (const c of fs.createReadStream(encPath, { highWaterMark: 1024 * 1024 })) yield c;
    yield padding(encSize);
    yield Buffer.alloc(BLOCK * 2, 0);
  }
  return Readable.from(gen());
}

function layerBuffer(enc) {
  return Buffer.concat([entryHeaders(LAYER_FILE, enc.length, '0', 0), enc, padding(enc.length), Buffer.alloc(BLOCK * 2, 0)]);
}

function digestOf(buf) { return `sha256:${crypto.createHash('sha256').update(buf).digest('hex')}`; }

async function uploadImage(client, repo, tag, kind, layer) {
  const config = Buffer.from(JSON.stringify({
    architecture: 'amd64',
    os: 'linux',
    config: { Labels: { 'dev.lockbox.format': '1', 'dev.lockbox.kind': kind } },
    rootfs: { type: 'layers', diff_ids: [layer.digest] },
    history: [{ created_by: 'Lockbox Store (encrypted payload)' }],
  }));
  const configDigest = digestOf(config);
  await client.uploadBlob(repo, { digest: configDigest, size: config.length, buffer: config });
  await client.uploadBlob(repo, layer);
  const manifest = {
    schemaVersion: 2,
    mediaType: MT.ociManifest,
    config: { mediaType: MT.ociConfig, digest: configDigest, size: config.length },
    layers: [{ mediaType: MT.ociLayerTar, digest: layer.digest, size: layer.size }],
    annotations: { 'dev.lockbox.kind': kind },
  };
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

function emptyCatalog(name) {
  return { format: 1, name: name || 'Lockbox catalog', updatedAt: new Date().toISOString(), packages: [] };
}

async function readCatalog(client, repo, password) {
  const found = await client.getManifest(repo, CATALOG_TAG);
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

async function writeCatalog(client, repo, password, catalog) {
  const next = { ...catalog, updatedAt: new Date().toISOString() };
  const enc = await encryptBuffer(password, Buffer.from(JSON.stringify(next), 'utf8'));
  const buf = layerBuffer(enc);
  await uploadImage(client, repo, CATALOG_TAG, 'catalog', { digest: digestOf(buf), size: buf.length, buffer: buf });
  return next;
}

async function publishPackage({ client, repo, password, sourceDir, meta, catalogName, onProgress = () => {}, tmpDir = os.tmpdir() }) {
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
    const layerSize = BLOCK + encSize + padding(encSize).length + BLOCK * 2;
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
    onProgress({ stage: 'catalog' });
    const entry = {
      ...clean, createdAt, tag, layerDigest, size: layerSize, payloadSize: packed.totalBytes,
      fileCount: packed.entries.filter((e) => e.type === '0').length, commandInPackage: hasFile,
    };
    const prior = existing.packages.find((p) => p.id === clean.id);
    if (prior) entry.history = [{ version: prior.version, tag: prior.tag, createdAt: prior.createdAt }, ...(prior.history || [])].slice(0, 20);
    const packages = existing.packages.filter((p) => p.id !== clean.id).concat(entry).sort((a, b) => a.name.localeCompare(b.name));
    const catalog = await writeCatalog(client, repo, password, { ...existing, name: catalogName || existing.name, packages });
    onProgress({ stage: 'done' });
    return { entry, catalog };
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

async function downloadPackage({ client, repo, password, entry, destDir, onProgress = () => {} }) {
  const found = await client.getManifest(repo, entry.tag);
  if (!found) throw new Error(`The package data for ${entry.name} ${entry.version} is missing from the registry.`);
  const layer = found.manifest.layers?.[0];
  if (!layer || layer.digest !== entry.layerDigest) throw new Error('The package in the registry does not match the catalog. It may have been replaced.');
  const res = await client.getBlobStream(repo, layer.digest);
  const total = Number(res.headers['content-length']) || layer.size;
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
  return { filesDir: path.join(destDir, FILES_PREFIX.slice(0, -1)), files, manifest: inner };
}

async function installPackage({ client, repo, password, entry, workRoot = path.join(os.tmpdir(), 'lockbox-install'), keepFiles = false, onProgress = () => {}, runner = runInstaller }) {
  const destDir = path.join(workRoot, `${entry.id}-${crypto.randomBytes(4).toString('hex')}`);
  const started = Date.now();
  try {
    onProgress({ stage: 'download', done: 0, total: entry.size });
    const pkg = await downloadPackage({ client, repo, password, entry, destDir, onProgress });
    onProgress({ stage: 'run', command: `${entry.command} ${entry.args}`.trim() });
    const result = await runner({
      filesDir: pkg.filesDir, command: pkg.manifest.command, args: pkg.manifest.args,
      requiresAdmin: pkg.manifest.requiresAdmin, successCodes: pkg.manifest.successCodes,
      onOutput: (text) => onProgress({ stage: 'output', text }),
    });
    return { ...result, totalMs: Date.now() - started, keptAt: keepFiles ? destDir : null };
  } finally {
    onProgress({ stage: 'cleanup' });
    if (!keepFiles) await fsp.rm(destDir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = {
  publishPackage, removePackage, readCatalog, writeCatalog, downloadPackage, installPackage,
  validateMeta, emptyCatalog, WrongPasswordError, CATALOG_TAG,
};
