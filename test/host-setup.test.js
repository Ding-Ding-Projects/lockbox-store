'use strict';
// The generated store's host scripts: the setting checks behind the arrow-key setup form,
// the same verdicts in host.ps1 and host.sh, and setup without a console.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SRC = path.join(__dirname, '..', 'src', 'webstore');

function storeFolder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-host-'));
  for (const f of ['host.ps1', 'host.sh', 'host.bat']) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ port: 18080 }));
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify({ site: { title: 'Test store' } }));
  return dir;
}

const hasPowerShell = process.platform === 'win32' && spawnSync('powershell', ['-NoProfile', '-Command', 'exit 0']).status === 0;
const hasBash = spawnSync('bash', ['-c', 'exit 0']).status === 0;

const ps = (dir, args, env = {}) => spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'host.ps1'), ...args],
  { cwd: dir, encoding: 'utf8', input: '', env: { ...process.env, ...env } });
const sh = (dir, args) => spawnSync('bash', ['host.sh', ...args], { cwd: dir, encoding: 'utf8', input: '' });

const CASES = [
  ['REGISTRY', 'registry-1.docker.io', true],
  ['REGISTRY', 'ghcr.io:443', true],
  ['REGISTRY', 'https://ghcr.io', false],
  ['REGISTRY', 'ghcr.io/path', false],
  ['REPOSITORY', 'yourname/catalog', true],
  ['REPOSITORY', 'team.one/apps-catalog', true],
  ['REPOSITORY', 'YourName/catalog', false],
  ['REPOSITORY', 'catalog', false],
  ['STORE_PASSCODE', 'short', false],
  ['STORE_PASSCODE', 'long-enough-1', true],
  ['CATALOG_PASSWORD', '', false],
  ['CATALOG_PASSWORD', 'secret words', true],
];

