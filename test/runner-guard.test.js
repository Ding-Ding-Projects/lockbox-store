'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { runInstaller } = require('../src/core/runner');

// A child process stand-in: exits with `code` after `ms`, or never when ms is null.
function fakeChild(code, ms) {
  const c = new EventEmitter();
  c.pid = 4242; c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
  c.killed = false; c.kill = () => { c.killed = true; c.emit('close', null); };
  if (ms != null) setTimeout(() => { c.emit('exit', code); c.emit('close', code); }, ms);
  return c;
}

test('install only finishes, and says so, when Windows never reports the started programs', async () => {
  const spawned = [];
  const spawnImpl = (file) => { const c = spawned.length === 0 ? fakeChild(0, 5) : fakeChild(0, null); spawned.push({ file, c }); return c; };
  const out = [];
  const t0 = Date.now();
  const r = await runInstaller({ filesDir: '.', command: 'setup.exe', args: '/S', noLaunch: true, closeTimeoutMs: 200, onOutput: (t, s) => out.push([s, t]), spawnImpl });
  assert.equal(r.ok, true, 'the install itself still succeeded');
  assert.equal(r.closeFailed, true);
  assert.deepEqual(r.closedAfter, []);
  assert.ok(Date.now() - t0 < 5000, 'did not wait for the stalled process list');
  assert.equal(spawned[1].file, 'powershell.exe');
  assert.equal(spawned[1].c.killed, true, 'the stalled check was stopped');
  assert.ok(out.some(([s, t]) => s === 'stderr' && /nothing was closed/.test(t)));
});

test('install only reports a failed process list instead of claiming nothing started', async () => {
  let n = 0;
  const spawnImpl = () => {
    if (n++ === 0) return fakeChild(0, 5);
    const c = fakeChild(0, null);
    setTimeout(() => { c.stdout.emit('data', Buffer.from('LOCKBOX-CLOSE-FAILED\r\n')); c.emit('close', 0); }, 10);
    return c;
  };
  const r = await runInstaller({ filesDir: '.', command: 'setup.exe', args: '', noLaunch: true, closeTimeoutMs: 2000, spawnImpl });
  assert.equal(r.ok, true);
  assert.equal(r.closeFailed, true);
});
