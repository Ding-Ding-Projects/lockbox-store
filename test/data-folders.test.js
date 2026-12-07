'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const df = require('../src/core/data-folders');
const repo = require('../src/core/profile-repo');
const lg = require('../src/core/local-git');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lbs-df-'));
const hasGit = (() => { try { execFileSync('git', ['--version']); return true; } catch { return false; } })();
const author = { name: 'Lockbox Store', email: 'profile@lockbox-store.local' };
const git = (dir, args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });

test('a folder inside the install folder is refused and nothing changes', async () => {
  const root = tmp();
  const install = path.join(root, 'app');
  fs.mkdirSync(install);
  const r = await df.validateTarget({ target: path.join(install, 'data'), installDir: install, needBytes: 0 });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'INSTALL');
  assert.ok(!fs.existsSync(path.join(install, 'data')));
});

test('system folders, relative paths and nested folders are refused with a reason', async () => {
  const root = tmp();
  const sys = path.join(root, 'Windows');
  fs.mkdirSync(sys);
  assert.strictEqual((await df.validateTarget({ target: path.join(sys, 'x'), systemDirs: [sys] })).code, 'SYSTEM');
  assert.strictEqual((await df.validateTarget({ target: 'relative\\folder' })).code, 'RELATIVE');
  assert.strictEqual((await df.validateTarget({ target: '' })).code, 'EMPTY');
  const other = path.join(root, 'saves');
  assert.strictEqual((await df.validateTarget({ target: path.join(other, 'inner'), other })).code, 'NESTED');
  assert.strictEqual((await df.validateTarget({ target: root, other })).code, 'NESTED');
  assert.strictEqual((await df.validateTarget({ target: other, other })).code, 'SAME');
});

test('an unwritable folder and too little space are refused', async () => {
  const root = tmp();
  const r1 = await df.validateTarget({ target: path.join(root, 'new'), probe: async () => { throw Object.assign(new Error('no'), { code: 'EACCES' }); } });
  assert.strictEqual(r1.code, 'UNWRITABLE');
  const r2 = await df.validateTarget({ target: path.join(root, 'new'), needBytes: 100, freeBytes: async () => 10 });
  assert.strictEqual(r2.code, 'SPACE');
  const ok = await df.validateTarget({ target: path.join(root, 'new'), needBytes: 100, freeBytes: async () => 1e9 });
  assert.strictEqual(ok.ok, true, ok.reason);
  assert.ok(!fs.existsSync(path.join(root, 'new')), 'validation never creates the folder');
});

test('a folder that already holds files is refused for move and copy, allowed to use as is', async () => {
  const root = tmp();
  const full = path.join(root, 'full');
  fs.mkdirSync(full);
  fs.writeFileSync(path.join(full, 'x.txt'), 'x');
  assert.strictEqual((await df.validateTarget({ target: full, mode: 'move' })).code, 'NOT_EMPTY');
  assert.strictEqual((await df.validateTarget({ target: full, mode: 'fresh' })).ok, true);
});

test('a verified copy moves data and its Git history intact', async () => {
  const from = tmp();
  fs.writeFileSync(path.join(from, 'settings.json'), '{"a":1}');
  fs.mkdirSync(path.join(from, 'Local Storage'));
  fs.writeFileSync(path.join(from, 'Local Storage', 'leveldb.log'), 'abc');
  await repo.ensureRepo(from);
  await repo.snapshot(from, { message: 'First', author });
  const to = path.join(tmp(), 'moved');
  const result = df.copyVerifiedSync(from, to);
  assert.strictEqual(result.ok, true, result.reason);
  assert.strictEqual(fs.readFileSync(path.join(to, 'settings.json'), 'utf8'), '{"a":1}');
  assert.strictEqual(fs.readFileSync(path.join(to, 'Local Storage', 'leveldb.log'), 'utf8'), 'abc');
  const hist = await df.verifyHistory(from, to);
  assert.strictEqual(hist.ok, true, hist.reason);
  assert.ok(fs.existsSync(path.join(from, 'settings.json')), 'the old folder is kept');
});