test('host.ps1 checks each setting the way its setup form does', { skip: !hasPowerShell && 'needs Windows PowerShell' }, () => {
  const dir = storeFolder();
  try {
    for (const [k, v, ok] of CASES) {
      const r = ps(dir, ['--validate', k, v]);
      assert.strictEqual(r.status === 0, ok, `${k}=${v}: ${r.stdout}${r.stderr}`);
      if (!ok) assert.ok(r.stdout.trim().length > 10, `${k}=${v} says what is wrong`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('host.sh gives the same verdicts as host.ps1', { skip: !hasBash && 'needs bash' }, () => {
  const dir = storeFolder();
  try {
    for (const [k, v, ok] of CASES) {
      const r = sh(dir, ['--validate', k, v]);
      assert.strictEqual(r.status === 0, ok, `${k}=${v}: ${r.stdout}${r.stderr}`);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an access token is needed only for a private repository', { skip: !hasPowerShell && 'needs Windows PowerShell' }, () => {
  const dir = storeFolder();
  try {
    assert.strictEqual(ps(dir, ['--validate', 'PULL_TOKEN', '']).status, 0);
    fs.writeFileSync(path.join(dir, '.env'), 'PULL_USER=alice\n');
    assert.strictEqual(ps(dir, ['--validate', 'PULL_TOKEN', '']).status, 1);
    assert.strictEqual(ps(dir, ['--validate', 'PULL_TOKEN', 'tok']).status, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('setup without a console takes the environment, makes a passcode, and names what is missing', { skip: !hasPowerShell && 'needs Windows PowerShell' }, () => {
  const dir = storeFolder();
  try {
    const missing = ps(dir, ['--setup'], { REGISTRY: 'registry-1.docker.io', REPOSITORY: 'alice/catalog' });
    assert.notStrictEqual(missing.status, 0);
    assert.match(missing.stdout, /Missing settings: CATALOG_PASSWORD/);
    assert.ok(!fs.existsSync(path.join(dir, '.env')), 'nothing is written when a setting is missing');

    const done = ps(dir, ['--setup'], { REGISTRY: 'registry-1.docker.io', REPOSITORY: 'alice/catalog', CATALOG_PASSWORD: 'pw words' });
    assert.strictEqual(done.status, 0, done.stdout + done.stderr);
    const env = fs.readFileSync(path.join(dir, '.env'), 'utf8');
    assert.match(env, /^REPOSITORY=alice\/catalog$/m);
    assert.match(env, /^STORE_PASSCODE=[a-z]+-[a-z]+-[a-z]+-\d{3}$/m);
    assert.match(env, /^SESSION_SECRET=[0-9a-f]{64}$/m);
    assert.match(done.stdout, /New visitor passcode/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// Real keys in a hidden console window (test/drive-console.ps1): no window is shown and nothing takes focus.
function drive(dir, keys) {
  const out = path.join(dir, 'screens.txt');
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'drive-console.ps1'),
    '-Script', path.join(dir, 'host.ps1'), '-Arguments', '--setup', '-Keys', keys, '-Settle', '600'],
  { encoding: 'utf8', timeout: 120000, env: { ...process.env, DRIVE_OUT: out } });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
  const screens = {};
  let name = null;
  const list = [];
  for (const line of fs.readFileSync(out, 'utf8').split('\n')) {
    if (line.startsWith('=== ')) { name = line.slice(4); list.push({ name, text: '' }); continue; }
    if (list.length) list[list.length - 1].text += line + '\n';
  }
  for (const s of list) screens[s.name] = s.text;
  return { list, screens };
}

test('the setup form takes real keys: live checks, typing replaces, Save waits for every check, then writes .env',
  { skip: !hasPowerShell && 'needs Windows PowerShell', timeout: 180000 }, () => {
    const dir = storeFolder();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'REGISTRY=registry-1.docker.io\nREPOSITORY=Bad/Name\nSTORE_PASSCODE=abc\n');
      // Rows: Registry, Catalog repository, Registry user, Catalog password, Visitor passcode, Make a new passcode, Save, Quit.
      const { list } = drive(dir, 'Down,Enter,text:Al,Back,Back,text:alice/catalog,Enter,j,j,Enter,text:pw words,Enter,j,j,j,Enter,k,Enter,j,Enter');
      const at = (i) => list[i].text;
      assert.match(at(0), /Catalog repository +Bad\/Name +! Use lowercase owner\/name/);
      assert.match(at(0), /Catalog password +not set +! Enter the catalog password/);
      assert.match(at(3), /Catalog repository: Al\s*\n\s*! Use lowercase/, 'the check runs while typing, and the first key replaced the old value');
      assert.match(at(7), /Catalog repository +alice\/catalog +ok/);
      assert.match(at(11), /Catalog password: \*{8}/, 'a password shows only stars while typed');
      assert.match(at(12), /Catalog password +saved +ok/);
      assert.match(at(16), /Fix the rows marked ! first: Visitor passcode/, 'Save is refused while a row fails');
      assert.match(at(16), /Visitor passcode +abc +!/);
      assert.match(at(18), /Visitor passcode +[a-z]+-[a-z]+-[a-z]+-\d{3} +\(new: write it down\) +ok/);
      const last = list[list.length - 2].text;
      assert.match(last, /Saved \.env\./);
      assert.match(list[list.length - 1].name, /exited: True/);
      const env = fs.readFileSync(path.join(dir, '.env'), 'utf8');
      assert.match(env, /^REPOSITORY=alice\/catalog$/m);
      assert.match(env, /^CATALOG_PASSWORD=pw words$/m);
      assert.match(env, /^STORE_PASSCODE=[a-z]+-[a-z]+-[a-z]+-\d{3}$/m);
      assert.match(env, /^SESSION_SECRET=[0-9a-f]{64}$/m);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

test('Esc leaves a row as it was, and Esc on the form writes nothing', { skip: !hasPowerShell && 'needs Windows PowerShell', timeout: 180000 }, () => {
  const dir = storeFolder();
  try {
    const before = 'REGISTRY=registry-1.docker.io\nREPOSITORY=bob/apps\n';
    fs.writeFileSync(path.join(dir, '.env'), before);
    const { list } = drive(dir, 'Down,Enter,text:zzz,Esc,Esc');
    assert.match(list[list.length - 3].text, /Catalog repository +bob\/apps +ok/);
    assert.match(list[list.length - 2].text, /Setup cancelled\. Nothing was written\./);
    assert.strictEqual(fs.readFileSync(path.join(dir, '.env'), 'utf8'), before);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
