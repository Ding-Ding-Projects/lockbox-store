'use strict';
// The profile folder (the app's own data folder) is kept as an ordinary local Git repository.
// Settled changes become commits written by local-git, so Git does not need to be installed and
// ordinary Git can still read, log and verify the folder. Only top-level files are tracked:
// caches, locks, logs, Chromium state and every folder stay out through a managed .gitignore.
// Secret files (encrypted by the operating system) are committed locally as they already sit on
// disk, and are left out of anything sent to a remote unless the person includes them by name.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const lg = require('./local-git');

const MARKER = '# Managed by Lockbox Store. Caches, locks, logs and anything rebuildable stay out.';
const GITIGNORE = [
  MARKER,
  '# Every folder is a cache or browser storage that is rebuilt or kept by Chromium itself.',
  '/*/',
  '*.log',
  '*.tmp',
  '*.lock',
  '*-journal',
  '*.pma',
  'lockfile',
  'LOCK',
  'Singleton*',
  'Local State',
  'Preferences',
  'DIPS*',
  'SharedStorage*',
  'Trust Tokens*',
  'TransportSecurity',
  'Network Persistent State',
  'Cookies*',
  '# Remote backup status: rewritten after every send, so it would feed itself.',
  'profile-sync.json',
  'profile-location.json',
  '',
].join('\n');

// Files that hold secrets. They stay out of every remote unless the person includes them.
const SECRET_FILES = ['secrets.bin'];
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const NAME_RE = /^[\w.-]+$/;

const gitDirOf = (dir) => path.join(dir, '.git');

// Patterns above, matched against one top-level file name.
function ignored(name) {
  for (const line of GITIGNORE.split('\n')) {
    const p = line.trim();
    if (!p || p.startsWith('#') || p.endsWith('/')) continue;
    const re = new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    if (re.test(name)) return true;
  }
  return false;
}

async function ensureRepo(dir) {
  await fsp.mkdir(dir, { recursive: true });
  const gitDir = gitDirOf(dir);
  let created = false;
  if (!fs.existsSync(path.join(gitDir, 'HEAD'))) {
    await fsp.mkdir(path.join(gitDir, 'objects'), { recursive: true });
    await fsp.mkdir(path.join(gitDir, 'refs', 'heads'), { recursive: true });
    await fsp.writeFile(path.join(gitDir, 'HEAD'), 'ref: refs/heads/main\n');
    await fsp.writeFile(path.join(gitDir, 'config'), '[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tbare = false\n\tlogallrefupdates = true\n');
    created = true;
  }
  // The managed ignore file is written once and refreshed only while it is still ours.
  const gi = path.join(dir, '.gitignore');
  let current = null;
  try { current = await fsp.readFile(gi, 'utf8'); } catch { /* none yet */ }
  if (current === null || (current.startsWith(MARKER) && current !== GITIGNORE)) await fsp.writeFile(gi, GITIGNORE);
  return { gitDir, created };
}

// The branch HEAD points at. A reused repository may use another branch name.
async function headRef(gitDir) {
  const head = (await fsp.readFile(path.join(gitDir, 'HEAD'), 'utf8')).trim();
  return head.startsWith('ref: ') ? head.slice(5) : null;
}

async function headSha(gitDir) {
  const ref = await headRef(gitDir);
  if (!ref) return (await fsp.readFile(path.join(gitDir, 'HEAD'), 'utf8')).trim();
  try { return (await fsp.readFile(path.join(gitDir, ...ref.split('/')), 'utf8')).trim() || null; } catch { /* maybe packed */ }
  try {
    const packed = await fsp.readFile(path.join(gitDir, 'packed-refs'), 'utf8');
    const line = packed.split('\n').find((l) => l.endsWith(` ${ref}`));
    return line ? line.split(' ')[0] : null;
  } catch { return null; }
}

async function headEntries(gitDir) {
  const sha = await headSha(gitDir);
  if (!sha) return { sha: null, entries: [] };
  const { body } = await lg.readObject(gitDir, sha);
  const c = lg.parseCommit(sha, body);
  return { sha, entries: await lg.readTreeEntries(gitDir, c.tree) };
}

// Top-level files that belong in history, with their stat. Folders never do.
async function trackable(dir) {
  const out = [];
  for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
    if (!d.isFile() || !NAME_RE.test(d.name) || ignored(d.name)) continue;
    const stat = await fsp.stat(path.join(dir, d.name));
    if (stat.size > MAX_FILE_BYTES) continue;
    out.push({ name: d.name, stat });
  }
  return out;
}

/**
 * Records one commit if anything tracked changed since the last one, else returns null.
 * A file written within settleMs is still settling, so the whole snapshot waits for the
 * next safe point rather than catching a half-written file.
 */
