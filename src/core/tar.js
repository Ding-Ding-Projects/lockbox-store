'use strict';
// Minimal streaming tar (ustar + PAX) writer and safe extractor.
// Only regular files and directories are supported; links and devices are refused.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable, Writable } = require('node:stream');

const BLOCK = 512;

function octal(value, width) {
  const s = value.toString(8);
  if (s.length > width - 1) throw new Error('Tar field overflow');
  return s.padStart(width - 1, '0') + '\0';
}

function headerBlock({ name, size, type, mtime, mode }) {
  const b = Buffer.alloc(BLOCK, 0);
  b.write(name, 0, 100, 'utf8');
  b.write(octal(mode, 8), 100, 8, 'ascii');
  b.write(octal(0, 8), 108, 8, 'ascii');
  b.write(octal(0, 8), 116, 8, 'ascii');
  b.write(octal(size, 12), 124, 12, 'ascii');
  b.write(octal(mtime, 12), 136, 12, 'ascii');
  b.fill(0x20, 148, 156);
  b.write(type, 156, 1, 'ascii');
  b.write('ustar\0', 257, 6, 'ascii');
  b.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (let i = 0; i < BLOCK; i += 1) sum += b[i];
  b.write(octal(sum, 7) + ' ', 148, 8, 'ascii');
  return b;
}

function paxRecord(key, value) {
  const body = ` ${key}=${value}\n`;
  let len = Buffer.byteLength(body) + 1;
  while (String(len).length + Buffer.byteLength(body) !== len) len = String(len).length + Buffer.byteLength(body);
  return `${len}${body}`;
}

function padding(size) {
  const r = size % BLOCK;
  return r === 0 ? Buffer.alloc(0) : Buffer.alloc(BLOCK - r, 0);
}

function entryHeaders(name, size, type, mtime) {
  const needsPax = Buffer.byteLength(name) > 99 || /[^\x20-\x7e]/.test(name) || size > 0o77777777777;
  const out = [];
  if (needsPax) {
    const pax = Buffer.from(paxRecord('path', name) + (size > 0o77777777777 ? paxRecord('size', String(size)) : ''), 'utf8');
    out.push(headerBlock({ name: 'PaxHeader', size: pax.length, type: 'x', mtime, mode: 0o644 }), pax, padding(pax.length));
  }
  const shortName = needsPax ? name.replace(/[^\x20-\x7e]/g, '_').slice(-99) : name;
  out.push(headerBlock({ name: shortName, size: size > 0o77777777777 ? 0 : size, type, mtime, mode: type === '5' ? 0o755 : 0o644 }));
  return Buffer.concat(out);
}

async function listTree(root) {
  const entries = [];
  async function walk(dir, rel) {
    const items = await fsp.readdir(dir, { withFileTypes: true });
    items.sort((a, b) => a.name.localeCompare(b.name));
    for (const it of items) {
      const abs = path.join(dir, it.name);
      const r = rel ? `${rel}/${it.name}` : it.name;
      if (it.isSymbolicLink()) throw new Error(`Links are not supported in packages: ${r}`);
      if (it.isDirectory()) {
        entries.push({ rel: `${r}/`, abs, type: '5', size: 0 });
        await walk(abs, r);
      } else if (it.isFile()) {
        const st = await fsp.stat(abs);
        entries.push({ rel: r, abs, type: '0', size: st.size });
      }
    }
  }
  await walk(root, '');
  return entries;
}

// Returns a Readable that produces a tar of `root`, plus the file list.
// options.prefix places the tree under a folder; options.extra adds in-memory files first.
async function packDirectory(root, onProgress, options = {}) {
  const prefix = options.prefix || '';
  const extra = options.extra || [];
  const entries = (await listTree(root)).map((e) => ({ ...e, rel: prefix + e.rel }));
  if (prefix) entries.unshift({ rel: prefix, type: '5', size: 0 });
  const totalBytes = entries.reduce((n, e) => n + e.size, 0);
  let doneBytes = 0;
  async function* gen() {
    for (const x of extra) {
      const data = Buffer.isBuffer(x.data) ? x.data : Buffer.from(x.data, 'utf8');
      yield entryHeaders(x.name, data.length, '0', Math.floor(Date.now() / 1000));
      yield data;
      yield padding(data.length);
    }
    for (const e of entries) {
      const mtime = Math.floor(Date.now() / 1000);
      yield entryHeaders(e.rel, e.size, e.type, mtime);
      if (e.type === '0') {
        let seen = 0;
        for await (const chunk of fs.createReadStream(e.abs, { highWaterMark: 1024 * 1024 })) {
          seen += chunk.length;
          doneBytes += chunk.length;
          if (onProgress) onProgress(doneBytes, totalBytes);
          yield chunk;
        }
        if (seen !== e.size) throw new Error(`File changed while packing: ${e.rel}`);
        yield padding(e.size);
      }
    }
    yield Buffer.alloc(BLOCK * 2, 0);
  }
  return { stream: Readable.from(gen(), { objectMode: false }), entries, totalBytes };
}

