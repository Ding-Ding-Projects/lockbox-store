'use strict';
// Main-process side of School mode. Watches the shared record so a change made by any app shows up
// here at once, writes it safely, and keeps the unlock answer in Windows Credential Manager. Only
// the record's six fields ever reach the window; the answer and its verifier never leave this file.

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const school = require('./core/school');

const RECORD = 'school-mode-v1.json';
const LOCK = 'school-mode-v1.lock';
const LABEL = '%LOCALAPPDATA%\\DingDing\\SharedPresentation\\school-mode-v1.json';

function sharedDir() {
  const base = process.env.LOCALAPPDATA || path.join(require('node:os').homedir(), 'AppData', 'Local');
  return path.join(base, 'DingDing', 'SharedPresentation');
}

// A file-backed stand-in for Credential Manager, used only by the isolated test and capture runs
// so they never touch the real store.
function createFileVault(file) {
  const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };
  return {
    kind: 'test-file',
    async read(t) { const v = load()[t]; return v ? Buffer.from(v, 'base64') : null; },
    async write(t, b) { const all = load(); all[t] = Buffer.from(b).toString('base64'); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all)); },
    async erase(t) { const all = load(); delete all[t]; fs.writeFileSync(file, JSON.stringify(all)); },
  };
}

function createSchool({ handle, send, dir = sharedDir(), vault, now = () => new Date(), pollMs = 500, onChange = () => {} }) {
  const recordPath = path.join(dir, RECORD);
  const lockPath = path.join(dir, LOCK);
  let state = { status: 'starting', record: null, error: '', lastName: school.SHIPPED_NAME };
  let lastText = null;
  let watcher = null; let nativeWatch = false; let pollTimer = null;
  let failures = 0; let waitUntil = 0;
  let credential = { configured: false, kind: '', generation: '', error: '' };

  function view() {
    const on = state.status === 'ok' ? state.record.enabled : state.status === 'unreadable' || state.status === 'starting';
    return {
      on, // an unreadable record keeps the mode on: it never silently means off
      name: state.record ? state.record.displayName : state.lastName,
      status: state.status,
      error: state.error,
      recordLabel: LABEL,
      nativeWatch,
      polling: Boolean(pollTimer),
      credential: { configured: credential.configured, kind: credential.kind, error: credential.error },
      waitMs: Math.max(0, waitUntil - Date.now()),
      vault: vault.kind,
    };
  }

  function publish() { const v = view(); send('school:changed', v); onChange(v); return v; }

  // Reads the record; missing means off, anything wrong keeps the last good name and stays on.
  function read() {
    let text = null;
    try { text = fs.readFileSync(recordPath, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { if (lastText !== '') { lastText = ''; state = { status: 'missing', record: null, error: '', lastName: state.lastName }; return true; } return false; }
      if (lastText !== '\u0000err') { lastText = '\u0000err'; state = { status: 'unreadable', record: null, error: `The shared record could not be read (${e.code || e.message}).`, lastName: state.lastName }; return true; }
      return false;
    }
    if (text === lastText) return false;
    lastText = text;
    const p = school.parseRecord(text);
    if (p.error) state = { status: 'unreadable', record: null, error: p.error, lastName: state.lastName };
    else state = { status: 'ok', record: p.record, error: '', lastName: p.record.displayName };
    return true;
  }

  function check() { if (read()) publish(); }

  function startWatch() {
    try { watcher?.close(); } catch {}
    watcher = null; nativeWatch = false;
    try {
      watcher = fs.watch(dir, { persistent: false }, () => check());
      watcher.on('error', () => { nativeWatch = false; try { watcher.close(); } catch {} watcher = null; });
      nativeWatch = true;
    } catch { nativeWatch = false; }
  }

  async function loadCredential() {
    try {
      const blob = await vault.read(school.TARGET);
      if (!blob) credential = { configured: false, kind: '', generation: '', error: '' };
      else {
        const i = school.verifierInfo(blob);
        credential = i.error ? { configured: true, kind: '', generation: '', error: i.error } : { configured: true, kind: i.kind, generation: i.generation, error: '' };
      }
    } catch (e) { credential = { ...credential, error: e.message }; }
    return credential;
  }

  // Writes the record under the shared lock file. If another app holds the lock, or the record
  // changed since it was read, the write is refused and must be retried after a reload.
  async function write(change, expect) {
    await fsp.mkdir(dir, { recursive: true });
    let fh = null;
    for (let i = 0; i < 20 && !fh; i++) {
      try { fh = await fsp.open(lockPath, 'a+'); } catch (e) { if (e.code !== 'EBUSY' && e.code !== 'EPERM') throw e; await new Promise((r) => setTimeout(r, 50)); }
    }
    if (!fh) throw Object.assign(new Error('Another app is changing the shared setting; try again.'), { code: 'CONFLICT' });
    try {
      lastText = null; read();
      const cur = state.status === 'ok' ? state.record : null;
      if (expect != null && (cur ? cur.revision : 0) !== expect) throw Object.assign(new Error('The shared setting changed in another app; it has been reloaded.'), { code: 'CONFLICT' });
      if (typeof change === 'function') change = await change(cur);
      const rec = school.next(cur, change, now());
      const tmp = path.join(dir, `${RECORD}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
      await fsp.writeFile(tmp, school.serialize(rec), { flag: 'wx' });
      await fsp.rename(tmp, recordPath);
      lastText = null; read();
      return rec;
    } finally { await fh.close(); }
  }

  async function guardWait() {
    if (Date.now() < waitUntil) throw Object.assign(new Error(`Too many wrong answers. Try again in ${Math.ceil((waitUntil - Date.now()) / 1000)} seconds.`), { code: 'WAIT' });
  }
  async function checkAnswer(answer) {
    await guardWait();
    const blob = await vault.read(school.TARGET);
    if (!blob) throw Object.assign(new Error('No unlock answer is set.'), { code: 'NO_ANSWER' });
    if (!(await school.verify(blob, answer))) {
      failures++;
      waitUntil = Date.now() + school.waitAfter(failures);
      throw Object.assign(new Error(failures >= 5 ? `That is not the answer. Try again in ${Math.ceil(school.waitAfter(failures) / 1000)} seconds.` : 'That is not the answer.'), { code: 'WRONG' });
    }
    failures = 0; waitUntil = 0;
    return school.verifierInfo(blob);
  }

  function register() {
    handle('school:get', async () => { await loadCredential(); check(); return view(); });
    // First answer, or a new one: a new one needs the current answer first.
    handle('school:set-answer', async ({ kind, answer, current }) => {
      await loadCredential();
      if (credential.configured && !credential.error) await checkAnswer(String(current || ''));
      const blob = await school.makeVerifier(kind, String(answer || ''));
      await vault.write(school.TARGET, blob);
      await loadCredential();
      // While on, the record names the new answer's generation so no app accepts the old one.
      if (state.status === 'ok' && state.record.enabled) await write({ credentialGeneration: credential.generation });
      return publish();
    });
    handle('school:forget-answer', async ({ answer }) => {
      if (view().on) throw Object.assign(new Error('Turn the mode off first.'), { code: 'ON' });
      await checkAnswer(String(answer || ''));
      await vault.erase(school.TARGET);
      await loadCredential();
      return publish();
    });
    handle('school:enable', async ({ name } = {}) => {
      await loadCredential();
      if (!credential.configured || credential.error) throw Object.assign(new Error('Set a PIN or password first; it is needed to turn the mode off.'), { code: 'NO_ANSWER' });
      const change = { enabled: true, credentialGeneration: credential.generation };
      if (name != null) { const n = school.checkName(name); if (n.error) throw Object.assign(new Error(n.error), { code: 'NAME' }); change.displayName = n.name; }
      await write(change);
      return publish();
    });
    handle('school:disable', async ({ answer }) => {
      const info = await checkAnswer(String(answer || ''));
      await write((cur) => {
        // The answer must be the one the record names; a newer answer set elsewhere wins.
        if (cur && cur.enabled && cur.credentialGeneration && cur.credentialGeneration !== info.generation) throw Object.assign(new Error('The unlock answer was changed in another app; use the new one.'), { code: 'WRONG' });
        return { enabled: false };
      });
      return publish();
    });
    handle('school:rename', async ({ name, answer }) => {
      const n = school.checkName(name);
      if (n.error) throw Object.assign(new Error(n.error), { code: 'NAME' });
      if (view().on) await checkAnswer(String(answer || ''));
      await write({ displayName: n.name });
      return publish();
    });
  }

  async function start() {
    read();
    startWatch();
    // Polling also catches a deleted folder, a watch error and a rename by another app.
    pollTimer = setInterval(() => { if (!nativeWatch && fs.existsSync(dir)) startWatch(); check(); }, pollMs);
    pollTimer.unref?.();
    await loadCredential();
    return publish();
  }
  function stop() { clearInterval(pollTimer); pollTimer = null; try { watcher?.close(); } catch {} }

  return { register, start, stop, view, check, paths: { recordPath, lockPath } };
}

module.exports = { createSchool, createFileVault, sharedDir, LABEL };
