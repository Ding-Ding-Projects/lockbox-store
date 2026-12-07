'use strict';
// A small, dependency-free writer and reader for a local bare Git repository.
// The app keeps its own append-only history (for example every change of its
// display name) in the application-data folder. Git itself does not need to
// be installed: objects are written in Git's loose-object format, so the
// repository can still be read with ordinary Git tools. Nothing is ever pushed.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const BRANCH = 'refs/heads/main';

function hashObject(type, body) {
  const data = Buffer.concat([Buffer.from(`${type} ${body.length}\0`), body]);
  return { sha: crypto.createHash('sha1').update(data).digest('hex'), data };
}

async function writeObject(gitDir, type, body) {
  const { sha, data } = hashObject(type, body);
  const dir = path.join(gitDir, 'objects', sha.slice(0, 2));
  const file = path.join(dir, sha.slice(2));
  if (!fs.existsSync(file)) {
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, zlib.deflateSync(data));
    await fsp.rename(tmp, file);
  }
  return sha;
}

async function readObject(gitDir, sha) {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`Not an object id: ${sha}`);
  const raw = zlib.inflateSync(await fsp.readFile(path.join(gitDir, 'objects', sha.slice(0, 2), sha.slice(2))));
  const nul = raw.indexOf(0);
  const [type, size] = raw.subarray(0, nul).toString().split(' ');
  const body = raw.subarray(nul + 1);
  if (body.length !== Number(size)) throw new Error(`Object ${sha} is damaged.`);
  return { type, body };
}

async function init(gitDir) {
  await fsp.mkdir(path.join(gitDir, 'objects'), { recursive: true });
  await fsp.mkdir(path.join(gitDir, 'refs', 'heads'), { recursive: true });
  const head = path.join(gitDir, 'HEAD');
  if (!fs.existsSync(head)) await fsp.writeFile(head, `ref: ${BRANCH}\n`);
  const config = path.join(gitDir, 'config');
  if (!fs.existsSync(config)) await fsp.writeFile(config, '[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tbare = true\n');
  return gitDir;
}

async function headCommit(gitDir) {
  try { return (await fsp.readFile(path.join(gitDir, ...BRANCH.split('/')), 'utf8')).trim() || null; } catch { return null; }
}

function signature({ name, email }, when) {
  const off = -when.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  const tz = `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}${String(a % 60).padStart(2, '0')}`;
  return `${name} <${email}> ${Math.floor(when.getTime() / 1000)} ${tz}`;
}

// Records one commit holding exactly the given files (name -> string or Buffer).
// Returns the new commit id. The branch moves only after every object is written.
async function commit(gitDir, { files, message, author, when = new Date() }) {
  await init(gitDir);
  const names = Object.keys(files).sort();
  const entries = [];
  for (const name of names) {
    if (!/^[\w.-]+$/.test(name)) throw new Error(`Unsupported file name: ${name}`);
    const blob = await writeObject(gitDir, 'blob', Buffer.from(files[name]));
    entries.push(Buffer.concat([Buffer.from(`100644 ${name}\0`), Buffer.from(blob, 'hex')]));
  }
  const tree = await writeObject(gitDir, 'tree', Buffer.concat(entries));
  const parent = await headCommit(gitDir);
  const sig = signature(author, when);
  const text = `tree ${tree}\n${parent ? `parent ${parent}\n` : ''}author ${sig}\ncommitter ${sig}\n\n${String(message).trim()}\n`;
  const sha = await writeObject(gitDir, 'commit', Buffer.from(text));
  const ref = path.join(gitDir, ...BRANCH.split('/'));
  const lock = `${ref}.lock`;
  await fsp.writeFile(lock, `${sha}\n`, { flag: 'wx' }).catch(async (err) => {
    if (err.code !== 'EEXIST') throw err;
    // A lock left behind by an interrupted write: the branch still points at the last complete commit.
    await fsp.rm(lock, { force: true });
    await fsp.writeFile(lock, `${sha}\n`, { flag: 'wx' });
  });
  await fsp.rename(lock, ref);
  return sha;
}

function parseCommit(sha, body) {
  const text = body.toString('utf8');
  const split = text.indexOf('\n\n');
  const head = text.slice(0, split).split('\n');
  const get = (k) => head.find((l) => l.startsWith(`${k} `))?.slice(k.length + 1) || '';
  const author = get('author');
  const m = author.match(/^(.*) <(.*)> (\d+) ([+-]\d{4})$/);
  return { sha, tree: get('tree'), parent: get('parent') || null, author: m ? m[1] : author, time: m ? new Date(Number(m[3]) * 1000).toISOString() : '', message: text.slice(split + 2).trim() };
}

async function readTreeFiles(gitDir, treeSha) {
  const { body } = await readObject(gitDir, treeSha);
  const files = {};
  let i = 0;
  while (i < body.length) {
    const sp = body.indexOf(0x20, i);
    const nul = body.indexOf(0, sp);
    const name = body.subarray(sp + 1, nul).toString();
    const blob = body.subarray(nul + 1, nul + 21).toString('hex');
    files[name] = (await readObject(gitDir, blob)).body.toString('utf8');
    i = nul + 21;
  }
  return files;
}

// Newest first, at most `limit` commits, each with the files it recorded.
async function log(gitDir, { limit = 50 } = {}) {
  const out = [];
  let sha = await headCommit(gitDir);
  while (sha && out.length < limit) {
    const { type, body } = await readObject(gitDir, sha);
    if (type !== 'commit') throw new Error(`Object ${sha} is not a commit.`);
    const c = parseCommit(sha, body);
    c.files = await readTreeFiles(gitDir, c.tree);
    out.push(c);
    sha = c.parent;
  }
  return out;
}

module.exports = { init, commit, log, headCommit, readObject, hashObject };
