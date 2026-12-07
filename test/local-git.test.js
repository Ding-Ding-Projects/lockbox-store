'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const lg = require('../src/core/local-git');

const author = { name: 'Lockbox Store', email: 'history@lockbox-store.local' };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lbs-git-'));
const hasGit = (() => { try { execFileSync('git', ['--version']); return true; } catch { return false; } })();

test('every change is its own append-only commit, newest first', async () => {
  const dir = path.join(tmp(), 'history.git');
  const a = await lg.commit(dir, { files: { 'display-name.json': '{"name":"Box"}\n' }, message: 'Rename the app to Box', author });
  const b = await lg.commit(dir, { files: { 'display-name.json': '{"name":""}\n' }, message: 'Reset the app name', author });
  assert.notStrictEqual(a, b);
  const l = await lg.log(dir);
  assert.deepStrictEqual(l.map((c) => c.message), ['Reset the app name', 'Rename the app to Box']);
  assert.strictEqual(l[0].parent, a);
  assert.strictEqual(l[1].parent, null);
  assert.strictEqual(l[1].files['display-name.json'], '{"name":"Box"}\n');
  assert.strictEqual(await lg.headCommit(dir), b);
});

test('an interrupted write leaves the branch on the last complete commit', async () => {
  const dir = path.join(tmp(), 'history.git');
  const a = await lg.commit(dir, { files: { 'x.json': '1' }, message: 'one', author });
  fs.writeFileSync(path.join(dir, 'refs', 'heads', 'main.lock'), 'garbage');
  assert.strictEqual(await lg.headCommit(dir), a);
  const b = await lg.commit(dir, { files: { 'x.json': '2' }, message: 'two', author });
  assert.strictEqual((await lg.log(dir))[0].sha, b);
});

test('the repository is real Git that ordinary Git can read and verify', { skip: !hasGit && 'git is not installed here' }, async () => {
  const dir = path.join(tmp(), 'history.git');
  await lg.commit(dir, { files: { 'display-name.json': '{"name":"Box"}\n' }, message: 'Rename the app to Box', author });
  await lg.commit(dir, { files: { 'display-name.json': '{"name":"Crate"}\n' }, message: 'Rename the app to Crate', author });
  const out = execFileSync('git', ['--git-dir', dir, 'log', '--format=%s|%an'], { encoding: 'utf8' }).trim().split('\n');
  assert.deepStrictEqual(out, ['Rename the app to Crate|Lockbox Store', 'Rename the app to Box|Lockbox Store']);
  execFileSync('git', ['--git-dir', dir, 'fsck', '--strict'], { encoding: 'utf8' });
  assert.strictEqual(execFileSync('git', ['--git-dir', dir, 'show', 'main:display-name.json'], { encoding: 'utf8' }), '{"name":"Crate"}\n');
});

test('odd file names are refused', async () => {
  const dir = path.join(tmp(), 'history.git');
  await assert.rejects(lg.commit(dir, { files: { '../x': '1' }, message: 'm', author }), /Unsupported file name/);
});
