'use strict';
// Main-process service for the profile folder and the save folder: choosing, validating and
// moving them, keeping both as local Git repositories with commits at safe points, and the
// optional private remote backup of the profile folder. The renderer reaches it only through
// the IPC channels registered here.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const dataFolders = require('./core/data-folders');
const profileRepo = require('./core/profile-repo');
const remote = require('./core/profile-remote');
const { startDeviceSignIn } = require('./core/gh-device');
const cheapLfs = require('./core/cheap-lfs');

const AUTHOR = { name: 'Lockbox Store', email: 'profile@lockbox-store.local' };
const SAVE_MANIFEST = 'saved-packages.json';
const SYNC_FILE = 'profile-sync.json';
const DEBOUNCE_MS = 4000;
const SETTLE_MS = 1500;
const SEND_DELAY_MS = 30000;

const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

function createFolders({ app, handle, send, loadSettings, saveSettings, loadSecrets, saveSecret, githubToken, fetchImpl, isolated, boot }) {
  const profile = { home: boot.home, folder: boot.folder, unreachable: boot.unreachable || '', lastResult: boot.lastResult || null };
  // Test and capture runs keep the default save folder inside their own temporary space.
  const defaultSave = () => path.join(isolated ? path.join(boot.home, '..', `${path.basename(boot.home)}-documents`) : app.getPath('documents'), 'Lockbox Store');
  const saveFolder = () => loadSettings().saveFolder || defaultSave();
  const installDir = () => (app.isPackaged ? path.dirname(path.dirname(process.execPath)) : path.dirname(process.execPath));
  const systemDirs = () => [process.env.SystemRoot, process.env.windir, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData, process.platform !== 'win32' ? '/usr' : '', process.platform !== 'win32' ? '/etc' : ''].filter(Boolean);
  const syncPath = () => path.join(profile.folder, SYNC_FILE);
  const readSync = () => { try { return JSON.parse(fs.readFileSync(syncPath(), 'utf8')); } catch { return {}; } };
  const writeSync = (s) => fsp.writeFile(syncPath(), JSON.stringify({ ...readSync(), ...s }, null, 2)).catch(() => {});

  // Commits at safe points: a settled change, an idle pause after it, and a clean shutdown.
  let timer = null; let running = false; let again = false; const touched = new Set(); let sendTimer = null;
  function schedule(name) {
    if (name) touched.add(name);
    clearTimeout(timer);
    timer = setTimeout(() => { runSnapshot().catch(() => {}); }, DEBOUNCE_MS);
  }
  async function runSnapshot(message) {
    if (running) { again = true; return null; }
    running = true; clearTimeout(timer); timer = null;
    const names = [...touched]; touched.clear();
    try {
      const sha = await profileRepo.snapshot(profile.folder, { message: message || (names.length ? `Update ${names.sort().join(', ')}` : 'Update the profile folder'), author: AUTHOR, settleMs: message ? 0 : SETTLE_MS });
      if (sha === null && names.length && !message) {
        // Still settling: try again at the next safe point instead of catching a half-written file.
        for (const n of names) touched.add(n);
        timer = setTimeout(() => { runSnapshot().catch(() => {}); }, DEBOUNCE_MS);
      }
      if (sha) { send('profile:changed', { sha }); scheduleSend(); }
      return sha;
    } catch (err) {
      // A failed commit never fails what the person saved; it is reported, not thrown at them.
      console.error('Profile commit failed:', err.message);
      send('profile:commit-failed', { reason: err.message });
      return null;
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }
  let watcher = null;
  function watch() {
    try { watcher?.close(); } catch { /* closed */ }
    try {
      watcher = fs.watch(profile.folder, { persistent: false }, (_evt, name) => {
        if (!name || !/^[\w.-]+$/.test(name) || profileRepo.ignored(name) || name === '.gitignore') return;
        schedule(name);
      });
    } catch (err) { console.error('Profile folder watch failed:', err.message); }
  }

  function remoteSettings() {
    const r = loadSettings().profileRemote || {};
    return { kind: r.kind === 'github' || r.kind === 'gitlab' ? r.kind : '', repository: r.repository || '', gitlabUrl: r.gitlabUrl || '', gitlabProject: r.gitlabProject || '', includeSecrets: r.kind === 'gitlab' && r.includeSecrets === true, allowPublic: r.allowPublic === true, enabled: r.enabled === true };
  }
  function scheduleSend() {
    if (!remoteSettings().enabled) return;
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => { sendNow().catch(() => {}); }, SEND_DELAY_MS);
  }
  async function sendNow() {
    const r = remoteSettings();
    if (!r.kind) throw new Error('Choose GitHub or GitLab first.');
    const head = await profileRepo.headSha(path.join(profile.folder, '.git')).catch(() => null);
    if (!head) await runSnapshot('Start the profile history');
    const files = await profileRepo.remoteFiles(profile.folder, { includeSecrets: r.includeSecrets });
    const message = `Profile backup of local change ${String(await profileRepo.headSha(path.join(profile.folder, '.git'))).slice(0, 7)}`;
    try {
      const out = r.kind === 'github'
        ? await remote.sendGitHub({ repository: r.repository, token: githubToken, files, message, fetchImpl, allowPublic: r.allowPublic })
        : await remote.sendGitLab({ baseUrl: r.gitlabUrl, project: r.gitlabProject, token: loadSecrets().gitlabToken || '', files, message, fetchImpl, allowPublic: r.allowPublic });
      const state = { lastSentAt: new Date().toISOString(), lastSha: out.sha || readSync().lastSha || '', lastError: '', lastErrorAt: '', kind: r.kind, sentFiles: Object.keys(files).sort(), secretsSent: Object.keys(files).some((f) => profileRepo.SECRET_FILES.includes(f)) };
      await writeSync(state);
      send('remote:state', state);
      return { ...out, ...state };
    } catch (err) {
      const state = { lastError: err.message, lastErrorAt: new Date().toISOString() };
      await writeSync(state);
      send('remote:state', readSync());
      throw err;
    }
  }

  async function folderInfo(which) {
    if (which === 'profile') {
      const p = dataFolders.readPointer(profile.home);
      const old = p.oldFolder && !same(p.oldFolder, profile.folder) && fs.existsSync(p.oldFolder) ? p.oldFolder : '';
      const hist = await profileRepo.history(profile.folder, { limit: 1 }).catch(() => []);
      return {
        folder: profile.folder, default: profile.home, defaultLabel: process.platform === 'win32' ? '%APPDATA%\\Lockbox Store' : '$XDG_CONFIG_HOME/Lockbox Store', isDefault: same(profile.folder, profile.home),
        unreachable: profile.unreachable, lastResult: p.lastResult || null, oldFolder: old, oldRemovable: Boolean(old && p.lastResult?.ok && p.lastResult?.history?.ok !== false),
        pending: p.pending || null, sizeBytes: dataFolders.sizeOf(profile.folder), head: hist[0]?.sha || '', hasSecrets: profileRepo.hasSecrets(profile.folder),
      };
    }
    const st = loadSettings();
    const folder = saveFolder();
    const old = st.saveOldFolder && !same(st.saveOldFolder, folder) && fs.existsSync(st.saveOldFolder) ? st.saveOldFolder : '';
    return { folder, default: defaultSave(), defaultLabel: process.platform === 'win32' ? '%USERPROFILE%\\Documents\\Lockbox Store' : '~/Documents/Lockbox Store', isDefault: !st.saveFolder || same(folder, defaultSave()), exists: fs.existsSync(folder), oldFolder: old, oldRemovable: Boolean(old), sizeBytes: fs.existsSync(folder) ? dataFolders.sizeOf(folder) : 0 };
  }

  async function check(which, target, mode) {
    const current = which === 'profile' ? profile.folder : saveFolder();
    const other = which === 'profile' ? saveFolder() : profile.folder;
    if (target && same(target, current)) return { ok: false, code: 'CURRENT', reason: 'That is already where this folder is.' };
    const needBytes = mode === 'fresh' || !fs.existsSync(current) ? 0 : dataFolders.sizeOf(current);
    // Moving the profile back to its default place: the default folder holds the small pointer file.
    const r = await dataFolders.validateTarget({ target, other, installDir: installDir(), systemDirs: systemDirs(), needBytes, mode });
    return r;
  }

  async function apply(which, target, mode) {
    if (!['move', 'copy', 'fresh'].includes(mode)) throw new Error('Choose move, copy or start fresh.');
    const c = await check(which, target, mode);
    if (!c.ok) { const e = new Error(c.reason); e.code = c.code; throw e; }
    if (which === 'profile') {
      await runSnapshot('Before moving the profile folder');
      const p = dataFolders.readPointer(profile.home);
      dataFolders.writePointer(profile.home, { ...p, pending: { from: profile.folder, to: c.folder, mode, at: new Date().toISOString() } });
      return { restartNeeded: true, to: c.folder, mode };
    }
    const from = saveFolder();
    let result = { ok: true, mode, copied: 0, total: 0 };
    if (mode !== 'fresh' && fs.existsSync(from)) {
      result = { ...(await dataFolders.copyVerified(from, c.folder, { onProgress: (p) => send('folders:progress', { which, ...p }) })), mode };
      if (!result.ok) return { ...result, from, to: c.folder, kept: from };
    }
    await fsp.mkdir(c.folder, { recursive: true });
    await saveSettings({ saveFolder: same(c.folder, defaultSave()) ? '' : c.folder, saveOldFolder: mode === 'move' && fs.existsSync(from) ? from : '' });
    await recordSaveFolder('Start using this save folder');
    return { ...result, from, to: c.folder };
  }

  async function recordSaveFolder(message) {
    const dir = saveFolder();
    if (!fs.existsSync(dir)) return null;
    await profileRepo.ensureRepo(dir);
    return profileRepo.snapshot(dir, { message, author: AUTHOR });
  }

  // After a save into the save folder, its list of saved packages is updated and committed.
  async function recordSave(destDir, entry, result) {
    const dir = saveFolder();
    if (!dataFolders.inside(destDir, dir)) return;
    const file = path.join(dir, SAVE_MANIFEST);
    let list = [];
    try { list = JSON.parse(await fsp.readFile(file, 'utf8')); } catch { /* first save */ }
    if (!Array.isArray(list)) list = [];
    list.unshift({ name: String(entry.name || ''), version: String(entry.version || ''), folder: path.relative(dir, destDir) || '.', files: result.files || 0, savedAt: new Date().toISOString() });
    await fsp.writeFile(file, JSON.stringify(list.slice(0, 500), null, 2));
    await recordSaveFolder(`Save ${entry.name} ${entry.version}`).catch((err) => send('profile:commit-failed', { reason: err.message }));
  }

  async function removeOld(which) {
    const info = await folderInfo(which);
    if (!info.oldFolder || !info.oldRemovable) throw new Error('There is no verified old folder to remove.');
    const old = info.oldFolder;
    if (same(old, info.folder) || dataFolders.inside(info.folder, old)) throw new Error('The old folder holds the live one, so it cannot be removed.');
    if (which === 'profile') {
      if (same(old, profile.home)) {
        // The default folder keeps the small pointer file that says where the profile lives.
        for (const n of await fsp.readdir(old)) if (n !== dataFolders.POINTER) await fsp.rm(path.join(old, n), { recursive: true, force: true });
      } else await fsp.rm(old, { recursive: true, force: true });
      const p = dataFolders.readPointer(profile.home);
      dataFolders.writePointer(profile.home, { ...p, oldFolder: undefined, oldKeep: undefined });
    } else {
      await fsp.rm(old, { recursive: true, force: true });
      await saveSettings({ saveOldFolder: '' });
    }
    return { removed: old };
  }

  let signin = null;
  return {
    profile,
    recordSave,
    defaultSave,
    saveFolder,
    async start() {
      // A move done at this start: check that its Git history arrived intact before offering to remove the old folder.
      const p = dataFolders.readPointer(profile.home);
      if (p.lastResult?.ok && p.lastResult.from && p.lastResult.to && !p.lastResult.history && same(p.lastResult.to, profile.folder) && fs.existsSync(p.lastResult.from)) {
        const h = await dataFolders.verifyHistory(p.lastResult.from, p.lastResult.to);
        dataFolders.writePointer(profile.home, { ...p, lastResult: { ...p.lastResult, history: h } });
        profile.lastResult = { ...p.lastResult, history: h };
      }
      await profileRepo.ensureRepo(profile.folder);
      await runSnapshot('Start the app');
      watch();
      app.on('before-quit', (e) => {
        if (!timer && !touched.size) return;
        e.preventDefault();
        clearTimeout(timer); timer = null;
        const done = () => { touched.clear(); app.quit(); };
        Promise.race([runSnapshot('Save at shutdown'), new Promise((r) => setTimeout(r, 3000))]).finally(done);
      });
    },
    register() {
      handle('folders:get', async () => ({ profile: await folderInfo('profile'), save: await folderInfo('save'), remote: { ...remoteSettings(), sync: readSync(), gitlabTokenSaved: Boolean(loadSecrets().gitlabToken), lan: remote.isLanHost(remoteSettings().gitlabUrl) } }));
      handle('folders:check', async ({ which, target, mode }) => check(which === 'save' ? 'save' : 'profile', String(target || ''), mode || 'move'));
      handle('folders:apply', async ({ which, target, mode }) => apply(which === 'save' ? 'save' : 'profile', String(target || ''), mode));
      handle('folders:reset', async ({ which, mode }) => {
        const w = which === 'save' ? 'save' : 'profile';
        const target = w === 'profile' ? profile.home : defaultSave();
        return apply(w, target, mode || 'move');
      });
      handle('folders:cancel-pending', async () => {
        const p = dataFolders.readPointer(profile.home);
        dataFolders.writePointer(profile.home, { ...p, pending: undefined });
        return true;
      });
      handle('folders:restart', async () => {
        await runSnapshot('Before restarting');
        if (isolated) return { restarted: false, simulated: true };
        app.relaunch();
        setTimeout(() => app.exit(0), 50);
        return { restarted: true };
      });
      handle('folders:remove-old', async ({ which }) => removeOld(which === 'save' ? 'save' : 'profile'));
      // A chosen profile folder that could not be found at start.
      handle('folders:unreachable', async ({ action, target }) => {
        const p = dataFolders.readPointer(profile.home);
        if (action === 'default') { dataFolders.writePointer(profile.home, { ...p, profileFolder: undefined }); profile.unreachable = ''; return { restartNeeded: false }; }
        const r = await dataFolders.validateTarget({ target, other: saveFolder(), installDir: installDir(), systemDirs: systemDirs(), mode: 'fresh' });
        if (!r.ok) { const e = new Error(r.reason); e.code = r.code; throw e; }
        dataFolders.writePointer(profile.home, { ...p, profileFolder: r.folder });
        return { restartNeeded: true, to: r.folder };
      });
      handle('profile:history', async ({ which, limit }) => profileRepo.history(which === 'save' ? saveFolder() : profile.folder, { limit: Math.min(Number(limit) || 50, 200) }));
      handle('profile:restore', async ({ which, sha, file }) => {
        if (which !== 'save' && profileRepo.SECRET_FILES.includes(file)) throw new Error('Protected secrets are not restored from history here. Sign in again instead.');
        return profileRepo.restore(which === 'save' ? saveFolder() : profile.folder, { sha, file, author: AUTHOR });
      });
      handle('profile:commit-now', async () => runSnapshot('Saved from Settings'));
      handle('remote:signin', async () => {
        if (signin) signin.cancel();
        // End-to-end runs use a stand-in for the GitHub CLI that prints a code and approves it.
        const fake = process.env.LOCKBOX_E2E === '1' && process.env.LOCKBOX_GH_FAKE_CLI;
        const spawnImpl = fake ? (_gh, args, opts) => require('node:child_process').spawn(process.execPath, [fake, ...args], { ...opts, env: { ...opts.env, ELECTRON_RUN_AS_NODE: '1' } }) : undefined;
        signin = startDeviceSignIn({ ...(spawnImpl ? { spawnImpl } : {}), onCode: (c) => send('remote:signin-code', c) });
        signin.promise.then((r) => { signin = null; send('remote:signin-done', r); });
        return { started: true };
      });
      handle('remote:signin-cancel', async () => { if (signin) signin.cancel(); return true; });
      handle('remote:create', async ({ repository }) => cheapLfs.createPrivateRepository({ repository, token: githubToken, fetchImpl, description: 'Private backup of a Lockbox Store profile folder' }));
      handle('remote:save', async (input) => {
        const kind = input.kind === 'gitlab' ? 'gitlab' : input.kind === 'github' ? 'github' : '';
        const next = { kind, repository: String(input.repository || '').trim(), gitlabUrl: String(input.gitlabUrl || '').trim(), gitlabProject: String(input.gitlabProject || '').trim(), includeSecrets: false, allowPublic: input.allowPublic === true, enabled: input.enabled === true };
        if (kind === 'github' && !remote.REPOSITORY_RE.test(next.repository)) throw new Error('Enter the GitHub repository as owner/name.');
        if (kind === 'gitlab') {
          if (!/^https?:\/\//i.test(next.gitlabUrl)) throw new Error('Enter the GitLab address, starting with http:// or https://.');
          if (input.includeSecrets === true) {
            if (!remote.isLanHost(next.gitlabUrl)) throw new Error('Secrets can only be included for a GitLab on your own network.');
            next.includeSecrets = true;
          }
          if (typeof input.gitlabToken === 'string' && input.gitlabToken) await saveSecret('gitlabToken', input.gitlabToken);
        }
        await saveSettings({ profileRemote: next });
        return { ...remoteSettings(), sync: readSync() };
      });
      handle('remote:send-now', async () => sendNow());
    },
  };
}

module.exports = { createFolders, SAVE_MANIFEST };
