'use strict';
// Choosing where the profile folder and the save folder live.
// Validation never changes anything. Copies are verified byte for byte before a folder is
// switched, a failed copy removes only what it made and leaves the old folder live, and the old
// folder is never deleted here: removing it is offered to the person as its own step.
// The profile folder is moved at the next start, before Chromium opens any file in it, so no
// locked file can leave a half-moved profile. A small pointer file in the default folder says
// which folder is live.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const lg = require('./local-git');

const POINTER = 'profile-location.json';
// Never copied: they belong to one running copy of the app, not to the data.
const SKIP = new Set([POINTER, 'lockfile', 'SingletonLock', 'SingletonCookie', 'SingletonSocket']);

class FolderError extends Error {
  constructor(code, reason) { super(reason); this.code = code; }
}

const norm = (p) => path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
const inside = (child, parent) => { const c = norm(child); const p = norm(parent); return c === p || c.startsWith(`${p}${path.sep}`) || c.startsWith(`${p}/`); };

// The nearest folder that already exists on the way up to the target.
async function existingAncestor(target) {
  let cur = path.resolve(target);
  for (;;) {
    try { const st = await fsp.stat(cur); return { dir: cur, isDir: st.isDirectory(), self: cur === path.resolve(target) }; } catch { /* keep climbing */ }
    const up = path.dirname(cur);
    if (up === cur) return null;
    cur = up;
  }
}

async function defaultProbe(dir) {
  const f = path.join(dir, `.lockbox-write-check-${process.pid}-${Date.now()}`);
  await fsp.writeFile(f, 'ok');
  await fsp.rm(f, { force: true });
}

async function defaultFree(dir) {
  try { const s = await fsp.statfs(dir); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; }
}

/**
 * Checks a chosen folder. Returns { ok: true, folder } or { ok: false, code, reason }.
 * mode: 'move' and 'copy' need an empty or new folder; 'fresh' may use a folder as it is.
 */
async function validateTarget({ target, other = '', installDir = '', systemDirs = [], needBytes = 0, mode = 'fresh', probe = defaultProbe, freeBytes = defaultFree } = {}) {
  const fail = (code, reason) => ({ ok: false, code, reason });
  const t = String(target || '').trim();
  if (!t) return fail('EMPTY', 'Choose a folder first.');
  if (!path.isAbsolute(t) || /^[\\/][^\\/]/.test(t) && process.platform === 'win32') return fail('RELATIVE', 'Choose a full folder path, starting with a drive letter.');
  const folder = path.resolve(t);
  if (installDir && (inside(folder, installDir) || inside(installDir, folder))) return fail('INSTALL', 'That folder is inside the app\'s install folder, which is replaced on every update. Choose a folder outside it.');
  for (const s of systemDirs.filter(Boolean)) if (inside(folder, s)) return fail('SYSTEM', `That folder is inside a system folder (${s}). Choose one of your own folders.`);
  if (path.parse(folder).root.toLowerCase() === `${folder.toLowerCase()}${path.sep}` || norm(folder) === norm(path.parse(folder).root)) return fail('SYSTEM', 'That is the top of a drive. Choose or make a folder on it instead.');
  if (other) {
    if (norm(folder) === norm(other)) return fail('SAME', 'That is already the other data folder. The profile folder and the save folder must be different.');
    if (inside(folder, other) || inside(other, folder)) return fail('NESTED', 'One data folder cannot sit inside the other. Choose a folder beside it instead.');
  }
  const anc = await existingAncestor(folder);
  if (!anc) return fail('MISSING', 'That drive or folder does not exist.');
  if (!anc.isDir) return fail('NOT_FOLDER', `${anc.dir} is a file, not a folder.`);
  if (anc.self && mode !== 'fresh') {
    const names = (await fsp.readdir(folder)).filter((n) => !SKIP.has(n));
    if (names.length) return fail('NOT_EMPTY', 'That folder already holds files. Choose an empty or new folder, or choose to start fresh and use what is there.');
  }
  try { await probe(anc.dir); } catch (err) { return fail('UNWRITABLE', `This app cannot write to ${anc.dir}${err.code ? ` (${err.code})` : ''}.`); }
  const free = await freeBytes(anc.dir);
  if (needBytes > 0 && free < needBytes * 1.1) return fail('SPACE', `That drive has ${fmtBytes(free)} free and the data needs ${fmtBytes(needBytes)}.`);
  return { ok: true, folder };
}

function fmtBytes(n) {
  if (!Number.isFinite(n)) return 'unknown space';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}

