'use strict';
// Squirrel.Windows lifecycle events. Squirrel starts the app with one of these
// arguments while it installs, updates or removes it, and waits for the app to
// exit. The app must do its setup work and quit without opening a window.
//
// install / updated: Start menu and desktop shortcuts, plus a command on PATH.
// uninstall: remove the shortcuts and the command (only if it is still ours).
// obsolete: an older copy being replaced; just quit.

const path = require('node:path');
const fs = require('node:fs');

const EXE = 'lockbox-store.exe';
const COMMAND = 'lockbox-store.cmd';
const MARKER = 'rem Lockbox Store command (added by the installer)';

// The Squirrel root holds Update.exe and a stable launcher stub that always
// starts the newest installed version: %LOCALAPPDATA%\lockbox_store.
function paths(execPath, env) {
  const root = path.resolve(path.dirname(execPath), '..');
  const windowsApps = env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps') : '';
  return {
    root,
    update: path.join(root, 'Update.exe'),
    launcher: path.join(root, EXE),
    command: windowsApps ? path.join(windowsApps, COMMAND) : '',
  };
}

function commandText(launcher) {
  return `@echo off\r\n${MARKER}\r\n"${launcher}" %*\r\n`;
}

// Per-user WindowsApps is on PATH for every Windows 10 and 11 account, so
// typing `lockbox-store` in a new terminal starts the app without editing PATH.
function addCommand(p, io = fs) {
  if (!p.command) return false;
  io.mkdirSync(path.dirname(p.command), { recursive: true });
  io.writeFileSync(p.command, commandText(p.launcher));
  return true;
}

function removeCommand(p, io = fs) {
  if (!p.command) return false;
  let text = '';
  try { text = io.readFileSync(p.command, 'utf8'); } catch { return false; }
  if (!text.includes(MARKER)) return false; // someone else's file: leave it
  io.rmSync(p.command, { force: true });
  return true;
}

// Returns the event name when argv carries a Squirrel event, otherwise ''.
function eventOf(argv) {
  const a = (argv || []).find((x) => typeof x === 'string' && x.startsWith('--squirrel-'));
  if (!a) return '';
  const name = a.slice('--squirrel-'.length);
  return ['install', 'updated', 'uninstall', 'obsolete', 'firstrun'].includes(name) ? name : '';
}

// Runs the work for a lifecycle event. `run(file, args)` starts Update.exe and
// resolves when it exits. Returns true when the app must quit straight away.
async function handle(argv, { execPath, env = process.env, run, io = fs }) {
  const ev = eventOf(argv);
  if (!ev || ev === 'firstrun') return false;
  const p = paths(execPath, env);
  if (ev === 'install' || ev === 'updated') {
    await run(p.update, [`--createShortcut=${EXE}`, '--shortcut-locations=Desktop,StartMenu']).catch(() => {});
    try { addCommand(p, io); } catch { /* a missing command is reported by the app, never fatal to setup */ }
  } else if (ev === 'uninstall') {
    await run(p.update, [`--removeShortcut=${EXE}`, '--shortcut-locations=Desktop,StartMenu']).catch(() => {});
    try { removeCommand(p, io); } catch { /* nothing else to undo */ }
  }
  return true;
}

module.exports = { handle, eventOf, paths, commandText, addCommand, removeCommand, MARKER, COMMAND };
