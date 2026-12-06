'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const auth = require('../src/core/docker-auth');
const lockbox = require('../src/core/lockbox');
const { RegistryClient } = require('../src/core/registry');
const { startFakeRegistry } = require('./fake-registry');

async function configDir(json) {
  const d = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-docker-'));
  await fsp.writeFile(path.join(d, 'config.json'), JSON.stringify(json));
  return d;
}

test('quick sign-in reads a docker login entry from config.json', async () => {
  const d = await configDir({ auths: { 'https://index.docker.io/v1/': { auth: Buffer.from('alice:tok:en').toString('base64') } } });
  const c = await auth.findDockerCredentials({ host: 'docker.io', configDir: d, helperRunner: async () => null });
  assert.equal(c.username, 'alice');
  assert.equal(c.secret, 'tok:en');
  assert.match(c.source, /config\.json/);
});

test('quick sign-in asks the Docker Desktop credential helper', async () => {
  const d = await configDir({ auths: { 'https://index.docker.io/v1/': {} }, credsStore: 'desktop' });
  const asked = [];
  const c = await auth.findDockerCredentials({
    host: 'registry-1.docker.io', configDir: d,
    helperRunner: async (helper, key) => { asked.push([helper, key]); return { username: 'bob', secret: 'pat' }; },
  });
  assert.deepEqual(asked[0], ['desktop', 'https://index.docker.io/v1/']);
  assert.equal(c.username, 'bob');
  assert.equal(c.source, 'Docker Desktop');
});

test('quick sign-in uses a per-registry helper and other registries keep their own key', async () => {
  const d = await configDir({ credHelpers: { 'ghcr.io': 'gh' } });
  const c = await auth.findDockerCredentials({ host: 'ghcr.io', configDir: d, helperRunner: async (h) => (h === 'gh' ? { username: 'u', secret: 's' } : null) });
  assert.equal(c.username, 'u');
  assert.equal(await auth.findDockerCredentials({ host: 'ghcr.io', configDir: await configDir({}) }), null);
  assert.equal(await auth.findDockerCredentials({ host: 'docker.io', configDir: path.join(os.tmpdir(), 'lbx-none-' + Date.now()) }), null);
  assert.equal(auth.isDockerHub('docker.io'), true);
  assert.equal(auth.isDockerHub('ghcr.io'), false);
});

test('access check tells read-only from read and write', async () => {
  const reg = await startFakeRegistry();
  try {
    const ro = await auth.checkAccess(new RegistryClient({ host: reg.host }), 'alice/catalog');
    assert.equal(ro.read, true);
    assert.equal(ro.write, false);
    const rw = await auth.checkAccess(new RegistryClient({ host: reg.host, username: reg.user, password: reg.token }), 'alice/catalog');
    assert.deepEqual([rw.read, rw.write, rw.catalogExists], [true, true, false]);
    const bad = await auth.checkAccess(new RegistryClient({ host: reg.host, username: reg.user, password: 'wrong' }), 'alice/catalog');
    assert.equal(bad.write, false);
  } finally { await reg.close(); }
});

test('assisted creation writes an empty catalog once and reads it back', async () => {
  const reg = await startFakeRegistry();
  try {
    const client = new RegistryClient({ host: reg.host, username: reg.user, password: reg.token });
    await assert.rejects(lockbox.createCatalog({ client, repo: 'alice/new', password: 'short', name: 'x' }), /12 characters/);
    const made = await lockbox.createCatalog({ client, repo: 'alice/new', password: 'a long catalog password', name: 'Family apps' });
    assert.equal(made.name, 'Family apps');
    assert.equal(made.packages.length, 0);
    const reader = new RegistryClient({ host: reg.host });
    assert.equal((await lockbox.readCatalog(reader, 'alice/new', 'a long catalog password')).name, 'Family apps');
    await assert.rejects(lockbox.createCatalog({ client, repo: 'alice/new', password: 'a long catalog password', name: 'Again' }), (e) => e.code === 'LBX_EXISTS');
    const after = await auth.checkAccess(client, 'alice/new');
    assert.equal(after.catalogExists, true);
  } finally { await reg.close(); }
});

test('Docker Hub repository creation signs in, creates and reports an existing one', async () => {
  const calls = [];
  const made = new Set();
  const fetchImpl = async (url, opts = {}) => {
    calls.push([opts.method || 'GET', url]);
    const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (url.endsWith('/v2/auth/token')) {
      const b = JSON.parse(opts.body);
      return b.secret === 'pat' ? json(200, { access_token: 'jwt' }) : json(401, {});
    }
    if (url.endsWith('/v2/users/login')) return json(401, {});
    if (opts.headers?.Authorization !== 'Bearer jwt') return json(401, {});
    if (url.endsWith('/v2/repositories/') && opts.method === 'POST') {
      const b = JSON.parse(opts.body);
      const k = `${b.namespace}/${b.name}`;
      if (made.has(k)) return json(400, { message: 'already exists' });
      made.add(k);
      return json(201, {});
    }
    const m = url.match(/\/v2\/repositories\/([^/]+)\/([^/]+)\/$/);
    if (m && made.has(`${m[1]}/${m[2]}`)) return json(200, { is_private: true });
    return json(404, {});
  };
  const first = await auth.createHubRepository({ username: 'alice', secret: 'pat', name: 'apps', fetchImpl });
  assert.deepEqual(first, { created: true, repository: 'alice/apps', isPrivate: true });
  const again = await auth.createHubRepository({ username: 'alice', secret: 'pat', name: 'apps', fetchImpl });
  assert.equal(again.created, false);
  await assert.rejects(auth.createHubRepository({ username: 'alice', secret: 'nope', name: 'apps', fetchImpl }), /refused the sign-in/);
  await assert.rejects(auth.createHubRepository({ username: 'alice', secret: 'pat', name: 'Bad Name', fetchImpl }), /lowercase/);
  assert.ok(calls.some(([, u]) => u.endsWith('/v2/repositories/')));
});

test('Docker Hub repositories are listed across the user and organizations, page by page', async () => {
  const fetchImpl = async (url, opts = {}) => {
    const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (url.endsWith('/v2/auth/token')) return json(200, { access_token: 'jwt' });
    if (opts.headers?.Authorization !== 'Bearer jwt') return json(401, {});
    if (url.includes('/v2/user/orgs/')) return json(200, { results: [{ orgname: 'Team' }] });
    if (url.includes('/v2/repositories/alice/') && !url.includes('page=2')) return json(200, { next: 'https://hub.docker.com/v2/repositories/alice/?page=2', results: [{ namespace: 'alice', name: 'apps', is_private: true, last_updated: '2026-12-01T00:00:00Z' }] });
    if (url.includes('page=2')) return json(200, { next: null, results: [{ namespace: 'alice', name: 'old', is_private: false }] });
    if (url.includes('/v2/repositories/team/')) return json(200, { results: [{ namespace: 'team', name: 'catalog', is_private: true }] });
    return json(404, {});
  };
  const list = await auth.listHubRepositories({ username: 'alice', secret: 'pat', fetchImpl });
  assert.deepEqual(list.map((r) => r.repository), ['alice/apps', 'alice/old', 'team/catalog']);
  assert.equal(list[0].isPrivate, true);
  assert.equal(list[1].isPrivate, false);
});
