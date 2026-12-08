'use strict';
// Electron main process: owns the window, settings, protected secrets and all
// registry, encryption and install work. The renderer only talks through IPC.

const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell, Notification, nativeImage, autoUpdater, clipboard } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');

const { RegistryClient } = require('./core/registry');
const lockbox = require('./core/lockbox');
const dockerAuth = require('./core/docker-auth');
const { detectInstaller } = require('./core/detect');
const { runInstaller } = require('./core/runner');
const { listTree } = require('./core/tar');
const cheapLfs = require('./core/cheap-lfs');
const webstore = require('./core/webstore');
const accent = require('./core/accent');
const voice = require('./core/voice');
const squirrel = require('./core/squirrel');
const { createUpdater } = require('./core/updates');
const { createBuildWatch } = require('./core/build-watch');
const reminder = require('./core/reminder');
const localGit = require('./core/local-git');
const Vocabulary = require('./core/vocabulary');
const dataFolders = require('./core/data-folders');
const { createFolders } = require('./folders');
const { createSchedules } = require('./schedules');
const scheduleCore = require('./core/schedule');
const { createSchool, createFileVault } = require('./school');
const { createWindowsVault } = require('./win-credentials');
const { createDimSum } = require('./dimsum');
let schedules = null; // scheduled settings, made with the rest of the window's services
let folders = null; // the profile and save folder service, made once the live folder is known
let schoolMode = null; // School mode, shared with the other apps through one record
const schoolOn = () => Boolean(schoolMode && schoolMode.view().on);
let profileBoot = null;

// The shipped name is the app's identity: its data folder, installer, package ids and update feed
// derive from constants, never from the name the person chose to see. Diagnostics use it too.
const SHIPPED_NAME = 'Lockbox Store';
const historyDir = () => path.join(app.getPath('userData'), 'history.git');
// Personal wording lives only in this file in the app's own data folder. It is never logged,
// exported, synced or written to the name history.
const vocabularyPath = () => path.join(app.getPath('userData'), 'personal-wording.json');
let vocabulary = null; // { entries, count, headline, apply } once a valid file is in place
let vocabularyCleared = false; // a stored file failed validation and was removed
function loadVocabulary() {
  if (vocabulary) return vocabulary;
  let text;
  try { text = fs.readFileSync(vocabularyPath(), 'utf8'); } catch { return null; }
  const r = Vocabulary.validate(text);
  if (!r.ok) { try { fs.unlinkSync(vocabularyPath()); } catch { /* already gone */ } vocabularyCleared = true; return null; }
  vocabulary = { entries: r.entries, count: r.count, headline: r.headline, apply: Vocabulary.compile(r.entries) };
  return vocabulary;
}
// While School mode is on the personal wording is suspended: everything shows its shipped words.
const worded = (s) => { if (schoolOn()) return s; const v = loadVocabulary(); return v ? v.apply(s) : s; };
const vocabularyState = () => { const v = loadVocabulary(); const cleared = vocabularyCleared; vocabularyCleared = false; return v ? { loaded: true, count: v.count, headline: v.headline, entries: v.entries } : { loaded: false, cleared }; };
// Native dialogs show the same words as the window: titles, labels and messages pass through
// the personal wording on their way to Windows. File paths and file names are left alone.
for (const fn of ['showOpenDialog', 'showSaveDialog', 'showMessageBox', 'showMessageBoxSync', 'showOpenDialogSync', 'showSaveDialogSync']) {
  const orig = dialog[fn].bind(dialog);
  dialog[fn] = (...args) => {
    const i = args.length > 1 ? 1 : 0;
    const o = args[i] && typeof args[i] === 'object' ? { ...args[i] } : args[i];
    if (o && typeof o === 'object') {
      for (const k of ['title', 'message', 'detail', 'buttonLabel', 'nameFieldLabel', 'checkboxLabel']) if (typeof o[k] === 'string') o[k] = worded(o[k]);
      if (Array.isArray(o.buttons)) o.buttons = o.buttons.map((b) => (typeof b === 'string' ? worded(b) : b));
      if (Array.isArray(o.filters)) o.filters = o.filters.map((x) => ({ ...x, name: worded(x.name) }));
      args[i] = o;
    }
    return orig(...args);
  };
}
const HISTORY_AUTHOR = { name: SHIPPED_NAME, email: 'history@lockbox-store.local' };
function cleanDisplayName(v) {
  const n = String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length > 60) throw new Error('The name can be at most 60 characters.');
  return n === SHIPPED_NAME ? '' : n;
}
// A schedule may show a different app name for a while; the saved name stays as it is.
const shownName = () => (schedules && schedules.overlay().displayName) || loadSettings().displayName || SHIPPED_NAME;
const { execFile, spawn } = require('node:child_process');

const DEFAULTS = {
  language: 'en',
  theme: 'system',
  motion: true,
  sounds: true,
  funnyEn: 5,
  funnyYue: 5,
  dialogEmoji: true,
  autoUpdate: true,
  buildWatch: true,
  cleanReminder: true,
  cleanReminderHours: 3,
  registry: 'registry-1.docker.io',
  repository: '',
  pullUser: '',
  pushUser: '',
  rememberPassword: false,
  keepFiles: false,
  workFolder: '',
  saveFolder: '',
  saveOldFolder: '',
  profileRemote: { kind: '', repository: '', gitlabUrl: '', gitlabProject: '', includeSecrets: false, allowPublic: false, enabled: false },
  onboarded: false,
  recentRepos: [],
  lfsEnabled: false,
  lfsRepository: '',
  lfsPrefix: '',
  lfsPrefer: false,
  appearance: { ...accent.DEFAULT },
  appearanceHistory: [],
  schedules: scheduleCore.empty(),
};

let win;
let updater = null;
let buildWatch = null;
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
const secretsPath = () => path.join(app.getPath('userData'), 'secrets.bin');
// First use and the time of the last clean-up reminder; written only by the main process.
const reminderPath = () => path.join(app.getPath('userData'), 'reminder.json');

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

function loadSettings() {
  const s = { ...DEFAULTS, ...readJson(settingsPath(), {}) };
  s.appearance = accent.clean(s.appearance);
  s.appearanceHistory = accent.cleanHistory(s.appearanceHistory);
  s.displayName = typeof s.displayName === 'string' ? s.displayName.slice(0, 60) : '';
  return s;
}

// Remembers the last repositories used, newest first, for the repository picker.
async function rememberRepo(registry, repository) {
  if (!repository) return;
  const st = loadSettings();
  const list = (Array.isArray(st.recentRepos) ? st.recentRepos : []).filter((r) => !(r.repository === repository && r.registry === registry));
  list.unshift({ registry, repository, usedAt: new Date().toISOString() });
  await saveSettings({ recentRepos: list.slice(0, 8) });
}

// Accepts only known appearance fields within range, so a bad file or message cannot inject CSS.
const cleanAppearance = (a) => accent.clean(a);

// Writes a file whole: a reader never sees it half-written, because the new bytes go to a
// temporary file that then replaces the old one.
async function writeAtomic(file, text) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, text);
  for (let i = 0; ; i++) {
    try { await fsp.rename(tmp, file); return; } catch (err) {
      // Another program (a virus scanner, git) may hold the file for a moment.
      if (i >= 8 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) { await fsp.rm(tmp, { force: true }); throw err; }
      await new Promise((r) => setTimeout(r, 40 * (i + 1)));
    }
  }
}

// Settings changes are applied one at a time, each reading the result of the one before.
let settingsQueue = Promise.resolve();
function queueSettingsWrite(job) {
  const run = settingsQueue.then(job);
  settingsQueue = run.catch(() => {});
  return run;
}
function saveSettings(patch) { return queueSettingsWrite(() => saveSettingsNow(patch)); }

async function saveSettingsNow(patch) {
  const allowed = Object.keys(DEFAULTS);
  const next = loadSettings();
  for (const [k, v] of Object.entries(patch || {})) {
    if (!allowed.includes(k)) continue;
    if (k === 'appearance') {
      const after = cleanAppearance(v);
      // Every look change goes into History, so any earlier look can be restored.
      if (!('appearanceHistory' in patch)) next.appearanceHistory = accent.recordHistory(next.appearanceHistory, next.appearance, after, Date.now(), { merge: patch.appearanceRestore !== true });
      next.appearance = after;
    } else if (k === 'appearanceHistory') {
      // The window may only clear History; entries are written here, never taken from a message.
      next.appearanceHistory = [];
    } else if (k === 'autoUpdate' || k === 'cleanReminder' || k === 'buildWatch' || k === 'dialogEmoji') next[k] = v !== false;
    else if (k === 'funnyEn' || k === 'funnyYue') next[k] = voice.clampLevel(v);
    else if (k === 'cleanReminderHours') next[k] = reminder.cleanHours(v);
    else if (k === 'schedules') next[k] = scheduleCore.clean(v);
    else if (k === 'saveFolder' || k === 'saveOldFolder') next[k] = typeof v === 'string' ? v.slice(0, 500) : '';
    else if (k === 'profileRemote') {
      const r = v && typeof v === 'object' ? v : {};
      const kind = r.kind === 'github' || r.kind === 'gitlab' ? r.kind : '';
      next[k] = { kind, repository: String(r.repository || '').slice(0, 140), gitlabUrl: String(r.gitlabUrl || '').slice(0, 300), gitlabProject: String(r.gitlabProject || '').slice(0, 200), includeSecrets: kind === 'gitlab' && r.includeSecrets === true, allowPublic: r.allowPublic === true, enabled: r.enabled === true && Boolean(kind) };
    }
    else next[k] = v;
  }
  await writeAtomic(settingsPath(), JSON.stringify(next, null, 2));
  return next;
}

// Secrets (catalog password, pull and push tokens) are kept only through the
// operating system's protected storage, never in settings.json.
function loadSecrets() {
  if (!safeStorage.isEncryptionAvailable()) return {};
  try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(secretsPath()))); } catch { return {}; }
}

async function saveSecret(name, value) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Protected storage is not available on this computer, so nothing was saved.');
  const s = loadSecrets();
  if (value) s[name] = value; else delete s[name];
  await fsp.writeFile(secretsPath(), safeStorage.encryptString(JSON.stringify(s)));
}

const session = { password: '' };