// Every file under dir (relative paths), with sizes. Pointer and lock files are left out.
function listSync(dir) {
  const out = [];
  const walk = (rel) => {
    let items;
    try { items = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch (err) { if (err.code === 'ENOENT') return; throw err; }
    for (const d of items) {
      const r = rel ? path.join(rel, d.name) : d.name;
      if (!rel && SKIP.has(d.name)) continue;
      if (d.isDirectory()) walk(r);
      else if (d.isFile()) out.push({ rel: r, size: fs.statSync(path.join(dir, r)).size });
    }
  };
  walk('');
  return out;
}

const sha256File = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
async function sha256FileAsync(p) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(p).on('data', (c) => h.update(c)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

function sizeOf(dir) { return listSync(dir).reduce((n, f) => n + f.size, 0); }

function removeMade(to, made, createdRoot) {
  for (const rel of [...made].reverse()) fs.rmSync(path.join(to, rel), { force: true });
  // Then the folders the copy created, deepest first, only if empty.
  const dirs = [...new Set(made.map((r) => path.dirname(r)).filter((d) => d !== '.'))].sort((a, b) => b.length - a.length);
  for (const d of dirs) { try { fs.rmdirSync(path.join(to, d)); } catch { /* not empty or gone */ } }
  if (createdRoot) { try { fs.rmdirSync(to); } catch { /* not empty */ } }
}

/** Copies every file and checks each copy's hash. Used at start, before anything is open. */
function copyVerifiedSync(from, to, { copyFile = fs.copyFileSync } = {}) {
  const files = listSync(from);
  const createdRoot = !fs.existsSync(to);
  const made = [];
  let bytes = 0;
  try {
    fs.mkdirSync(to, { recursive: true });
    for (const f of files) {
      const dest = path.join(to, f.rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      copyFile(path.join(from, f.rel), dest);
      made.push(f.rel);
      if (sha256File(path.join(from, f.rel)) !== sha256File(dest)) throw new Error(`${f.rel} did not copy exactly.`);
      bytes += f.size;
    }
    return { ok: true, total: files.length, copied: files.length, bytes };
  } catch (err) {
    const copied = made.length - (err.message.includes('did not copy exactly') ? 1 : 0);
    removeMade(to, made, createdRoot);
    return { ok: false, total: files.length, copied, bytes, reason: err.message, failedAt: files[made.length]?.rel || files[made.length - 1]?.rel || '' };
  }
}

/** The same copy, in the background, with progress. Used for the save folder. */
async function copyVerified(from, to, { onProgress = () => {}, copyFile = (s, d) => fsp.copyFile(s, d) } = {}) {
  const files = listSync(from);
  const totalBytes = files.reduce((n, f) => n + f.size, 0);
  const createdRoot = !fs.existsSync(to);
  const made = [];
  let bytes = 0;
  try {
    await fsp.mkdir(to, { recursive: true });
    for (const f of files) {
      const dest = path.join(to, f.rel);
      await fsp.mkdir(path.dirname(dest), { recursive: true });
      await copyFile(path.join(from, f.rel), dest);
      made.push(f.rel);
      if (await sha256FileAsync(path.join(from, f.rel)) !== await sha256FileAsync(dest)) throw new Error(`${f.rel} did not copy exactly.`);
      bytes += f.size;
      onProgress({ done: made.length, total: files.length, bytes, totalBytes, file: f.rel });
    }
    return { ok: true, total: files.length, copied: files.length, bytes };
  } catch (err) {
    const copied = made.length - (err.message.includes('did not copy exactly') ? 1 : 0);
    removeMade(to, made, createdRoot);
    return { ok: false, total: files.length, copied, bytes, reason: err.message };
  }
}

// After a copy: the Git history at the new place has the same head and every commit reads.
async function verifyHistory(from, to) {
  const a = path.join(from, '.git');
  const b = path.join(to, '.git');
  if (!fs.existsSync(path.join(a, 'HEAD'))) return { ok: true, commits: 0 };
  const read = (g) => { try { const h = fs.readFileSync(path.join(g, 'HEAD'), 'utf8').trim(); return h.startsWith('ref: ') ? fs.readFileSync(path.join(g, ...h.slice(5).split('/')), 'utf8').trim() : h; } catch { return null; } };
  const ha = read(a); const hb = read(b);
  if (ha !== hb) return { ok: false, reason: 'The history at the new folder does not end at the same change.' };
  let n = 0; let sha = hb;
  try {
    while (sha) {
      const { type, body } = await lg.readObject(b, sha);
      if (type !== 'commit') throw new Error('not a commit');
      const c = lg.parseCommit(sha, body);
      await lg.readTreeEntries(b, c.tree);
      n++; sha = c.parent;
    }
  } catch (err) { return { ok: false, reason: `The history at the new folder could not be read: ${err.message}` }; }
  return { ok: true, commits: n };
}

function readPointer(home) {
  try { return JSON.parse(fs.readFileSync(path.join(home, POINTER), 'utf8')) || {}; } catch { return {}; }
}
function writePointer(home, data) {
  fs.mkdirSync(home, { recursive: true });
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const f = path.join(home, POINTER);
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(clean, null, 2));
  fs.renameSync(`${f}.tmp`, f);
}

// Which folder is live. A chosen folder that cannot be reached is reported, never replaced.
function resolveProfile(home) {
  const p = readPointer(home);
  if (!p.profileFolder || norm(p.profileFolder) === norm(home)) return { folder: home, pointer: p };
  try { if (fs.statSync(p.profileFolder).isDirectory()) return { folder: p.profileFolder, pointer: p }; } catch { /* unreachable */ }
  return { folder: home, unreachable: p.profileFolder, pointer: p };
}

/** Runs a move chosen before the restart. Returns the live folder and the result to show. */
function applyPending(home) {
  const p = readPointer(home);
  if (!p.pending) return { ...resolveProfile(home), lastResult: p.lastResult || null };
  const { from, to, mode } = p.pending;
  const next = { ...p, pending: undefined };
  let lastResult;
  if (mode === 'fresh') {
    try { fs.mkdirSync(to, { recursive: true }); lastResult = { ok: true, mode, to, copied: 0, total: 0 }; next.profileFolder = to; next.oldFolder = from; } catch (err) { lastResult = { ok: false, mode, to, reason: err.message }; }
  } else {
    const r = copyVerifiedSync(from, to);
    lastResult = { ...r, mode, from, to, at: new Date().toISOString() };
    if (r.ok) { next.profileFolder = to; next.oldFolder = from; next.oldKeep = mode === 'copy'; }
  }
  if (norm(next.profileFolder || home) === norm(home)) next.profileFolder = undefined;
  next.lastResult = lastResult;
  writePointer(home, next);
  return { ...resolveProfile(home), lastResult };
}

module.exports = { POINTER, FolderError, validateTarget, copyVerifiedSync, copyVerified, verifyHistory, readPointer, writePointer, resolveProfile, applyPending, listSync, sizeOf, fmtBytes, inside };
