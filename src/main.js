'use strict';
// Electron main process: owns the window, settings, protected secrets and all
// registry, encryption and install work. The renderer only talks through IPC.

const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');

const { RegistryClient } = require('./core/registry');
const lockbox = require('./core/lockbox');
const { listTree } = require('./core/tar');

const DEFAULTS = {
  language: 'en',
  theme: 'system',
  motion: true,
  sounds: true,
  registry: 'registry-1.docker.io',
  repository: '',
  pullUser: '',
  pushUser: '',
  rememberPassword: false,
  keepFiles: false,
  workFolder: '',
  onboarded: false,
};

let win;
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
const secretsPath = () => path.join(app.getPath('userData'), 'secrets.bin');

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

function loadSettings() { return { ...DEFAULTS, ...readJson(settingsPath(), {}) }; }

async function saveSettings(patch) {
  const allowed = Object.keys(DEFAULTS);
  const next = loadSettings();
  for (const [k, v] of Object.entries(patch || {})) if (allowed.includes(k)) next[k] = v;
  await fsp.mkdir(path.dirname(settingsPath()), { recursive: true });
  await fsp.writeFile(settingsPath(), JSON.stringify(next, null, 2));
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
  handle('settings:get', async () => ({ settings: loadSettings(), hasSaved: Object.keys(loadSecrets()), protectedStorage: safeStorage.isEncryptionAvailable() }));
  handle('settings:set', async (patch) => saveSettings(patch));
  handle('settings:reset', async () => { await fsp.rm(settingsPath(), { force: true }); return loadSettings(); });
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
    const catalog = await lockbox.readCatalog(client('pull', input), repo, pw);
    session.password = pw;
    if (input.remember) await saveSecret('catalogPassword', pw);
    return catalog || lockbox.emptyCatalog();
  });

  handle('catalog:lock', async () => { session.password = ''; return true; });

  handle('package:install', async ({ entry, repository }) => {
    const st = loadSettings();
    const repo = repository || st.repository;
    const workRoot = st.workFolder || path.join(os.tmpdir(), 'lockbox-install');
    const result = await lockbox.installPackage({
      client: client('pull'), repo, password: catalogPassword({}), entry, workRoot, keepFiles: st.keepFiles,
      onProgress: (p) => send('install:progress', { id: entry.id, ...p }),
    });
    if (Notification.isSupported()) {
      new Notification({ title: result.ok ? `${entry.name} installed` : `${entry.name} did not install`, body: `Exit code ${result.exitCode}`, silent: true }).show();
    }
    return result;
  });

  handle('builder:pick-folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });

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
      onProgress: (p) => send('publish:progress', p),
    });
    session.password = pw;
    return out;
  });

  handle('builder:remove', async ({ id, repository, password }) => {
    const st = loadSettings();
    return lockbox.removePackage({ client: client('push'), repo: repository || st.repository, password: catalogPassword({ password }), id });
  });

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
    ['store-demo', `window.__capture('demo')`],
    ['install-success', `window.__capture('success')`],
    ['install-failure', `window.__capture('failure')`],
    ['phone-store', `window.__capture('demo')`, [390, 844]],
  ];
  for (const [name, js, size] of shots) {
    win.setContentSize(...(size || [1360, 880]));
    await win.webContents.executeJavaScript(`window.__captureTheme(${JSON.stringify(theme)}); ${js}`);
    await new Promise((r) => setTimeout(r, 1200));
    win.webContents.invalidate();
    await new Promise((r) => setTimeout(r, 300));
    const img = await win.webContents.capturePage();
    await fsp.writeFile(path.join(dir, `${name}-${theme}.png`), img.toPNG());
  }
  app.exit(0);
}

function createWindow() {
  const capture = process.env.LOCKBOX_CAPTURE;
  win = new BrowserWindow({
    show: !capture,
    paintWhenInitiallyHidden: true,
    width: 1360,
    height: 880,
    minWidth: 360,
    minHeight: 560,
    title: 'Lockbox Store',
    backgroundColor: '#1b1b1f',
    autoHideMenuBar: true,
    webPreferences: { backgroundThrottling: !capture, additionalArguments: capture ? ['--lockbox-capture'] : [], preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  if (capture) win.webContents.on('console-message', (e) => console.log(`[renderer] ${e.message || e}`));
  if (capture) win.webContents.once('did-finish-load', () => setTimeout(() => captureAll(capture).catch((e) => { console.error(e); app.exit(1); }), 800));
}

if (process.env.LOCKBOX_CAPTURE) app.setPath('userData', path.join(os.tmpdir(), `lockbox-capture-${process.pid}`));
if (!process.env.LOCKBOX_CAPTURE && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { registerIpc(); createWindow(); });
  app.on('window-all-closed', () => app.quit());
}