// What this computer installed through Lockbox, kept locally only.
const installedPath = () => path.join(app.getPath('userData'), 'installed.json');
function loadInstalled() {
  const v = readJson(installedPath(), {});
  return { packages: v.packages || {}, history: Array.isArray(v.history) ? v.history : [] };
}
async function recordInstall(entry, result) {
  const db = loadInstalled();
  const rec = {
    id: entry.id, name: entry.name, version: entry.version, at: new Date().toISOString(),
    ok: Boolean(result.ok), exitCode: result.exitCode ?? null, rebootRequired: Boolean(result.rebootRequired),
    ms: result.totalMs ?? result.elapsedMs ?? null, repository: loadSettings().repository,
  };
  if (rec.ok) db.packages[entry.id] = rec;
  db.history = [rec, ...db.history].slice(0, 300);
  await fsp.mkdir(path.dirname(installedPath()), { recursive: true });
  await fsp.writeFile(installedPath(), JSON.stringify(db, null, 2));
  return rec;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function client(kind, input = {}) {
  const st = loadSettings();
  const secrets = loadSecrets();
  if (kind === 'push') {
    return new RegistryClient({ host: input.registry || st.registry, username: input.pushUser ?? st.pushUser, password: input.pushToken || secrets.pushToken || '' });
  }
  return new RegistryClient({ host: input.registry || st.registry, username: input.pullUser ?? st.pullUser, password: input.pullToken || secrets.pullToken || '' });
}

function catalogPassword(input) {
  const pw = input?.password || session.password || loadSecrets().catalogPassword || '';
  if (!pw) { const e = new Error('Enter the catalog password to unlock this catalog.'); e.code = 'LBX_NEED_PASSWORD'; throw e; }
  return pw;
}

// Second destination (Cheap LFS). The GitHub token comes from the GitHub CLI
// sign-in on this computer, is kept only in this process, and is never sent
// to the window or written anywhere.
let ghToken = { value: '', at: 0 };
function runGh(args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile('gh', args, { timeout, windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: '1' } }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : -1) : 0, missing: err?.code === 'ENOENT', out: String(stdout || '').trim(), err: String(stderr || '').trim() });
    });
  });
}
async function githubToken() {
  if (process.env.LOCKBOX_E2E === '1' && process.env.LOCKBOX_GH_TOKEN) return process.env.LOCKBOX_GH_TOKEN;
  if (ghToken.value && Date.now() - ghToken.at < 10 * 60 * 1000) return ghToken.value;
  const r = await runGh(['auth', 'token', '--hostname', 'github.com']);
  ghToken = { value: r.code === 0 ? r.out : '', at: Date.now() };
  return ghToken.value;
}
function lfsFetch() {
  // End-to-end runs point the client at a local stand-in.
  const base = process.env.LOCKBOX_E2E === '1' && process.env.LOCKBOX_GH_BASE;
  if (!base) return globalThis.fetch;
  return (url, opts) => globalThis.fetch(url.replace('https://api.github.com', base).replace('https://uploads.github.com', `${base}/__uploads`), opts);
}
function lfsClient(st = loadSettings(), repository = st.lfsRepository) {
  return cheapLfs.createClient({ repository, prefix: st.lfsPrefix || 'lbx-unset', token: githubToken, fetchImpl: lfsFetch() });
}
function mirrorOption() {
  const st = loadSettings();
  if (!st.lfsEnabled || !st.lfsRepository || !st.lfsPrefix) return null;
  return { lfs: lfsClient(st), prefer: st.lfsPrefer };
}
// Keeps the encrypted catalog copy current after any catalog change. A failure
// is reported, never hidden, and never undoes the registry change.
async function syncMirrorCatalog(password, catalog) {
  const m = mirrorOption();
  if (!m || !catalog) return null;
  try { await lockbox.syncCatalogMirror({ lfs: m.lfs, password, catalog, repo: loadSettings().repository }); return null; } catch (err) { return err.message; }
}

// Screenshots picked in the Builder: re-encoded here (which also drops camera and
// location metadata), kept in memory, and referred to from the window by token.
const shotStore = new Map();
const shotCache = new Map();
async function prepareShot(file) {
  const raw = await fsp.readFile(file);
  if (raw.length > 40 * 1024 * 1024) throw new Error(`${path.basename(file)} is larger than 40 MB.`);
  if (!lockbox.sniffImage(raw)) throw new Error(`${path.basename(file)} is not a PNG, JPEG or WebP image.`);
  let img = nativeImage.createFromBuffer(raw);
  if (img.isEmpty()) throw new Error(`${path.basename(file)} could not be read as an image.`);
  const { width } = img.getSize();
  if (width > 2560) img = img.resize({ width: 2560, quality: 'best' });
  const isPng = lockbox.sniffImage(raw) === 'png';
  let bytes = isPng ? img.toPNG() : img.toJPEG(88);
  if (bytes.length > 8 * 1024 * 1024) bytes = img.toJPEG(80);
  if (bytes.length > 8 * 1024 * 1024) throw new Error(`${path.basename(file)} is still larger than 8 MB after compressing. Use a smaller image.`);
  const size = img.getSize();
  const token = require('node:crypto').randomBytes(12).toString('hex');
  shotStore.set(token, { bytes, width: size.width, height: size.height });
  const thumb = img.resize({ width: Math.min(480, size.width), quality: 'good' });
  return { token, name: path.basename(file), width: size.width, height: size.height, size: bytes.length, preview: thumb.toDataURL() };
}
function shotsFromTokens(list = []) {
  return list.map((s) => {
    const got = shotStore.get(s.token);
    if (!got) throw new Error('A screenshot is no longer available. Add it again.');
    return { bytes: got.bytes, width: got.width, height: got.height, caption: s.caption || '' };
  });
}

function errorShape(err) {
  return { message: err.message, code: err.code || 'ERROR', status: err.status || null };
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, input) => {
    try { return { ok: true, value: await fn(input || {}) }; } catch (err) { return { ok: false, error: errorShape(err) }; }
  });
}

function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); }