test('a copy that fails part-way removes what it made and keeps the old folder live', async () => {
  const from = tmp();
  fs.writeFileSync(path.join(from, 'a.json'), '1');
  fs.writeFileSync(path.join(from, 'b.json'), '2');
  const to = path.join(tmp(), 'moved');
  let n = 0;
  const result = df.copyVerifiedSync(from, to, { copyFile: (s, d) => { n++; if (n === 2) throw new Error('disk full'); fs.copyFileSync(s, d); } });
  assert.strictEqual(result.ok, false);
  assert.match(result.reason, /disk full/);
  assert.strictEqual(result.copied, 1);
  assert.strictEqual(result.total, 2);
  assert.ok(!fs.existsSync(to) || fs.readdirSync(to).length === 0, 'partial copy removed');
  assert.ok(fs.existsSync(path.join(from, 'a.json')));
});

test('an async copy reports progress and verifies every byte', async () => {
  const from = tmp();
  for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(from, `f${i}.bin`), Buffer.alloc(1000, i));
  const to = path.join(tmp(), 'moved');
  const seen = [];
  const r = await df.copyVerified(from, to, { onProgress: (p) => seen.push(p) });
  assert.strictEqual(r.ok, true, r.reason);
  assert.strictEqual(r.total, 5);
  assert.strictEqual(seen.at(-1).done, 5);
  assert.strictEqual(seen.at(-1).bytes, 5000);
});

test('the pointer records the chosen folder and reports one that has become unreachable', () => {
  const home = tmp();
  const elsewhere = path.join(tmp(), 'profile');
  fs.mkdirSync(elsewhere);
  df.writePointer(home, { profileFolder: elsewhere });
  assert.strictEqual(df.resolveProfile(home).folder, elsewhere);
  fs.rmSync(elsewhere, { recursive: true });
  const r = df.resolveProfile(home);
  assert.strictEqual(r.folder, home);
  assert.strictEqual(r.unreachable, elsewhere);
});

test('a pending move runs at start, switches the pointer and keeps the old folder', async () => {
  const home = tmp();
  fs.writeFileSync(path.join(home, 'settings.json'), '{"x":2}');
  const to = path.join(tmp(), 'next');
  df.writePointer(home, { pending: { from: home, to, mode: 'move' } });
  const r = df.applyPending(home);
  assert.strictEqual(r.folder, to);
  assert.strictEqual(r.lastResult.ok, true);
  assert.strictEqual(fs.readFileSync(path.join(to, 'settings.json'), 'utf8'), '{"x":2}');
  assert.strictEqual(df.readPointer(home).pending, undefined);
  assert.strictEqual(df.readPointer(home).oldFolder, home);
  assert.ok(!fs.existsSync(path.join(to, df.POINTER)), 'the pointer stays in the default folder only');
});

test('a fresh profile folder becomes a Git repository whose ignore file keeps caches, locks and logs out', { skip: !hasGit && 'git is not installed here' }, async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"a":1}\n');
  fs.writeFileSync(path.join(dir, 'secrets.bin'), Buffer.from([1, 2, 3]));
  fs.writeFileSync(path.join(dir, 'app.log'), 'noise');
  fs.writeFileSync(path.join(dir, 'lockfile'), '');
  fs.mkdirSync(path.join(dir, 'GPUCache'));
  fs.writeFileSync(path.join(dir, 'GPUCache', 'data_0'), 'x');
  await repo.ensureRepo(dir);
  const sha = await repo.snapshot(dir, { message: 'Settings changed', author });
  assert.match(sha, /^[0-9a-f]{40}$/);
  const tracked = git(dir, ['ls-files']).trim().split('\n').sort();
  assert.deepStrictEqual(tracked, ['.gitignore', 'secrets.bin', 'settings.json']);
  assert.strictEqual(git(dir, ['status', '--porcelain']).trim(), '', 'nothing left untracked or modified');
  git(dir, ['fsck', '--strict']);
  assert.strictEqual(await repo.snapshot(dir, { message: 'No change', author }), null, 'no empty commit');
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"a":2}\n');
  await repo.snapshot(dir, { message: 'Settings changed again', author });
  assert.deepStrictEqual(git(dir, ['log', '--format=%s']).trim().split('\n'), ['Settings changed again', 'Settings changed']);
  assert.strictEqual(git(dir, ['status', '--porcelain']).trim(), '');
});