async function snapshot(dir, { message, author, settleMs = 0, now = Date.now() } = {}) {
  const { gitDir } = await ensureRepo(dir);
  const files = await trackable(dir);
  if (settleMs > 0 && files.some((f) => now - f.stat.mtimeMs < settleMs)) return null;
  const { entries: before } = await headEntries(gitDir);
  const byName = new Map(before.map((e) => [e.name, e]));
  const ours = new Set(files.map((f) => f.name));
  const next = [];
  const indexEntries = [];
  let changed = false;
  for (const f of files) {
    const sha = await lg.writeBlob(gitDir, await fsp.readFile(path.join(dir, f.name)));
    next.push({ mode: '100644', name: f.name, sha });
    indexEntries.push({ name: f.name, sha, stat: f.stat });
    const old = byName.get(f.name);
    if (!old || old.sha !== sha) changed = true;
  }
  // Entries this app does not manage (another tool's files, sub-folders) are carried forward.
  for (const e of before) {
    if (ours.has(e.name)) continue;
    const managed = NAME_RE.test(e.name) && e.mode !== '40000' && !fs.existsSync(path.join(dir, e.name)) && !ignored(e.name);
    if (managed) { changed = true; continue; } // a file this app tracked was removed
    next.push(e);
    for (const f of await flatten(gitDir, e, '')) {
      let stat = null; try { stat = await fsp.stat(path.join(dir, ...f.name.split('/'))); } catch { /* gone */ }
      indexEntries.push({ ...f, stat });
    }
  }
  if (!changed) return null;
  const ref = (await headRef(gitDir)) || 'refs/heads/main';
  const { sha } = await lg.commitEntries(gitDir, { entries: next, message, author, ref });
  await lg.writeIndex(gitDir, indexEntries);
  return sha;
}

// Every file under a carried entry, with its path, so the index stays complete.
async function flatten(gitDir, e, prefix) {
  const name = prefix + e.name;
  if (e.mode !== '40000') return [{ name, sha: e.sha, mode: e.mode }];
  const out = [];
  for (const c of await lg.readTreeEntries(gitDir, e.sha)) out.push(...(await flatten(gitDir, c, `${name}/`)));
  return out;
}

// Newest first, with the names each commit changed compared with its parent.
async function history(dir, { limit = 50 } = {}) {
  const gitDir = gitDirOf(dir);
  if (!fs.existsSync(path.join(gitDir, 'HEAD'))) return [];
  const out = [];
  let sha = await headSha(gitDir);
  while (sha && out.length < limit) {
    const { body } = await lg.readObject(gitDir, sha);
    const c = lg.parseCommit(sha, body);
    const mine = await lg.readTreeEntries(gitDir, c.tree);
    let parentEntries = [];
    if (c.parent) {
      const p = lg.parseCommit(c.parent, (await lg.readObject(gitDir, c.parent)).body);
      parentEntries = await lg.readTreeEntries(gitDir, p.tree);
    }
    const pm = new Map(parentEntries.map((e) => [e.name, e.sha]));
    const mm = new Map(mine.map((e) => [e.name, e.sha]));
    const changed = [...new Set([...pm.keys(), ...mm.keys()])].filter((n) => pm.get(n) !== mm.get(n)).sort();
    out.push({ sha, time: c.time, author: c.author, message: c.message, changed, files: mine.filter((e) => e.mode !== '40000').map((e) => e.name) });
    sha = c.parent;
  }
  return out;
}

async function fileAt(dir, sha, file) {
  const gitDir = gitDirOf(dir);
  const c = lg.parseCommit(sha, (await lg.readObject(gitDir, sha)).body);
  const e = (await lg.readTreeEntries(gitDir, c.tree)).find((x) => x.name === file && x.mode !== '40000');
  if (!e) throw new Error(`${file} is not in that change.`);
  return (await lg.readObject(gitDir, e.sha)).body;
}

// Puts one file back as it was in an earlier commit, recorded as a new commit.
async function restore(dir, { sha, file, author }) {
  if (!/^[0-9a-f]{40}$/.test(String(sha)) || !NAME_RE.test(String(file))) throw new Error('Choose a change and a file to restore.');
  const bytes = await fileAt(dir, sha, file);
  await fsp.writeFile(path.join(dir, file), bytes);
  return snapshot(dir, { message: `Restore ${file} from ${sha.slice(0, 7)}`, author, settleMs: 0 });
}

const hasSecrets = (dir) => SECRET_FILES.some((f) => fs.existsSync(path.join(dir, f)));

// The latest committed files that may go to a remote: secret files only when included by name.
async function remoteFiles(dir, { includeSecrets = false } = {}) {
  const gitDir = gitDirOf(dir);
  const { entries } = await headEntries(gitDir);
  const out = {};
  for (const e of entries) {
    if (e.mode === '40000') continue;
    if (!includeSecrets && SECRET_FILES.includes(e.name)) continue;
    out[e.name] = (await lg.readObject(gitDir, e.sha)).body;
  }
  return out;
}

module.exports = { ensureRepo, snapshot, history, restore, remoteFiles, hasSecrets, ignored, headSha, GITIGNORE, MARKER, SECRET_FILES };
