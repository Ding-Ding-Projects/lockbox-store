'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const remote = require('../src/core/profile-remote');
const { startDeviceSignIn } = require('../src/core/gh-device');
const { fakeGitHub } = require('./fake-github');

const files = { '.gitignore': '/*/\n', 'settings.json': '{"a":1}' };

test('a private GitHub repository gets one verified commit, then nothing when unchanged', async () => {
  const gh = fakeGitHub();
  const repo = gh.addRepo('alice/profile');
  const r1 = await remote.sendGitHub({ repository: 'alice/profile', token: gh.token, files, message: 'Profile backup', fetchImpl: gh.fetchImpl });
  assert.strictEqual(r1.unchanged, false);
  assert.strictEqual(repo.git.refs.main, r1.sha);
  const r2 = await remote.sendGitHub({ repository: 'alice/profile', token: gh.token, files, message: 'Profile backup', fetchImpl: gh.fetchImpl });
  assert.strictEqual(r2.unchanged, true);
  const r3 = await remote.sendGitHub({ repository: 'alice/profile', token: gh.token, files: { ...files, 'settings.json': '{"a":2}' }, message: 'Profile backup', fetchImpl: gh.fetchImpl });
  assert.strictEqual(repo.git.objects.get(r3.sha).parents[0], r1.sha, 'built on the remote head, never forced');
  assert.ok(!gh.state.requests.some((x) => x.includes('force')));
});

test('a public GitHub repository is refused unless chosen explicitly', async () => {
  const gh = fakeGitHub();
  gh.addRepo('alice/open', { isPrivate: false });
  await assert.rejects(remote.sendGitHub({ repository: 'alice/open', token: gh.token, files, message: 'x', fetchImpl: gh.fetchImpl }), (e) => e.code === 'PUBLIC');
  const ok = await remote.sendGitHub({ repository: 'alice/open', token: gh.token, files, message: 'x', fetchImpl: gh.fetchImpl, allowPublic: true });
  assert.strictEqual(ok.unchanged, false);
});

test('signing out shows as a sign-in problem, not a success', async () => {
  const gh = fakeGitHub();
  gh.addRepo('alice/profile');
  await assert.rejects(remote.sendGitHub({ repository: 'alice/profile', token: async () => '', files, message: 'x', fetchImpl: gh.fetchImpl }), (e) => e.code === 'SIGNIN');
  await assert.rejects(remote.sendGitHub({ repository: 'alice/profile', token: 'wrong', files, message: 'x', fetchImpl: gh.fetchImpl }), (e) => e.code === 'SIGNIN');
});

function fakeGitLab({ token = 'gl-token', visibility = 'private' } = {}) {
  const state = { files: new Map(), commits: [], visibility };
  const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });
  async function fetchImpl(url, opts = {}) {
    if (opts.headers['PRIVATE-TOKEN'] !== token) return reply(401, { message: '401 Unauthorized' });
    const u = new URL(url);
    const p = decodeURIComponent(u.pathname);
    if (p === '/api/v4/projects/home/profile') return reply(200, { visibility: state.visibility, default_branch: state.commits.length ? 'main' : null });
    if (p === '/api/v4/projects/home/profile/repository/tree') return reply(200, [...state.files].map(([path, bytes]) => ({ path, type: 'blob', id: remote.blobSha(bytes) })));
    if (p === '/api/v4/projects/home/profile/repository/commits' && opts.method === 'POST') {
      const d = JSON.parse(opts.body);
      for (const a of d.actions) { if (a.action === 'delete') state.files.delete(a.file_path); else state.files.set(a.file_path, Buffer.from(a.content, 'base64')); }
      const id = `c${state.commits.length + 1}`.padEnd(40, '0');
      state.commits.push({ id, actions: d.actions });
      return reply(201, { id });
    }
    if (p === '/api/v4/projects/home/profile/repository/branches/main') return reply(200, { commit: { id: state.commits.at(-1)?.id } });
    return reply(404, { message: 'no route' });
  }
  return { fetchImpl, state };
}

