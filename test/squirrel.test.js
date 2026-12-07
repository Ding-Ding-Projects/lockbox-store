'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const squirrel = require('../src/core/squirrel');
const { createUpdater } = require('../src/core/updates');
const { EventEmitter } = require('node:events');

function fixture() {
  const local = fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-sq-'));
  const exe = path.join(local, 'lockbox_store', 'app-0.2.5', 'lockbox-store.exe');
  return { local, exe, env: { LOCALAPPDATA: local } };
}

test('installer events create shortcuts and a command on PATH, and uninstall removes only ours', async () => {
  const f = fixture();
  const calls = [];
  const run = async (file, args) => { calls.push([path.basename(file), ...args]); };
  assert.equal(squirrel.eventOf(['x', '--squirrel-install', '0.2.5']), 'install');
  assert.equal(squirrel.eventOf(['x']), '');
  assert.equal(await squirrel.handle(['x', '--squirrel-firstrun'], { execPath: f.exe, env: f.env, run }), false);

  assert.equal(await squirrel.handle(['x', '--squirrel-install', '0.2.5'], { execPath: f.exe, env: f.env, run }), true);
  assert.deepEqual(calls[0], ['Update.exe', '--createShortcut=lockbox-store.exe', '--shortcut-locations=Desktop,StartMenu']);
  const cmd = path.join(f.local, 'Microsoft', 'WindowsApps', 'lockbox-store.cmd');
  const text = fs.readFileSync(cmd, 'utf8');
  assert.match(text, /lockbox_store\\lockbox-store\.exe" %\*/, 'the command starts the stable launcher, not one version folder');

  assert.equal(await squirrel.handle(['x', '--squirrel-uninstall', '0.2.5'], { execPath: f.exe, env: f.env, run }), true);
  assert.deepEqual(calls[1], ['Update.exe', '--removeShortcut=lockbox-store.exe', '--shortcut-locations=Desktop,StartMenu']);
  assert.equal(fs.existsSync(cmd), false);

  // A command file with the same name that someone else wrote is left alone.
  fs.writeFileSync(cmd, '@echo off\r\necho not ours\r\n');
  await squirrel.handle(['x', '--squirrel-uninstall'], { execPath: f.exe, env: f.env, run });
  assert.equal(fs.existsSync(cmd), true);

  // A failing Update.exe never stops setup from finishing.
  assert.equal(await squirrel.handle(['x', '--squirrel-updated'], { execPath: f.exe, env: f.env, run: async () => { throw new Error('no'); } }), true);
});

test('updates are reported honestly and the app only restarts when asked', () => {
  const sent = [];
  const au = new EventEmitter();
  au.setFeedURL = (o) => { au.feed = o.url; };
  let checks = 0; let restarted = 0;
  au.checkForUpdates = () => { checks++; };
  au.quitAndInstall = () => { restarted++; };

  const dev = createUpdater({ autoUpdater: au, packaged: false, squirrelInstalled: false, send: (s) => sent.push(s) });
  assert.equal(dev.get().state, 'unsupported');
  dev.check();
  assert.equal(checks, 0);

  const u = createUpdater({ autoUpdater: au, packaged: true, squirrelInstalled: true, send: (s) => sent.push(s.state) });
  assert.match(au.feed, /releases\/latest\/download$/);
  assert.equal(u.restart(), false, 'no restart before an update is downloaded');
  u.check();
  assert.equal(checks, 1);
  au.emit('checking-for-update');
  au.emit('update-available');
  au.emit('update-downloaded', {}, '', 'lockbox_store 0.2.14');
  assert.deepEqual(sent, ['checking', 'downloading', 'ready']);
  u.check();
  assert.equal(checks, 1, 'no second check while an update waits');
  assert.equal(u.restart(), true);
  assert.equal(restarted, 1);
});
