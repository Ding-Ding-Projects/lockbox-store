'use strict';
// App updates through Squirrel.Windows. Every release on GitHub carries RELEASES
// and the full package, and "latest/download" always points at the newest one,
// so that address is a complete Squirrel feed. Updates download in the background
// and apply on the next restart; nothing restarts the app without the person.

const FEED = 'https://github.com/Ding-Ding-Projects/lockbox-store/releases/latest/download';
const EVERY = 4 * 60 * 60 * 1000;

// States shown in Settings: idle, checking, downloading, ready, none, error, unsupported.
function createUpdater({ autoUpdater, packaged, squirrelInstalled, send, now = () => Date.now() }) {
  let state = { state: packaged && squirrelInstalled ? 'idle' : 'unsupported', at: 0, message: '' };
  let timer = null;
  const set = (patch) => { state = { ...state, ...patch, at: now() }; send(state); };
  if (state.state === 'unsupported') {
    state.message = packaged ? 'this copy was not installed with the installer.' : 'they work in the installed app, not in a development run.';
  } else {
    autoUpdater.setFeedURL({ url: FEED });
    autoUpdater.on('checking-for-update', () => set({ state: 'checking', message: '' }));
    autoUpdater.on('update-available', () => set({ state: 'downloading', message: '' }));
    autoUpdater.on('update-not-available', () => set({ state: 'none', message: '' }));
    autoUpdater.on('update-downloaded', (_e, notes, name) => set({ state: 'ready', message: name || '' }));
    autoUpdater.on('error', (e) => set({ state: 'error', message: String((e && e.message) || e).slice(0, 300) }));
  }
  const supported = () => state.state !== 'unsupported';
  return {
    get: () => state,
    check() {
      if (!supported() || state.state === 'checking' || state.state === 'downloading' || state.state === 'ready') return state;
      try { autoUpdater.checkForUpdates(); } catch (e) { set({ state: 'error', message: String(e.message || e) }); }
      return state;
    },
    schedule(enabled) {
      clearInterval(timer); timer = null;
      if (!supported() || !enabled) return;
      timer = setInterval(() => this.check(), EVERY);
      if (timer.unref) timer.unref();
    },
    restart() { if (state.state === 'ready') autoUpdater.quitAndInstall(); return state.state === 'ready'; },
  };
}

module.exports = { createUpdater, FEED, EVERY };
