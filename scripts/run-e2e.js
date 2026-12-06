'use strict';
// Runs the end-to-end check in the real Electron window, hidden.
const { spawnSync } = require('node:child_process');
const electron = require('electron');
const r = spawnSync(electron, ['.'], { stdio: 'inherit', env: { ...process.env, LOCKBOX_E2E: '1' }, cwd: require('node:path').join(__dirname, '..') });
process.exit(r.status ?? 1);