function safeTarget(dest, name) {
  const clean = name.replace(/\\/g, '/');
  if (clean.startsWith('/') || /^[a-zA-Z]:/.test(clean) || clean.split('/').some((p) => p === '..')) {
    throw new Error(`Unsafe path in package: ${name}`);
  }
  const target = path.resolve(dest, clean);
  const rel = path.relative(path.resolve(dest), target);
  if (rel.startsWith('..') || path.isAbsolute(rel) || /[<>:"|?*\x00-\x1f]/.test(clean)) {
    throw new Error(`Unsafe path in package: ${name}`);
  }
  return target;
}

function parseOctal(buf) {
  const s = buf.toString('ascii').replace(/\0.*$/, '').trim();
  return s ? parseInt(s, 8) : 0;
}

function parsePax(buf) {
  const out = {};
  let i = 0;
  while (i < buf.length) {
    const sp = buf.indexOf(0x20, i);
    if (sp < 0) break;
    const len = parseInt(buf.subarray(i, sp).toString('ascii'), 10);
    if (!len || i + len > buf.length) break;
    const rec = buf.subarray(sp + 1, i + len - 1).toString('utf8');
    const eq = rec.indexOf('=');
    if (eq > 0) out[rec.slice(0, eq)] = rec.slice(eq + 1);
    i += len;
  }
  return out;
}

// Writable that extracts a tar stream into `dest`. Resolves `done` with the file list.
function createExtractStream(dest) {
  let buf = Buffer.alloc(0);
  let state = 'header';
  let current = null;
  let remaining = 0;
  let pad = 0;
  let pax = null;
  let paxBuf = null;
  let ended = false;
  const files = [];
  let out = null;

  async function openFile(name) {
    const target = safeTarget(dest, name);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    out = fs.createWriteStream(target);
    files.push(name);
  }

  async function writeOut(data) {
    if (!out) return;
    if (!out.write(data)) await new Promise((r) => out.once('drain', r));
  }

  async function closeOut() {
    if (!out) return;
    const o = out;
    out = null;
    await new Promise((res, rej) => { o.end((err) => (err ? rej(err) : res())); });
  }

  async function step() {
    for (;;) {
      if (ended) { buf = Buffer.alloc(0); return; }
      if (state === 'header') {
        if (buf.length < BLOCK) return;
        const h = buf.subarray(0, BLOCK);
        buf = buf.subarray(BLOCK);
        if (h.every((x) => x === 0)) { ended = true; continue; }
        let sum = 0;
        for (let i = 0; i < BLOCK; i += 1) sum += i >= 148 && i < 156 ? 0x20 : h[i];
        if (sum !== parseOctal(h.subarray(148, 156))) throw new Error('The package archive is damaged (bad header checksum).');
        const type = String.fromCharCode(h[156] || 0x30);
        let name = h.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
        const prefix = h.subarray(345, 500).toString('utf8').replace(/\0.*$/s, '');
        if (prefix) name = `${prefix}/${name}`;
        let size = parseOctal(h.subarray(124, 136));
        if (pax) { if (pax.path) name = pax.path; if (pax.size) size = Number(pax.size); pax = null; }
        remaining = size;
        pad = size % BLOCK ? BLOCK - (size % BLOCK) : 0;
        if (type === 'x') { current = { kind: 'pax' }; paxBuf = []; }
        else if (type === 'g') { current = { kind: 'skip' }; }
        else if (type === '5') {
          await fsp.mkdir(safeTarget(dest, name), { recursive: true });
          current = { kind: 'skip' };
        } else if (type === '0' || type === '\0' || type === '7') {
          await openFile(name);
          current = { kind: 'file' };
        } else {
          throw new Error(`Unsupported entry type "${type}" in package: ${name}`);
        }
        state = 'body';
      } else if (state === 'body') {
        if (remaining > 0) {
          if (!buf.length) return;
          const take = buf.subarray(0, Math.min(remaining, buf.length));
          buf = buf.subarray(take.length);
          remaining -= take.length;
          if (current.kind === 'file') await writeOut(take);
          else if (current.kind === 'pax') paxBuf.push(Buffer.from(take));
          if (remaining > 0) return;
        }
        if (current.kind === 'file') await closeOut();
        if (current.kind === 'pax') pax = parsePax(Buffer.concat(paxBuf));
        state = 'pad';
      } else if (state === 'pad') {
        if (buf.length < pad) { pad -= buf.length; buf = Buffer.alloc(0); return; }
        buf = buf.subarray(pad);
        pad = 0;
        state = 'header';
      }
    }
  }

  let resolveDone;
  let rejectDone;
  const done = new Promise((res, rej) => { resolveDone = res; rejectDone = rej; });
  const w = new Writable({
    write(chunk, _e, cb) {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      step().then(() => cb(), (err) => { rejectDone(err); cb(err); });
    },
    final(cb) {
      step().then(async () => {
        await closeOut();
        if (!ended && (state !== 'header' || buf.length)) throw new Error('The package archive ended early.');
        resolveDone(files);
        cb();
      }).catch((err) => { rejectDone(err); cb(err); });
    },
  });
  w.done = done;
  return w;
}

module.exports = { entryHeaders, padding, packDirectory, createExtractStream, listTree, safeTarget, BLOCK };