function registerIpc() {
  schedules = createSchedules({ handle, send, loadSettings, saveSettings, loadSecrets, saveSecret, onOverlay: () => { if (win && !win.isDestroyed()) win.setTitle(worded(shownName())); } });
  schedules.register();
  folders = createFolders({ app, handle, send, loadSettings, saveSettings, loadSecrets, saveSecret, githubToken, fetchImpl: (url, opts) => lfsFetch()(url, opts), isolated: Boolean(isolated), boot: profileBoot });
  folders.register();
  const schoolHome = path.join(app.getPath('userData'), 'school-test');
  schoolMode = createSchool({
    handle, send,
    // Isolated test and capture runs use a private folder and a file stand-in, never the real
    // shared record or Credential Manager.
    dir: isolated ? path.join(schoolHome, 'SharedPresentation') : undefined,
    vault: isolated ? createFileVault(path.join(schoolHome, 'vault.json')) : createWindowsVault(),
    onChange: () => { if (win && !win.isDestroyed()) win.setTitle(worded(shownName())); },
  });
  schoolMode.register();
  // The dim sum surprise: catalog and shown photos are cached in the app data folder. Test runs never
  // reach the network; screenshot runs read the real public catalog.
  const dimsum = createDimSum({
    handle,
    dir: path.join(app.getPath('userData'), 'dimsum'),
    fetchImpl: process.env.LOCKBOX_E2E ? () => Promise.reject(new Error('offline in test runs')) : globalThis.fetch,
    updating: process.argv.some((a) => /^--squirrel-/.test(a)),
    // Test and capture runs never draw by chance at start; they show the card only on request.
    forced: isolated ? { draw: false } : null,
    image: (file) => { const img = nativeImage.createFromPath(file); return img.isEmpty() ? null : img.resize({ width: 320 }).toDataURL(); },
  });
  dimsum.register({ testing: Boolean(isolated) });
  handle('settings:get', async () => ({ settings: loadSettings(), hasSaved: Object.keys(loadSecrets()), protectedStorage: safeStorage.isEncryptionAvailable() }));
  // Renaming the app: every rename, change and reset is first recorded as its own commit in the
  // app's local history repository; only then is the new name saved and reported. If the history
  // cannot be written, the name stays as it was and the error says so.
  handle('display-name:set', async ({ name }) => {
    const next = cleanDisplayName(name);
    const before = loadSettings().displayName || '';
    if (next === before) return { name: next, shown: next || SHIPPED_NAME, shipped: SHIPPED_NAME, unchanged: true };
    const message = !next ? `Reset the app name to ${SHIPPED_NAME}` : before ? `Change the app name from "${before}" to "${next}"` : `Rename the app to "${next}"`;
    let commit;
    try {
      commit = await localGit.commit(historyDir(), { files: { 'display-name.json': JSON.stringify({ name: next, shipped: SHIPPED_NAME }, null, 2) + '\n' }, message, author: HISTORY_AUTHOR });
    } catch (err) {
      throw new Error(`The name was not changed, because its history could not be recorded (${err.message}).`);
    }
    await queueSettingsWrite(async () => {
      const st = { ...readJson(settingsPath(), {}), displayName: next };
      await writeAtomic(settingsPath(), JSON.stringify(st, null, 2));
    });
    if (win && !win.isDestroyed()) win.setTitle(worded(shownName()));
    return { name: next, shown: next || SHIPPED_NAME, shipped: SHIPPED_NAME, commit, message };
  });
  handle('display-name:history', async () => {
    const list = await localGit.log(historyDir(), { limit: 30 }).catch(() => []);
    return list.map((c) => {
      let n = '';
      try { n = JSON.parse(c.files['display-name.json'] || '{}').name || ''; } catch { /* unreadable entry */ }
      return { sha: c.sha, time: c.time, message: c.message, name: n };
    });
  });
  // Personal wording: the window sends the text of a file the person picked or dropped. It is
  // checked in full first; a refused file changes nothing and its contents are never repeated.
  handle('vocabulary:get', async () => vocabularyState());
  handle('vocabulary:import', async ({ text }) => {
    if (schoolOn()) { const e = new Error('Personal wording cannot be loaded while School mode is on.'); e.code = 'SCHOOL_MODE'; throw e; }
    const r = Vocabulary.validate(text);
    if (!r.ok) { const e = new Error(Vocabulary.message(r.code, loadSettings().language)); e.code = r.code; throw e; }
    await fsp.mkdir(path.dirname(vocabularyPath()), { recursive: true });
    const tmp = vocabularyPath() + '.tmp';
    await fsp.writeFile(tmp, text.charCodeAt(0) === 0xfeff ? text.slice(1) : text, 'utf8');
    await fsp.rename(tmp, vocabularyPath());
    vocabulary = { entries: r.entries, count: r.count, headline: r.headline, apply: Vocabulary.compile(r.entries) };
    if (win && !win.isDestroyed()) win.setTitle(worded(shownName()));
    return vocabularyState();
  });
  handle('vocabulary:clear', async () => {
    vocabulary = null;
    await fsp.rm(vocabularyPath(), { force: true });
    if (win && !win.isDestroyed()) win.setTitle(shownName());
    return vocabularyState();
  });
  // Short Windows system sounds for the wording file: tada when it applies, the default beep
  // when it is refused. Only these two names are read, and only from the Windows media folder.
  handle('sound:system', async ({ name }) => {
    const files = { applied: ['tada.wav'], refused: ['Windows Background.wav', 'Windows Ding.wav'] }[name];
    if (!files || process.platform !== 'win32') return null;
    for (const f of files) {
      try { return (await fsp.readFile(path.join(process.env.WINDIR || 'C:\\Windows', 'Media', f))).toString('base64'); } catch { /* try the next one */ }
    }
    return null;
  });
  handle('settings:set', async (patch) => {
    const next = await saveSettings(patch);
    if (updater && Object.prototype.hasOwnProperty.call(patch || {}, 'autoUpdate')) updater.schedule(next.autoUpdate !== false);
    if (!isolated && Object.prototype.hasOwnProperty.call(patch || {}, 'buildWatch')) setBuildWatch(next.buildWatch !== false);
    if (reminderOn && ['cleanReminder', 'cleanReminderHours'].some((k) => Object.prototype.hasOwnProperty.call(patch || {}, k))) scheduleReminder();
    return next;
  });
  // The window tells the main process when it actually showed the reminder; only then is the time recorded.
  handle('reminder:shown', async () => { const st = readJson(reminderPath(), {}); st.last = Date.now(); await fsp.writeFile(reminderPath(), JSON.stringify(st)); scheduleReminder(); return true; });
  const noUpdater = { state: 'unsupported', message: 'they are off in test and screenshot runs.' };
  handle('update:get', async () => (updater ? updater.get() : noUpdater));
  handle('update:check', async () => (updater ? updater.check() : noUpdater));
  handle('update:restart', async () => (updater ? updater.restart() : false));
  // Update coming soon: read-only view of the release build that is on its way.
  handle('build:get', async () => (buildWatch ? buildWatch.get() : { state: 'off' }));
  handle('build:refresh', async () => (buildWatch ? buildWatch.refresh() : { state: 'off' }));
  handle('settings:reset', async () => { await queueSettingsWrite(() => fsp.rm(settingsPath(), { force: true })); return loadSettings(); });
  handle('secret:set', async ({ name, value }) => {
    if (!['catalogPassword', 'pullToken', 'pushToken'].includes(name)) throw new Error('Unknown secret.');
    await saveSecret(name, value);
    return true;
  });

  handle('catalog:load', async (input) => {
    const st = loadSettings();
    const repo = input.repository || st.repository;
    if (!repo) throw new Error('Choose a catalog repository first, for example yourname/catalog.');
    const pw = catalogPassword(input);
    let catalog;
    try {
      catalog = await lockbox.readCatalog(client('pull', input), repo, pw);
    } catch (err) {
      const m = mirrorOption();
      if (!m || err.code === 'LBX_WRONG_PASSWORD' || err.status === 401 || err.status === 403) throw err;
      catalog = await lockbox.readCatalogMirror({ lfs: m.lfs, password: pw, repo });
      if (!catalog) throw err;
      catalog = { ...catalog, source: 'cheaplfs', registryError: err.message };
    }
    session.password = pw;
    if (input.remember) await saveSecret('catalogPassword', pw);
    if (catalog) await rememberRepo(input.registry || st.registry, repo);
    return catalog || lockbox.emptyCatalog();
  });

  handle('catalog:lock', async () => { session.password = ''; return true; });

  handle('package:install', async ({ entry, repository }) => {
    const st = loadSettings();
    const repo = repository || st.repository;
    const workRoot = st.workFolder || path.join(os.tmpdir(), 'lockbox-install');
    const result = await lockbox.installPackage({
      client: client('pull'), repo, password: catalogPassword({}), entry, workRoot, keepFiles: st.keepFiles, mirror: mirrorOption(),
      onProgress: (p) => send('install:progress', { id: entry.id, ...p }),
    });
    await recordInstall(entry, result).catch(() => {});
    if (Notification.isSupported()) {
      new Notification({ title: worded(result.ok ? `${entry.name} installed` : `${entry.name} did not install`), body: worded(`Exit code ${result.exitCode}`), silent: true }).show();
    }
    return result;
  });

  handle('package:save', async ({ entry, destDir }) => {
    let dest = destDir;
    if (!dest) {
      const suggest = path.join(folders ? folders.saveFolder() : app.getPath('documents'), `${entry.name} ${entry.version}`.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim());
      await fsp.mkdir(path.dirname(suggest), { recursive: true }).catch(() => {});
      const r = await dialog.showOpenDialog(win, { title: `Save ${entry.name} ${entry.version} to a folder`, defaultPath: suggest, properties: ['openDirectory', 'createDirectory', 'promptToCreate'] });
      if (r.canceled) return { cancelled: true };
      dest = r.filePaths[0];
    }
    const saved = await lockbox.savePackage({
      client: client('pull'), repo: loadSettings().repository, password: catalogPassword({}), entry, destDir: dest, mirror: mirrorOption(),
      onProgress: (p) => send('install:progress', { id: entry.id, ...p }),
    });
    if (folders) await folders.recordSave(dest, entry, saved).catch(() => {});
    return saved;
  });

  handle('installed:get', async () => loadInstalled());
  handle('installed:clear', async () => { await fsp.rm(installedPath(), { force: true }); return loadInstalled(); });

  // Exports notification history rows chosen in the window: only time, kind, read, title and body, all capped.
  handle('notifications:export', async ({ rows, format }) => {
    const ext = format === 'json' ? 'json' : 'csv';
    const r = await dialog.showSaveDialog(win, { title: 'Export notifications', defaultPath: `lockbox-notifications.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (r.canceled) return { cancelled: true };
    const clean = (Array.isArray(rows) ? rows : []).slice(0, 1000).map((x) => ({ time: String(x?.time || '').slice(0, 40), kind: String(x?.kind || '').slice(0, 20), read: x?.read === true, title: String(x?.title || '').slice(0, 300), body: String(x?.body || '').slice(0, 2000) }));
    const body = ext === 'json' ? JSON.stringify(clean, null, 2)
      : ['time,kind,read,title,body', ...clean.map((row) => Object.values(row).map(csvCell).join(','))].join('\r\n');
    await fsp.writeFile(r.filePath, body);
    return { cancelled: false, count: clean.length, path: r.filePath };
  });
  // Exports the changelog view the window shows, as Markdown or plain text. The text is built in the window from
  // the bundled changelog only, so it holds versions, dates, change notes and commit SHAs, never catalog data.
  handle('changelog:export', async ({ text, format, count }) => {
    const ext = format === 'md' ? 'md' : 'txt';
    const r = await dialog.showSaveDialog(win, { title: 'Export the changelog', defaultPath: 'lockbox-store-changelog.' + ext, filters: [{ name: ext === 'md' ? 'Markdown' : 'Text', extensions: [ext] }] });
    if (r.canceled) return { cancelled: true };
    await fsp.writeFile(r.filePath, String(text || '').slice(0, 2000000));
    return { cancelled: false, count: Number(count) || 0, path: r.filePath };
  });
  handle('app:version', async () => app.getVersion());
  // The dim sum code name of this build: written into the package by the release workflow, absent
  // from local builds (test and capture runs read a stand-in from their throwaway profile). Only a well-formed record pointing at the public photo catalog is used.
  handle('app:code-name', async () => {
    try { const c = JSON.parse(fs.readFileSync(isolated ? path.join(app.getPath('userData'), 'release-code-name.json') : path.join(__dirname, 'release-code-name.json'), 'utf8')); return require('./core/codename').valid(c) ? { id: c.id, en: c.en, zh: c.zh, url: c.url, altEn: c.altEn || '', altYue: c.altYue || '' } : null; } catch { return null; }
  });
  handle('catalog:export', async ({ catalog, format }) => {
    const ext = format === 'json' ? 'json' : 'csv';
    const r = await dialog.showSaveDialog(win, { title: 'Export the package list', defaultPath: `lockbox-catalog.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (r.canceled) return { cancelled: true };
    const rows = (catalog?.packages || []).map((p) => {
      const run = lockbox.effectiveInstall(p);
      return { id: p.id, name: p.name, version: p.version, publisher: p.publisher, description: p.description, command: run.command, args: run.args, requiresAdmin: run.requiresAdmin, successCodes: run.successCodes.join(' '), size: p.size, files: p.fileCount, published: p.createdAt, earlierVersions: (p.history || []).map((h) => h.version).join(' ') };
    });
    // The export holds names and commands only: never tags, digests or passwords.
    const body = ext === 'json' ? JSON.stringify(rows, null, 2)
      : [Object.keys(rows[0] || { id: '' }).join(','), ...rows.map((row) => Object.values(row).map(csvCell).join(','))].join('\r\n');
    await fsp.writeFile(r.filePath, body);
    return { path: r.filePath, count: rows.length };
  });

  // A dropped path: does it exist, and is it a folder? Nothing else is read.
  handle('path:check', async (p) => {
    if (typeof p !== 'string' || !p || p.length > 4096) return { exists: false, dir: false };
    try { const st = await fsp.stat(p); return { exists: true, dir: st.isDirectory() }; } catch { return { exists: false, dir: false }; }
  });

  handle('builder:pick-folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });

  // Visual builder: choose the file to run from inside the installer folder.
  // Rich option controls: folder, file and save-file browsers for argument values.

  // ---------- web store builder ----------
  const webDesignPath = () => path.join(app.getPath('userData'), 'webstore.json');
  const lanUrls = (port) => Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${port}/`);
  let webTest = null;
  function stopWebTest() { if (webTest) { try { webTest.child.kill(); } catch { /* already gone */ } webTest = null; } }
  app.on('before-quit', stopWebTest);
  async function waitHealthy(port, ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { const r = await fetch(`http://127.0.0.1:${port}/healthz`); if (r.ok) return true; } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 700));
    }
    return false;
  }
  // Every web store this app generated, so several can run side by side on their own ports.
  const storesPath = () => path.join(app.getPath('userData'), 'webstores.json');
  const sameDir = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  function readStores() { const l = readJson(storesPath(), []); return Array.isArray(l) ? l.filter((x) => x && typeof x.dir === 'string') : []; }
  async function writeStores(list) { await fsp.writeFile(storesPath(), JSON.stringify(list, null, 2)); }
  async function recordStore({ dir, title, port }) {
    const list = readStores().filter((x) => !sameDir(x.dir, dir));
    const prev = readStores().find((x) => sameDir(x.dir, dir));
    list.unshift({ dir: path.resolve(dir), title: String(title || 'Web store').slice(0, 120), port: Number(port), created: prev?.created || new Date().toISOString(), updated: new Date().toISOString() });
    await writeStores(list.slice(0, 50));
  }
  function storeConfig(dir) {
    const cfg = readJson(path.join(dir, 'config.json'), null);
    if (!cfg || !fs.existsSync(path.join(dir, 'compose.yaml'))) throw new Error('That folder does not hold a generated web store. Generate it first.');
    return cfg;
  }
  // Runs docker compose in a store folder, streaming its output to the log; resolves to the exit code (-1: Docker missing).
  function compose(dir, args, { quiet = false } = {}) {
    return new Promise((resolve) => {
      let out = '';
      const child = spawn('docker', ['compose', ...args], { cwd: dir, windowsHide: true });
      const on = (d) => { out += d; if (!quiet) send('webstore:log', String(d)); };
      child.stdout.on('data', on); child.stderr.on('data', on);
      child.on('error', (err) => { if (!quiet) send('webstore:log', `${err.message}\n`); resolve({ code: -1, out }); });
      child.on('close', (code) => resolve({ code, out }));
    });
  }
  function composeError(code, what) {
    if (code === -1) return new Error('Docker was not found. Install Docker Desktop, start it, and try again.');
    return new Error(`docker compose ${what} exited with code ${code}. See the log.`);
  }
  async function probe(port) { try { const r = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1500) }); return r.ok; } catch { return false; } }
  async function storeStatus(dir) {
    const cfg = storeConfig(dir);
    const ps = await compose(dir, ['ps', '-a', '--format', '{{.State}}', 'store'], { quiet: true });
    let state = 'not created';
    if (ps.code === -1) state = 'Docker not found';
    else if (ps.code !== 0) state = 'Docker not running';
    else if (ps.out.trim()) state = ps.out.trim().split(/\r?\n/)[0];
    const healthy = await probe(cfg.port);
    return { dir, port: cfg.port, state, healthy, local: `http://127.0.0.1:${cfg.port}/`, lan: lanUrls(cfg.port) };
  }
  let webLogs = null;
  function stopWebLogs() { if (webLogs) { try { webLogs.kill(); } catch { /* already gone */ } webLogs = null; } }
  app.on('before-quit', stopWebLogs);
  handle('webstore:defaults', async () => ({ blocks: webstore.BLOCK_DEFAULTS, fonts: webstore.FONTS, templates: Object.keys(webstore.TEMPLATES) }));
  handle('webstore:template', async ({ name, title }) => webstore.templateSite(name, title));
  handle('webstore:load', async () => readJson(webDesignPath(), null));
  handle('webstore:save', async ({ siteDef, options }) => {
    const site = webstore.validateSite(siteDef);
    await fsp.writeFile(webDesignPath(), JSON.stringify({ siteDef: site, options: options || {} }));
    return site;
  });
  handle('webstore:pick-image', async ({ maxWidth = 1920 } = {}) => {
    const r = await dialog.showOpenDialog(win, { title: 'Choose an image', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled) return null;
    const raw = await fsp.readFile(r.filePaths[0]);
    if (!lockbox.sniffImage(raw)) throw new Error('That file is not a PNG, JPEG or WebP image.');
    let img = nativeImage.createFromBuffer(raw);
    if (img.isEmpty()) throw new Error('That image could not be read.');
    if (img.getSize().width > maxWidth) img = img.resize({ width: maxWidth, quality: 'best' });
    const isPng = lockbox.sniffImage(raw) === 'png';
    const bytes = isPng && maxWidth <= 512 ? img.toPNG() : img.toJPEG(85);
    return `data:image/${isPng && maxWidth <= 512 ? 'png' : 'jpeg'};base64,${bytes.toString('base64')}`;
  });
  handle('webstore:export', async ({ siteDef }) => {
    const r = await dialog.showSaveDialog(win, { title: 'Export the web store design', defaultPath: 'web-store-design.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled) return { cancelled: true };
    await fsp.writeFile(r.filePath, JSON.stringify(webstore.validateSite(siteDef), null, 2));
    return { path: r.filePath };
  });
  handle('webstore:import', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Import a web store design', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled) return null;
    const raw = await fsp.readFile(r.filePaths[0], 'utf8');
    if (raw.length > 8 * 1024 * 1024) throw new Error('That design file is too large.');
    return webstore.validateSite(JSON.parse(raw));
  });
  handle('webstore:generate', async ({ outDir, siteDef, options = {}, writeSecrets = true, passcode = '' }) => {
    const st = loadSettings();
    const sec = loadSecrets();
    const secrets = writeSecrets ? {
      registry: st.registry, repository: st.repository, pullUser: st.pullUser || '', pullToken: sec.pullToken || '',
      catalogPassword: catalogPassword({}), passcode: passcode || undefined,
    } : { passcode: passcode || undefined };
    const port = Number(options.port) || 8080;
    const clash = readStores().find((x) => x.port === port && !sameDir(x.dir, outDir));
    if (clash) throw new Error(`Port ${port} is already used by your web store "${clash.title}" in ${clash.dir}. Pick another port or stop and forget that store first.`);
    const out = await webstore.generateWebStore({ outDir, siteDef, options, secrets });
    await recordStore({ dir: out.outDir, title: out.site.site.title, port: out.port });
    return { outDir: out.outDir, files: out.files, port: out.port, passcode: out.passcode, wroteSecrets: out.wroteSecrets, updated: out.updated };
  });
  handle('webstore:test-start', async ({ dir }) => {
    stopWebTest();
    const cfg = readJson(path.join(dir, 'config.json'), null);
    if (!cfg || !fs.existsSync(path.join(dir, 'server.js'))) throw new Error('Generate the web store first.');
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(cfg.port), CACHE_DIR: path.join(app.getPath('temp'), 'lockbox-webstore-test') };
    const envFile = fs.readFileSync(path.join(dir, '.env'), 'utf8');
    if (!/^CATALOG_PASSWORD=.+$/m.test(envFile)) {
      const st = loadSettings();
      Object.assign(env, { REGISTRY: st.registry, REPOSITORY: st.repository, PULL_USER: st.pullUser || '', PULL_TOKEN: loadSecrets().pullToken || '', CATALOG_PASSWORD: catalogPassword({}) });
    }
    const child = spawn(process.execPath, ['server.js'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    webTest = { child, port: cfg.port };
    let log = '';
    const ready = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), 20000);
      const on = (d) => { log += d; send('webstore:log', String(d)); if (log.includes('LOCKBOX-WEBSTORE-READY')) { clearTimeout(t); resolve(true); } };
      child.stdout.on('data', on); child.stderr.on('data', on);
      child.on('exit', (code) => { clearTimeout(t); if (webTest?.child === child) webTest = null; send('webstore:log', `\nThe test store stopped (exit code ${code}).\n`); resolve(false); });
    });
    if (!ready) { stopWebTest(); throw new Error(`The web store did not start. ${log.trim().split('\n').slice(-3).join(' ')}`); }
    return { port: cfg.port, local: `http://127.0.0.1:${cfg.port}/`, lan: lanUrls(cfg.port) };
  });
  handle('webstore:test-stop', async () => { stopWebTest(); return true; });
  handle('webstore:docker-up', async ({ dir }) => {
    const cfg = readJson(path.join(dir, 'config.json'), null);
    if (!cfg) throw new Error('Generate the web store first.');
    const code = await new Promise((resolve) => {
      const child = spawn('docker', ['compose', 'up', '-d', '--build'], { cwd: dir, windowsHide: true });
      child.stdout.on('data', (d) => send('webstore:log', String(d)));
      child.stderr.on('data', (d) => send('webstore:log', String(d)));
      child.on('error', (err) => { send('webstore:log', `${err.message}\n`); resolve(-1); });
      child.on('close', resolve);
    });
    if (code === -1) throw new Error('Docker was not found. Install Docker Desktop, start it, and try again.');
    if (code !== 0) throw new Error(`docker compose exited with code ${code}. See the log above.`);
    send('webstore:log', 'Waiting for the store to answer…\n');
    if (!(await waitHealthy(cfg.port, 180000))) throw new Error('The container started but the store did not answer within 3 minutes. Check docker compose logs.');
    return { port: cfg.port, local: `http://127.0.0.1:${cfg.port}/`, lan: lanUrls(cfg.port) };
  });
  handle('webstore:open', async ({ url, dir }) => {
    if (url && /^http:\/\/[\d.]+:\d+\/$/.test(url)) await shell.openExternal(url);
    else if (dir) await shell.openPath(dir);
    return true;
  });

  handle('webstore:docker-stop', async ({ dir }) => {
    storeConfig(dir);
    const r = await compose(dir, ['stop']);
    if (r.code !== 0) throw composeError(r.code, 'stop');
    return storeStatus(dir);
  });
  handle('webstore:docker-restart', async ({ dir }) => {
    const cfg = storeConfig(dir);
    const r = await compose(dir, ['up', '-d']);
    if (r.code !== 0) throw composeError(r.code, 'up');
    const r2 = await compose(dir, ['restart', 'store']);
    if (r2.code !== 0) throw composeError(r2.code, 'restart');
    send('webstore:log', 'Waiting for the store to answer…\n');
    if (!(await waitHealthy(cfg.port, 120000))) throw new Error('The store restarted but did not answer within 2 minutes. Check the logs.');
    return storeStatus(dir);
  });
  handle('webstore:docker-down', async ({ dir }) => {
    storeConfig(dir);
    stopWebLogs();
    const r = await compose(dir, ['down']);
    if (r.code !== 0) throw composeError(r.code, 'down');
    return storeStatus(dir);
  });
  handle('webstore:status', async ({ dir }) => storeStatus(dir));
  handle('webstore:logs', async ({ dir }) => {
    storeConfig(dir);
    stopWebLogs();
    const child = spawn('docker', ['compose', 'logs', '--no-color', '--follow', '--tail', '200', 'store'], { cwd: dir, windowsHide: true });
    webLogs = child;
    child.stdout.on('data', (d) => send('webstore:log', String(d)));
    child.stderr.on('data', (d) => send('webstore:log', String(d)));
    child.on('error', (err) => send('webstore:log', `${err.message}\n`));
    child.on('close', () => { if (webLogs === child) { webLogs = null; send('webstore:logs-ended', true); } });
    return true;
  });
  handle('webstore:logs-stop', async () => { stopWebLogs(); return true; });
  handle('webstore:stores', async () => Promise.all(readStores().map(async (x) => {
    if (!fs.existsSync(path.join(x.dir, 'compose.yaml'))) return { ...x, missing: true, state: 'folder missing', healthy: false, lan: [] };
    try { return { ...x, ...(await storeStatus(x.dir)) }; } catch (err) { return { ...x, state: err.message, healthy: false, lan: [] }; }
  })));
  handle('webstore:forget', async ({ dir }) => { await writeStores(readStores().filter((x) => !sameDir(x.dir, dir))); return true; });
  handle('dialog:pick', async ({ mode = 'folder', title = '', defaultPath = '', filters = [] }) => {
    if (mode === 'save') {
      const r = await dialog.showSaveDialog(win, { title, defaultPath: defaultPath || undefined, filters: filters.length ? filters : undefined });
      return r.canceled ? null : r.filePath;
    }
    const r = await dialog.showOpenDialog(win, { title, defaultPath: defaultPath || undefined, filters: filters.length ? filters : undefined,
      properties: mode === 'file' ? ['openFile'] : ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('shots:pick', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Add screenshots', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled) return [];
    return Promise.all(r.filePaths.slice(0, 8).map(prepareShot));
  });
  handle('shots:from-paths', async ({ paths = [] }) => Promise.all(paths.slice(0, 8).map(prepareShot)));
  handle('shots:get', async ({ shot, repository }) => {
    if (shotCache.has(shot.digest)) return shotCache.get(shot.digest);
    const bytes = await lockbox.readScreenshot({ client: client('pull'), repo: repository || loadSettings().repository, password: catalogPassword({}), shot, mirror: mirrorOption() });
    const url = `data:${shot.mime || 'image/png'};base64,${bytes.toString('base64')}`;
    if (shotCache.size > 60) shotCache.clear();
    shotCache.set(shot.digest, url);
    return url;
  });
  handle('builder:shots', async (input) => {
    const st = loadSettings();
    const pw = catalogPassword(input);
    const out = await lockbox.setScreenshots({ client: pushCreds(input), repo: input.repository || st.repository, password: pw, id: input.id, keep: input.keep || [], add: shotsFromTokens(input.add), order: input.order || null, lfs: mirrorOption()?.lfs || null });
    for (const s of input.add || []) shotStore.delete(s.token);
    out.catalogMirrorError = await syncMirrorCatalog(pw, out.catalog);
    return out;
  });
  handle('builder:pick-file', async ({ folder }) => {
    const r = await dialog.showOpenDialog(win, {
      defaultPath: folder, properties: ['openFile'],
      filters: [{ name: 'Installers and scripts', extensions: ['exe', 'msi', 'bat', 'cmd', 'ps1'] }, { name: 'All files', extensions: ['*'] }],
    });
    if (r.canceled) return null;
    const rel = path.relative(folder, r.filePaths[0]);
    if (!folder || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Choose a file inside the installer folder. Everything the installer needs must be in that folder so it travels in the package.');
    return rel.split(path.sep).join('/');
  });
  handle('builder:detect', async ({ folder, rel }) => {
    const full = path.resolve(folder, rel);
    const inside = path.relative(folder, full);
    if (inside.startsWith('..') || path.isAbsolute(inside)) throw new Error('That file is outside the installer folder.');
    return detectInstaller(full);
  });
  // Test: runs the chosen command on this computer from the installer folder,
  // exactly as the Store will run it after decrypting.
  let testAbort = null;
  handle('builder:test', async (input) => {
    if (testAbort) throw new Error('A test is already running.');
    const st = await fsp.stat(input.folder || '').catch(() => null);
    if (!st || !st.isDirectory()) throw new Error('Choose the installer folder first.');
    testAbort = new AbortController();
    try {
      return await runInstaller({
        filesDir: input.folder, command: input.command, args: input.args, requiresAdmin: Boolean(input.requiresAdmin),
        successCodes: input.successCodes, noLaunch: Boolean(input.noLaunch), timeoutMs: 30 * 60 * 1000, signal: testAbort.signal,
        onOutput: (text, stream) => send('test:output', { text: text.slice(0, 20000), stream }),
      });
    } finally { testAbort = null; }
  });
  handle('builder:test-stop', async () => { if (testAbort) testAbort.abort(); return true; });

  handle('builder:scan', async ({ folder }) => {
    const st = await fsp.stat(folder).catch(() => null);
    if (!st || !st.isDirectory()) throw new Error('That folder does not exist.');
    const entries = await listTree(folder);
    const files = entries.filter((e) => e.type === '0');
    const runnable = files.filter((e) => /\.(exe|msi|bat|cmd|ps1)$/i.test(e.rel)).map((e) => e.rel);
    return {
      folder,
      fileCount: files.length,
      totalBytes: files.reduce((n, e) => n + e.size, 0),
      runnable,
      tree: files.slice(0, 400).map((e) => ({ rel: e.rel, size: e.size })),
      truncated: files.length > 400,
    };
  });

  handle('builder:publish', async (input) => {
    const st = loadSettings();
    const pw = catalogPassword(input);
    const repo = input.repository || st.repository;
    if (input.pushToken && input.rememberPushToken) await saveSecret('pushToken', input.pushToken);
    const out = await lockbox.publishPackage({
      client: client('push', input), repo, password: pw, sourceDir: input.folder, meta: input.meta, catalogName: input.catalogName,
      mirror: mirrorOption(), screenshots: shotsFromTokens(input.screenshots), onProgress: (p) => send('publish:progress', p),
    });
    for (const s of input.screenshots || []) shotStore.delete(s.token);
    if (mirrorOption()) out.catalogMirrorError = await syncMirrorCatalog(pw, out.catalog);
    session.password = pw;
    await rememberRepo(input.registry || st.registry, repo);
    return out;
  });

  function pushCreds(input) {
    if (input.pushToken && input.rememberPushToken) saveSecret('pushToken', input.pushToken).catch(() => {});
    return client('push', input);
  }
  handle('builder:remove', async (input) => {
    const st = loadSettings();
    const pw = catalogPassword(input);
    const catalog = await lockbox.removePackage({ client: pushCreds(input), repo: input.repository || st.repository, password: pw, id: input.id });
    await syncMirrorCatalog(pw, catalog);
    return catalog;
  });
  handle('builder:edit', async (input) => {
    const st = loadSettings();
    const pw = catalogPassword(input);
    const out = await lockbox.editPackage({ client: pushCreds(input), repo: input.repository || st.repository, password: pw, id: input.id, changes: input.changes || {} });
    out.catalogMirrorError = await syncMirrorCatalog(pw, out.catalog);
    return out;
  });
  handle('builder:rollback', async (input) => {
    const st = loadSettings();
    const pw = catalogPassword(input);
    const out = await lockbox.rollbackPackage({ client: pushCreds(input), repo: input.repository || st.repository, password: pw, id: input.id, version: input.version, tag: input.tag });
    out.catalogMirrorError = await syncMirrorCatalog(pw, out.catalog);
    return out;
  });

  // Second destination (Cheap LFS): GitHub release assets in a private repository.
  handle('lfs:status', async () => {
    const st = loadSettings();
    const fake = process.env.LOCKBOX_E2E === '1' && process.env.LOCKBOX_GH_TOKEN;
    const ver = fake ? { code: 0 } : await runGh(['--version']);
    if (ver.missing) return { ghFound: false, signedIn: false, login: '', settings: st };
    const token = await githubToken();
    let login = '';
    if (token) {
      try {
        const r = await lfsFetch()('https://api.github.com/user', { headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'lockbox-store', Accept: 'application/vnd.github+json' } });
        if (r.status === 200) login = String((await r.json()).login || ''); else ghToken = { value: '', at: 0 };
      } catch { /* offline: signed in state unknown */ }
    }
    return { ghFound: true, signedIn: Boolean(login), login, settings: { lfsEnabled: st.lfsEnabled, lfsRepository: st.lfsRepository, lfsPrefer: st.lfsPrefer, lfsPrefix: st.lfsPrefix } };
  });
  handle('lfs:signin', async () => {
    // GitHub's own browser sign-in, in a terminal window the person controls.
    ghToken = { value: '', at: 0 };
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '"GitHub sign-in"', 'cmd.exe', '/k', 'gh auth login --hostname github.com --web --git-protocol https --scopes repo'], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
    } else {
      throw new Error('Run "gh auth login --web --scopes repo" in a terminal, then choose Check sign-in.');
    }
    return true;
  });
  handle('lfs:check', async ({ repository }) => {
    const facts = await lfsClient(loadSettings(), repository).inspect();
    return facts;
  });
  handle('lfs:create', async ({ repository }) => {
    return cheapLfs.createPrivateRepository({ repository, token: githubToken, fetchImpl: lfsFetch() });
  });
  handle('lfs:save', async ({ enabled, repository, prefer }) => {
    const st = loadSettings();
    const repo = String(repository || '').trim();
    if (enabled) {
      if (!cheapLfs.REPOSITORY_RE.test(repo)) throw new Error('Enter the GitHub repository as owner/name.');
      const facts = await lfsClient(st, repo).inspect();
      if (!facts.isPrivate) throw new Error(`${repo} is public. The second destination must be a private repository.`);
      if (!facts.writable) throw new Error(`The signed-in GitHub account cannot write to ${repo}.`);
      if (!facts.defaultBranch) throw new Error(`${repo} has no commits yet. GitHub needs one commit before a repository can hold releases.`);
    }
    // One set of releases per catalog; a new repository keeps the same name.
    const prefix = st.lfsPrefix || cheapLfs.newPrefix();
    return saveSettings({ lfsEnabled: Boolean(enabled), lfsRepository: repo, lfsPrefer: Boolean(prefer), lfsPrefix: prefix });
  });
  handle('lfs:copy-all', async (input) => {
    const st = loadSettings();
    const m = mirrorOption();
    if (!m) throw new Error('Turn on the second destination first.');
    const pw = catalogPassword(input);
    const out = await lockbox.mirrorExisting({
      client: pushCreds(input), repo: input.repository || st.repository, password: pw, lfs: m.lfs,
      onProgress: (p) => send('lfs:progress', p),
    });
    out.catalogMirrorError = await syncMirrorCatalog(pw, out.catalog);
    return out;
  });

  // Docker quick sign-in: the found secret stays in this process; only the
  // username and where it came from go to the window.
  handle('docker:detect', async (input) => {
    const host = input.registry || loadSettings().registry;
    const found = await dockerAuth.findDockerCredentials({ host });
    session.detected = found ? { ...found, host } : null;
    return { found: Boolean(found), username: found?.username || '', source: found?.source || '', isHub: dockerAuth.isDockerHub(host) };
  });
  function signInFrom(input) {
    const st = loadSettings();
    const host = input.registry || st.registry;
    if (input.useDetected) {
      if (!session.detected || session.detected.host !== host) throw new Error('No saved Docker sign-in was found for this registry. Use an access token instead.');
      return { host, username: session.detected.username, secret: session.detected.secret };
    }
    return { host, username: input.user || st.pushUser || '', secret: input.token || loadSecrets().pushToken || '' };
  }
  handle('docker:check', async (input) => {
    const who = signInFrom(input);
    const repo = input.repository || loadSettings().repository;
    if (!repo) throw new Error('Enter the repository first, for example yourname/apps.');
    const access = await dockerAuth.checkAccess(new RegistryClient({ host: who.host, username: who.username, password: who.secret }), repo);
    if (input.remember && access.read) {
      const patch = { registry: who.host, repository: repo };
      if (access.write) { patch.pushUser = who.username; await saveSecret('pushToken', who.secret); }
      patch.pullUser = who.username; await saveSecret('pullToken', who.secret);
      await saveSettings(patch);
    }
    return { ...access, username: who.username };
  });
  // Repository picker: lists what the signed-in account can see.
  function anySignIn(input) {
    const st = loadSettings();
    const host = input.registry || st.registry;
    if (input.user && input.token) return { host, username: input.user, secret: input.token, source: 'access token' };
    if (session.detected && session.detected.host === host) return { host, username: session.detected.username, secret: session.detected.secret, source: session.detected.source };
    const sec = loadSecrets();
    if (st.pushUser && sec.pushToken) return { host, username: st.pushUser, secret: sec.pushToken, source: 'saved access token' };
    if (st.pullUser && sec.pullToken) return { host, username: st.pullUser, secret: sec.pullToken, source: 'saved access token' };
    return { host, username: '', secret: '', source: '' };
  }
  handle('repos:list', async (input) => {
    let who = anySignIn(input);
    if (!who.secret) {
      const found = await dockerAuth.findDockerCredentials({ host: who.host });
      if (found) { session.detected = { ...found, host: who.host }; who = anySignIn(input); }
    }
    const recent = (loadSettings().recentRepos || []).filter((r) => r.registry === who.host);
    if (!who.secret) return { signedIn: false, username: '', source: '', repos: [], recent, message: 'Sign in to list your repositories. Recent repositories are still shown.' };
    let repos;
    if (dockerAuth.isDockerHub(who.host)) repos = await dockerAuth.listHubRepositories({ username: who.username, secret: who.secret });
    else {
      try { repos = await dockerAuth.listRegistryRepositories(new RegistryClient({ host: who.host, username: who.username, password: who.secret })); }
      catch (err) { return { signedIn: true, username: who.username, source: who.source, repos: [], recent, message: `This registry does not list repositories (${err.message}). Type the name instead.` }; }
    }
    return { signedIn: true, username: who.username, source: who.source, repos, recent, message: '' };
  });
  handle('repos:check', async (input) => {
    const who = anySignIn(input);
    const c = new RegistryClient({ host: who.host, username: who.username, password: who.secret });
    return dockerAuth.checkAccess(c, input.repository);
  });

  handle('catalog:create', async (input) => {
    const who = signInFrom(input);
    if (!who.username || !who.secret) throw new Error('Sign in first: use the saved Docker sign-in or enter a Docker ID and access token.');
    const namespace = (input.namespace || who.username).trim().toLowerCase();
    const name = String(input.name || '').trim().toLowerCase();
    const repo = `${namespace}/${name}`;
    const steps = [];
    const step = (id, state, detail = '') => { steps.push({ id, state, detail }); send('create:progress', { id, state, detail }); };
    if (dockerAuth.isDockerHub(who.host) && !input.skipHubCreate) {
      step('repository', 'running');
      const r = await dockerAuth.createHubRepository({ username: who.username, secret: who.secret, namespace, name, isPrivate: input.isPrivate !== false, description: 'Encrypted Lockbox Store catalog' });
      step('repository', 'done', r.created ? `Created ${r.repository} (${r.isPrivate ? 'private' : 'public'})` : `${r.repository} already exists`);
    } else {
      step('repository', 'done', 'This registry creates the repository on first upload.');
    }
    step('access', 'running');
    const c = new RegistryClient({ host: who.host, username: who.username, password: who.secret });
    const access = await dockerAuth.checkAccess(c, repo);
    if (!access.write) throw new Error(`The sign-in can read ${repo} but cannot upload to it. Use an access token with Read and Write scope.`);
    step('access', 'done', 'Read and write confirmed');
    step('catalog', 'running');
    const catalog = await lockbox.createCatalog({ client: c, repo, password: input.password, name: input.catalogName });
    step('catalog', 'done', `Encrypted catalog "${catalog.name}" written and read back`);
    await saveSettings({ registry: who.host, repository: repo, pushUser: who.username, pullUser: input.isPrivate === false ? '' : who.username });
    if (input.remember) {
      await saveSecret('pushToken', who.secret);
      if (input.isPrivate !== false) await saveSecret('pullToken', who.secret);
    }
    if (input.rememberPassword) await saveSecret('catalogPassword', input.password);
    session.password = input.password;
    await rememberRepo(who.host, repo);
    return { repository: repo, catalog, steps };
  });

  // Edit commands for text fields, run by the window's right-click menu.
  const EDIT = new Set(['cut', 'copy', 'paste', 'selectAll', 'undo', 'redo', 'delete']);
  handle('edit:command', async ({ cmd }) => { if (!EDIT.has(cmd) || !win || win.isDestroyed()) throw new Error('Unknown edit command.'); win.webContents[cmd](); return true; });
  handle('clipboard:write', async ({ text }) => { clipboard.writeText(String(text || '').slice(0, 100000)); return true; });
  handle('shell:open-external', async ({ url }) => {
    if (!/^https:\/\//.test(url)) throw new Error('Only https links can be opened.');
    await shell.openExternal(url);
    return true;
  });
}

// Screenshot mode for documentation: renders each workspace off screen and exits.
// LOCKBOX_CAPTURE=<folder> LOCKBOX_CAPTURE_THEME=light|dark npm start
async function captureAll(dir) {
  await fsp.mkdir(dir, { recursive: true });
  const theme = process.env.LOCKBOX_CAPTURE_THEME || 'light';
  const shots = [
    ['store', `window.__capture('store')`],
    ['builder', `window.__capture('builder')`],
    ['settings', `window.__capture('settings')`],
    ['accent-custom', `window.__capture('accent-custom')`],
    ['accent-rainbow', `window.__capture('accent-rainbow')`],
    ['accent-history', `window.__capture('accent-history')`],
    ['store-demo', `window.__capture('demo')`],
    ['install-success', `window.__capture('success')`],
    ['install-failure', `window.__capture('failure')`],
    ['phone-store', `window.__capture('demo')`, [390, 844]],
    ['builder-catalog', `window.__capture('catalog')`],
    ['builder-edit', `window.__capture('edit')`],
    ['builder-remove', `window.__capture('remove')`],
    ['store-installed', `window.__capture('installed')`],
    ['store-queue', `window.__capture('queue')`],
    ['phone-catalog', `window.__capture('catalog')`, [390, 844]],
    ['builder-test', `window.__capture('builder-test')`],
    ['docker-signin', `window.__capture('signin')`],
    ['create-catalog', `window.__capture('create')`],
    ['repo-picker', `window.__capture('repos')`],
    ['phone-builder', `window.__capture('builder')`, [390, 844]],
    ['clean-reminder', `window.__capture('clean-reminder')`],
    ['notifications', `window.__capture('notifications')`],
    ['super-confirm', `window.__capture('super-confirm')`],
    ['toasts', `window.__capture('toasts')`],
    ['context-menu', `window.__capture('context-menu')`],
    ['context-menu-settings', `window.__capture('context-menu-settings')`],
    ['phone-context-menu', `window.__capture('context-menu')`, [390, 844]],
    ['coming-soon', `window.__capture('coming-soon')`],
    ['coming-soon-failed', `window.__capture('coming-soon-failed')`],
    ['changelog', `window.__capture('changelog')`],
    ['changelog-calendar', `window.__capture('changelog-calendar')`],
    ['phone-changelog', `window.__capture('changelog')`, [390, 844]],
    ['phone-coming-soon', `window.__capture('coming-soon')`, [390, 844]],
    ['phone-notifications', `window.__capture('notifications')`, [390, 844]],
    ['phone-reminder', `window.__capture('clean-reminder')`, [390, 844]],
    ['wizard-done', `window.__capture('wizard-done')`],
    ['path-drop', `window.__capture('path-drop')`],
    ['path-drop-ok', `window.__capture('path-drop-ok')`],
    ['phone-path-drop', `window.__capture('path-drop')`, [390, 844]],
    ['phone-wizard-done', `window.__capture('wizard-done')`, [390, 844]],
    ['data-folders', `window.__capture('settings'); setTimeout(() => document.querySelector('#folders-tile').scrollIntoView({ block: 'start' }), 600)`, null, 1800],
    ['data-folders-phone', `window.__capture('settings'); setTimeout(() => document.querySelector('#folders-tile').scrollIntoView({ block: 'start' }), 600)`, [390, 844], 1800],
    ['folder-move', `window.__capture('settings'); setTimeout(() => window.lockbox.folders.get().then((r) => window.LockboxFolders.openMove('save', (r.value || r).profile.folder.replace(/[^\\\\/]+$/, 'Lockbox packages'))), 600)`, null, 2600],
    ['folder-history', `window.__capture('settings'); setTimeout(() => document.querySelector('#s-history').click(), 1500)`, null, 3000],
    ['schedules', `window.__capture('settings'); setTimeout(async () => { const seed = async () => { const S = window.lockbox.schedules; const v = await S.get(); if ((v.value || v).schedules.rules.length) return; await S.saveRule({ rule: { label: 'Night mode', enabled: true, startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'local' }, values: { theme: 'dark', sounds: false, funnyEn: 2 } } }); await S.saveRule({ rule: { label: 'Weekend colours', enabled: true, startTime: '09:00', endTime: '18:00', days: [0, 6], source: { kind: 'local' }, values: { accent: '#ff6f00', displayName: 'Weekend Store' } } }); await S.saveRule({ rule: { label: 'Movie time', enabled: true, startTime: '19:00', endTime: '23:30', days: 'all', source: { kind: 'ha', baseUrl: 'https://homeassistant.local:8123', entity: 'input_boolean.movie_time' }, values: { motion: false, sounds: false } } }); await S.saveRule({ rule: { label: 'Office policy', enabled: false, startTime: '08:00', endTime: '17:00', days: [1, 2, 3, 4, 5], source: { kind: 'api', url: 'https://example.com/lockbox-settings.json' }, values: {} } }); await window.lockboxSchedules.load(); }; await seed(); document.querySelector('#sc-tile').scrollIntoView({ block: 'start' }); }, 600)`, null, 3000],
    ['schedules-phone', `window.__capture('settings'); setTimeout(async () => { const seed = async () => { const S = window.lockbox.schedules; const v = await S.get(); if ((v.value || v).schedules.rules.length) return; await S.saveRule({ rule: { label: 'Night mode', enabled: true, startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'local' }, values: { theme: 'dark', sounds: false, funnyEn: 2 } } }); await S.saveRule({ rule: { label: 'Weekend colours', enabled: true, startTime: '09:00', endTime: '18:00', days: [0, 6], source: { kind: 'local' }, values: { accent: '#ff6f00', displayName: 'Weekend Store' } } }); await S.saveRule({ rule: { label: 'Movie time', enabled: true, startTime: '19:00', endTime: '23:30', days: 'all', source: { kind: 'ha', baseUrl: 'https://homeassistant.local:8123', entity: 'input_boolean.movie_time' }, values: { motion: false, sounds: false } } }); await S.saveRule({ rule: { label: 'Office policy', enabled: false, startTime: '08:00', endTime: '17:00', days: [1, 2, 3, 4, 5], source: { kind: 'api', url: 'https://example.com/lockbox-settings.json' }, values: {} } }); await window.lockboxSchedules.load(); }; await seed(); document.querySelector('#sc-tile').scrollIntoView({ block: 'start' }); }, 600)`, [390, 844], 3000],
    ['schedule-editor', `window.__capture('settings'); setTimeout(async () => { const seed = async () => { const S = window.lockbox.schedules; const v = await S.get(); if ((v.value || v).schedules.rules.length) return; await S.saveRule({ rule: { label: 'Night mode', enabled: true, startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'local' }, values: { theme: 'dark', sounds: false, funnyEn: 2 } } }); await S.saveRule({ rule: { label: 'Weekend colours', enabled: true, startTime: '09:00', endTime: '18:00', days: [0, 6], source: { kind: 'local' }, values: { accent: '#ff6f00', displayName: 'Weekend Store' } } }); await S.saveRule({ rule: { label: 'Movie time', enabled: true, startTime: '19:00', endTime: '23:30', days: 'all', source: { kind: 'ha', baseUrl: 'https://homeassistant.local:8123', entity: 'input_boolean.movie_time' }, values: { motion: false, sounds: false } } }); await S.saveRule({ rule: { label: 'Office policy', enabled: false, startTime: '08:00', endTime: '17:00', days: [1, 2, 3, 4, 5], source: { kind: 'api', url: 'https://example.com/lockbox-settings.json' }, values: {} } }); await window.lockboxSchedules.load(); }; await seed(); const v = await window.lockbox.schedules.get(); window.lockboxSchedules.openEditor((v.value || v).schedules.rules[2]); }, 600)`, null, 3000],
    ['dimsum', `window.__capture('settings'); setTimeout(async () => { document.querySelector('#ds-tile').scrollIntoView({ block: 'center' }); const r = await window.lockbox.dimsum.testLaunch({ draw: true, onboarded: true }); if (r.ok) window.dimSum.show(r.value, { stay: true }); }, 600)`, null, 45000],
    ['dimsum-phone', `window.__capture('settings'); setTimeout(async () => { document.querySelector('#ds-tile').scrollIntoView({ block: 'center' }); const r = await window.lockbox.dimsum.testLaunch({ draw: true, onboarded: true }); if (r.ok) window.dimSum.show(r.value, { stay: true }); }, 600)`, [390, 844], 20000],
    ['dimsum-nophoto', `window.__capture('settings'); setTimeout(async () => { document.querySelector('#ds-tile').scrollIntoView({ block: 'center' }); const r = await window.lockbox.dimsum.testLaunch({ draw: true, onboarded: true }); if (r.ok) window.dimSum.show({ ...r.value, image: null }, { stay: true }); }, 600)`, null, 45000],
    ['codename', `window.__capture('settings'); setTimeout(async () => { await window.changelogView.loadCodeName(); document.querySelector('#cl-tile').scrollIntoView({ block: 'center' }); }, 600)`, null, 2500],
    ['codename-phone', `window.__capture('settings'); setTimeout(async () => { await window.changelogView.loadCodeName(); document.querySelector('#cl-tile').scrollIntoView({ block: 'center' }); }, 600)`, [390, 844], 2500],
    ['school-off', `window.__capture('settings'); setTimeout(() => { document.querySelector('#school-tile').scrollIntoView({ block: 'start' }); }, 600)`, null, 2500],
    ['school-dialog', `window.__capture('settings'); setTimeout(() => { document.querySelector('#school-tile').scrollIntoView({ block: 'start' }); window.lockboxSchoolOpen('setup'); }, 600)`, null, 2500],
    ['school-on', `window.__capture('settings'); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); setTimeout(async () => { const S = window.lockbox.school; const u = (r) => r.value || r; let v = u(await S.get()); if (!v.credential.configured) v = u(await S.setAnswer({ kind: 'pin', answer: '2468' })); if (!v.on) v = u(await S.enable()); if (v.name !== 'Class time') await S.rename('Class time', '2468'); setTimeout(() => document.querySelector('#school-tile').scrollIntoView({ block: 'start' }), 400); }, 600)`, null, 4000],
    ['school-phone', `window.__capture('settings'); setTimeout(async () => { const S = window.lockbox.school; const u = (r) => r.value || r; let v = u(await S.get()); if (!v.credential.configured) v = u(await S.setAnswer({ kind: 'pin', answer: '2468' })); if (!v.on) v = u(await S.enable()); if (v.name !== 'Class time') await S.rename('Class time', '2468'); setTimeout(() => document.querySelector('#school-tile').scrollIntoView({ block: 'start' }), 400); }, 600)`, [390, 844], 4000],
    ['folder-backup', `window.__capture('settings'); setTimeout(() => window.LockboxFolders.openBackup(), 600)`, null, 2200],
    ['phone-settings', `window.__capture('settings'); setTimeout(() => document.querySelector('.funny-setting').scrollIntoView({ block: 'start' }), 600)`, [390, 844], 1800],
    ['web-builder', `window.__capture('web')`, [1600, 960], 3500],
    ['web-builder-host', `window.__capture('web-host')`, [1600, 960], 3500],
    ['web-builder-stores', `window.__capture('web-stores')`, [1600, 960], 3500],
    // Last on purpose: these make real renames in the capture's own data folder, so every
    // earlier screen still shows the shipped name.
    ['display-name', `window.__capture('display-name')`, null, 2500],
    ['phone-display-name', `window.__capture('display-name')`, [390, 844], 2500],
    // Personal wording with neutral example words, after every other screen for the same reason.
    ['personal-wording', `window.__capture('personal-wording')`, null, 2500],
    ['personal-wording-applied', `window.__capture('personal-wording-applied')`, null, 1400],
    ['phone-personal-wording', `window.__capture('personal-wording')`, [390, 844], 2500],
    // Fold choices are remembered, so these come last too.
    ['folds', `window.__capture('folds')`, null, 1400],
    ['phone-folds', `window.__capture('folds')`, [390, 844], 1400],
    ['guide', `window.__capture('guide')`, null, 1400],
    ['guide-name', `window.__capture('guide-name')`, null, 1400],
    ['phone-guide', `window.__capture('guide')`, [390, 844], 1400],
    ['guide-store', `window.__capture('guide-store')`, null, 1400],
    ['guide-changelog', `window.__capture('guide-changelog')`, null, 1400],
  ];
  // LOCKBOX_CAPTURE_ONLY=name1,name2 refreshes just those captures.
  const only = (process.env.LOCKBOX_CAPTURE_ONLY || '').split(',').filter(Boolean);
  for (const [name, js, size, wait] of shots.filter(([n]) => !only.length || only.includes(n))) {
    win.setContentSize(...(size || [1360, 880]));
    // The code name scenes show a released build's About tile with a sample record from the public catalog.
    const cnFile = path.join(app.getPath('userData'), 'release-code-name.json');
    if (name.startsWith('codename')) fs.writeFileSync(cnFile, JSON.stringify({ id: 'hk-dish-0001', en: 'Classic Har Gow', zh: '蝦餃', url: 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1/hk-dish-0001-classic-har-gow.png', altEn: 'Warm tea-house photograph of Classic Har Gow' }));
    else fs.rmSync(cnFile, { force: true });
    await win.webContents.executeJavaScript(`window.__captureTheme(${JSON.stringify(theme)}); ${js}`);
    await new Promise((r) => setTimeout(r, wait || 1200));
    // Captures are published, so this computer's own folder names are replaced with neutral ones in
    // every text, box and tooltip, including text the window writes later, and a capture that still
    // names the account is refused.
    const scrub = [[os.tmpdir(), 'D:\\Lockbox demo'], [os.homedir(), 'C:\\Users\\you']];
    const scrubJs = `((pairs, who) => {
      const fix = (v) => pairs.reduce((t, [a, b]) => t.split(a).join(b), String(v));
      const has = (v) => pairs.some(([a]) => String(v).includes(a));
      if (!window.__scrubOn) {
        window.__scrubOn = true;
        const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
        Object.defineProperty(HTMLInputElement.prototype, 'value', { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, has(v) ? fix(v) : v); } });
        new MutationObserver((list) => { for (const m of list) {
          if (m.type === 'characterData' && has(m.target.nodeValue)) m.target.nodeValue = fix(m.target.nodeValue);
          if (m.type === 'attributes' && has(m.target.getAttribute('title'))) m.target.title = fix(m.target.title);
          for (const n of m.addedNodes || []) { const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); if (n.nodeType === 3 && has(n.nodeValue)) n.nodeValue = fix(n.nodeValue); for (let t = w.nextNode(); t; t = w.nextNode()) if (has(t.nodeValue)) t.nodeValue = fix(t.nodeValue); }
        } }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title'] });
      }
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (has(n.nodeValue)) n.nodeValue = fix(n.nodeValue);
      for (const el of document.querySelectorAll('input, textarea')) if (has(el.value)) el.value = fix(el.value);
      for (const el of document.querySelectorAll('[title]')) if (has(el.title)) el.title = fix(el.title);
      const values = [...document.querySelectorAll('input, textarea')].map((e) => e.value).join(' ');
      const all = document.body.innerText + ' ' + values; const at = who ? all.toLowerCase().indexOf(who.toLowerCase()) : -1;
      return at < 0 ? '' : all.slice(Math.max(0, at - 60), at + 40).replace(/\\s+/g, ' ');
    })(${JSON.stringify(scrub)}, ${JSON.stringify(os.userInfo().username)})`;
    { const left = await win.webContents.executeJavaScript(scrubJs); if (left) throw new Error(`Capture ${name} still shows the account name (near: ${left.replace(new RegExp(os.userInfo().username, 'gi'), '***')}); not saved.`); }
    await win.webContents.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
    win.webContents.invalidate();
    await new Promise((r) => setTimeout(r, 300));
    const img = await win.webContents.capturePage();
    if (await win.webContents.executeJavaScript(scrubJs)) throw new Error(`Capture ${name} showed the account name while it was taken; not saved.`);
    await fsp.writeFile(path.join(dir, `${name}-${theme}.png`), img.toPNG());
    // LOCKBOX_CAPTURE_DOM=1 also saves the rendered screen markup, which the design boards are built from.
    // Dim sum photos point back at their public catalog address, so no photo is copied into the repository.
    if (process.env.LOCKBOX_CAPTURE_DOM === '1') {
      const dom = await win.webContents.executeJavaScript(`(() => { const live = document.body; const c = live.cloneNode(true); const L = live.querySelectorAll('select, input'); c.querySelectorAll('select, input').forEach((n, k) => { const o = L[k]; if (n.tagName === 'SELECT') { [...n.options].forEach((op, m) => op.toggleAttribute('selected', m === o.selectedIndex)); } else if (o.type === 'checkbox' || o.type === 'radio') n.toggleAttribute('checked', o.checked); else if (o.value) n.setAttribute('value', o.value); }); c.querySelectorAll('[hidden], script, dialog:not([open]), template').forEach((n) => n.remove()); c.querySelectorAll('img[data-public-src]').forEach((n) => n.setAttribute('src', n.dataset.publicSrc)); c.querySelectorAll(${JSON.stringify((name.includes('reminder') || name === 'toasts' || name.includes('context-menu')) ? '.skip' : '.skip, .toasts')}).forEach((n) => n.remove()); return c.innerHTML; })()`);
      await fsp.writeFile(path.join(dir, `${name}.dom.html`), dom);
    }
  }
  app.exit(0);
}

function createWindow() {
  const capture = process.env.LOCKBOX_CAPTURE || process.env.LOCKBOX_E2E;
  win = new BrowserWindow({
    show: !capture,
    paintWhenInitiallyHidden: true,
    width: 1360,
    height: 880,
    minWidth: 360,
    minHeight: 560,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    title: shownName(),
    backgroundColor: '#1b1b1f',
    autoHideMenuBar: true,
    webPreferences: { backgroundThrottling: !capture, additionalArguments: process.env.LOCKBOX_CAPTURE ? ['--lockbox-capture'] : process.env.LOCKBOX_E2E ? ['--lockbox-e2e'] : [], preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (capture) win.webContents.on('console-message', (e) => console.log(`[renderer] ${e.message || e}${e.sourceId ? ` (${path.basename(e.sourceId)}:${e.lineNumber})` : ''}`));
  if (process.env.LOCKBOX_E2E) win.webContents.once('did-finish-load', () => setTimeout(() => require('../test/e2e')(win, app).catch((e) => { console.error(e); app.exit(1); }), 800));
  if (process.env.LOCKBOX_CAPTURE) win.webContents.once('did-finish-load', () => setTimeout(() => captureAll(process.env.LOCKBOX_CAPTURE).catch((e) => { console.error(e); app.exit(1); }), 800));
}

// Updates start once the window exists. The installed app checks a few seconds
// after start and then every four hours while Automatic updates is on.
function startUpdates() {
  const squirrelInstalled = fs.existsSync(path.resolve(path.dirname(process.execPath), '..', 'Update.exe'));
  updater = createUpdater({ autoUpdater, packaged: app.isPackaged, squirrelInstalled, send: (st) => { if (win && !win.isDestroyed()) win.webContents.send('update:state', st); } });
  const enabled = loadSettings().autoUpdate !== false;
  updater.schedule(enabled);
  if (enabled) setTimeout(() => updater.check(), 8000).unref();
  setBuildWatch(loadSettings().buildWatch !== false);
}

// Builds on the way are read from the public build record. A GitHub CLI sign-in, when present,
// only adds the finished job log; its token never leaves this process.
function setBuildWatch(on) {
  const send = (v) => { if (win && !win.isDestroyed()) win.webContents.send('build:state', v); };
  if (!on) { if (buildWatch) buildWatch.stop(); buildWatch = null; send({ state: 'off' }); return; }
  if (buildWatch) return;
  buildWatch = createBuildWatch({ currentVersion: app.getVersion(), token: githubToken, send });
  setTimeout(() => { if (buildWatch) buildWatch.start(); }, 5000).unref();
}

// The clean-up reminder clock. It asks the window to show a reminder when one is due; the window shows it
// only when nothing important is on screen, and reports back so the time is recorded once.
let reminderTimer = null;
let reminderOn = false;
function reminderState() {
  const s = loadSettings();
  const st = readJson(reminderPath(), {});
  return { enabled: s.cleanReminder !== false, hours: s.cleanReminderHours, firstUse: st.firstUse, last: st.last };
}
function scheduleReminder() {
  clearTimeout(reminderTimer);
  const st = reminderState();
  const now = Date.now();
  const wait = reminder.isDue(st, now) ? 60 * 1000 : reminder.waitMs(st, now);
  reminderTimer = setTimeout(() => {
    if (reminder.isDue(reminderState(), Date.now())) send('reminder:due');
    scheduleReminder();
  }, wait);
  reminderTimer.unref();
}
function startReminder() {
  const st = readJson(reminderPath(), {});
  if (!Number.isFinite(st.firstUse)) {
    st.firstUse = Date.now();
    fs.mkdirSync(path.dirname(reminderPath()), { recursive: true });
    fs.writeFileSync(reminderPath(), JSON.stringify(st));
  }
  reminderOn = true;
  scheduleReminder();
}

const isolated = process.env.LOCKBOX_CAPTURE || process.env.LOCKBOX_E2E;
const squirrelEvent = squirrel.eventOf(process.argv);
if (squirrelEvent && squirrelEvent !== 'firstrun') {
  // The installer is running us: do the setup work for this event and quit without a window.
  const run = (file, args) => new Promise((resolve) => {
    const c = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true });
    c.on('close', resolve); c.on('error', resolve);
  });
  squirrel.handle(process.argv, { execPath: process.execPath, run }).finally(() => app.quit());
} else {
  // The profile folder: the default data folder, or the one chosen in Settings. A move chosen
  // before the last restart runs here, before Chromium opens any file in either folder.
  const home = isolated ? (process.env.LOCKBOX_PROFILE_HOME || path.join(os.tmpdir(), `lockbox-capture-${process.pid}`)) : app.getPath('userData');
  // A throwaway profile is named after the process id, and Windows reuses process ids, so a run
  // could otherwise inherit an earlier run's settings and history. Start it empty and remove it
  // when the run ends. A profile home given by the end-to-end test is left to the test.
  if (isolated && !process.env.LOCKBOX_PROFILE_HOME) {
    fs.rmSync(home, { recursive: true, force: true });
    // Earlier runs' throwaway profiles that could not be removed at exit (files still held) are
    // cleared here once they are a day old. Only folders this app names lockbox-capture-<pid>.
    try {
      for (const n of fs.readdirSync(os.tmpdir())) {
        if (!/^lockbox-capture-\d+$/.test(n)) continue;
        const p = path.join(os.tmpdir(), n);
        if (Date.now() - fs.statSync(p).mtimeMs > 24 * 3600 * 1000) fs.rmSync(p, { recursive: true, force: true });
      }
    } catch { /* best effort */ }
    const drop = () => { try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* best effort: files still held are cleared at the next start */ } };
    app.on('quit', drop);
    process.on('exit', drop); // app.exit() skips the quit event
  }
  if (isolated) app.setPath('userData', home);
  profileBoot = { home, ...dataFolders.applyPending(home) };
  if (path.resolve(profileBoot.folder).toLowerCase() !== path.resolve(home).toLowerCase()) app.setPath('userData', profileBoot.folder);
  if (isolated && process.env.LOCKBOX_PROFILE_PROBE) {
    process.stdout.write(`PROFILE:${JSON.stringify({ userData: app.getPath('userData'), lastResult: profileBoot.lastResult, unreachable: profileBoot.unreachable || '' })}
`);
    process.exit(0);
  }
  if (!isolated && !app.requestSingleInstanceLock()) app.quit();
  else {
    app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
    app.whenReady().then(() => { registerIpc(); createWindow(); folders.start().catch((err) => console.error('Profile folder start failed:', err.message)); schedules.start(); schoolMode.start().catch((err) => console.error('School mode start failed:', err.message)); if (!isolated) { startUpdates(); startReminder(); } });
    app.on('window-all-closed', () => app.quit());
  }
}