test('an existing Git repository is reused as it is and its other files are carried forward', { skip: !hasGit && 'git is not installed here' }, async () => {
  const dir = tmp();
  git(dir, ['init', '-q', '-b', 'main']);
  fs.mkdirSync(path.join(dir, 'notes'));
  fs.writeFileSync(path.join(dir, 'notes', 'a.txt'), 'mine');
  git(dir, ['add', '.']);
  git(dir, ['-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'Mine']);
  const before = git(dir, ['rev-parse', 'HEAD']).trim();
  await repo.ensureRepo(dir);
  fs.writeFileSync(path.join(dir, 'settings.json'), '{}');
  await repo.snapshot(dir, { message: 'Add settings', author });
  assert.strictEqual(git(dir, ['rev-parse', 'HEAD~1']).trim(), before, 'history kept, one commit appended');
  assert.ok(git(dir, ['ls-files']).includes('notes/a.txt'));
});

test('a file written in the last moment is left for the next safe point', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{}');
  await repo.ensureRepo(dir);
  const sha = await repo.snapshot(dir, { message: 'x', author, settleMs: 60000 });
  assert.strictEqual(sha, null);
  assert.ok(await repo.snapshot(dir, { message: 'x', author, settleMs: 0 }));
});

test('what goes to a remote leaves secret files out unless they are explicitly included', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{}');
  fs.writeFileSync(path.join(dir, 'secrets.bin'), 'enc');
  await repo.ensureRepo(dir);
  await repo.snapshot(dir, { message: 'x', author });
  const out = await repo.remoteFiles(dir, { includeSecrets: false });
  assert.deepStrictEqual(Object.keys(out).sort(), ['.gitignore', 'settings.json']);
  const all = await repo.remoteFiles(dir, { includeSecrets: true });
  assert.ok('secrets.bin' in all);
  assert.strictEqual(repo.hasSecrets(dir), true);
});

test('restoring a file appends a commit and never rewrites history', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"v":1}');
  await repo.ensureRepo(dir);
  const first = await repo.snapshot(dir, { message: 'one', author });
  fs.writeFileSync(path.join(dir, 'settings.json'), '{"v":2}');
  await repo.snapshot(dir, { message: 'two', author });
  await repo.restore(dir, { sha: first, file: 'settings.json', author });
  assert.strictEqual(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'), '{"v":1}');
  const l = await repo.history(dir);
  assert.strictEqual(l.length, 3);
  assert.match(l[0].message, /Restore settings\.json/);
  assert.deepStrictEqual(l[0].changed, ['settings.json']);
  assert.strictEqual((await lg.log(path.join(dir, '.git'))).length, 3);
});

// Guard for the Settings rows: a folder row must never be a typed-path-only field.
test('every data folder row has a Browse button, a default and a reset beside its box', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'index.html'), 'utf8');
  const rows = [...html.matchAll(/<div class="folder-row" id="fr-(\w+)">([\s\S]*?)<p class="fr-state"/g)];
  assert.deepStrictEqual(rows.map((r) => r[1]).sort(), ['profile', 'save']);
  for (const [, w, body] of rows) {
    assert.match(body, new RegExp(`<input id="s-${w}"`), `${w} row has no path box`);
    assert.match(body, new RegExp(`id="s-${w}-browse"`), `${w} row is typed-path-only: no Browse button`);
    assert.match(body, new RegExp(`id="s-${w}-default"`), `${w} row does not show its default`);
    assert.match(body, new RegExp(`id="s-${w}-reset"`), `${w} row has no reset to default`);
  }
});