test('a GitLab on the home network gets a verified commit with only changed files', async () => {
  const gl = fakeGitLab();
  const opts = { baseUrl: 'http://gitlab.local:8929', project: 'home/profile', token: 'gl-token', message: 'Profile backup', fetchImpl: gl.fetchImpl };
  const r1 = await remote.sendGitLab({ ...opts, files });
  assert.strictEqual(r1.unchanged, false);
  assert.deepStrictEqual(gl.state.commits[0].actions.map((a) => a.action), ['create', 'create']);
  assert.strictEqual((await remote.sendGitLab({ ...opts, files })).unchanged, true);
  await remote.sendGitLab({ ...opts, files: { 'settings.json': '{"a":9}' } });
  assert.deepStrictEqual(gl.state.commits[1].actions.map((a) => `${a.action} ${a.file_path}`).sort(), ['delete .gitignore', 'update settings.json']);
});

test('a public GitLab project is refused unless chosen explicitly', async () => {
  const gl = fakeGitLab({ visibility: 'public' });
  await assert.rejects(remote.sendGitLab({ baseUrl: 'http://gitlab.local', project: 'home/profile', token: 'gl-token', files, message: 'x', fetchImpl: gl.fetchImpl }), (e) => e.code === 'PUBLIC');
});

test('only addresses on the home network count as local', () => {
  for (const u of ['http://gitlab.local', 'http://nas', 'http://localhost:8929', 'https://box.home.arpa']) assert.ok(remote.isLanHost(u), u);
  for (const u of ['https://gitlab.com', 'http://8.8.8.8', 'ftp://nas', 'not a url', 'http://172.40.0.1']) assert.ok(!remote.isLanHost(u), u);
  for (const [a, b] of [[10, 0], [127, 0], [172, 16], [172, 31], [192, 168]]) assert.ok(remote.isPrivateIPv4(a, b), `${a}.${b}`);
  for (const [a, b] of [[8, 8], [172, 15], [172, 32], [192, 169], [11, 0]]) assert.ok(!remote.isPrivateIPv4(a, b), `${a}.${b}`);
});

function fakeSpawn(script) {
  return () => {
    const c = new EventEmitter();
    c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.stdin = new PassThrough();
    c.kill = () => { c.killed = true; setImmediate(() => c.emit('close', null)); };
    setImmediate(() => script(c));
    return c;
  };
}

test('the GitHub sign-in shows the code and link from the CLI and reports approval', async () => {
  let shown = null;
  const s = startDeviceSignIn({ spawnImpl: fakeSpawn((c) => { c.stderr.write('! One-time code (AB12-CD34) copied to clipboard\nOpen this URL to continue in your web browser: https://github.com/login/device\n'); setTimeout(() => c.emit('close', 0), 10); }), onCode: (x) => { shown = x; } });
  const r = await s.promise;
  assert.deepStrictEqual(shown, { code: 'AB12-CD34', url: 'https://github.com/login/device' });
  assert.strictEqual(r.ok, true);
});

test('a missing CLI, a refusal and a cancel are each reported truthfully', async () => {
  const missing = startDeviceSignIn({ spawnImpl: fakeSpawn((c) => c.emit('error', Object.assign(new Error('nope'), { code: 'ENOENT' }))) });
  assert.strictEqual((await missing.promise).code, 'MISSING');
  const refused = startDeviceSignIn({ spawnImpl: fakeSpawn((c) => { c.stderr.write('error: authorization failed\n'); c.emit('close', 1); }) });
  const rr = await refused.promise;
  assert.strictEqual(rr.ok, false);
  assert.match(rr.reason, /authorization failed/);
  const cancel = startDeviceSignIn({ spawnImpl: fakeSpawn(() => {}) });
  cancel.cancel();
  assert.strictEqual((await cancel.promise).code, 'CANCELLED');
});
