'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { detectInstaller } = require('../src/core/detect');

async function fake(name, body) {
  const d = await fsp.mkdtemp(path.join(os.tmpdir(), 'lbx-det-'));
  const f = path.join(d, name);
  await fsp.writeFile(f, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200), Buffer.from(body, 'latin1'), Buffer.alloc(200)]));
  return f;
}

test('installer technologies are recognised and get their silent arguments', async () => {
  assert.equal((await detectInstaller(await fake('a.exe', 'Nullsoft Install System'))).args, '/S');
  const inno = await detectInstaller(await fake('b.exe', 'Inno Setup Setup Data'));
  assert.equal(inno.kind, 'inno');
  assert.match(inno.args, /VERYSILENT/);
  const wide = await detectInstaller(await fake('c.exe', [...'InstallShield'].map((c) => `${c}\0`).join('')));
  assert.equal(wide.kind, 'installshield');
  assert.equal((await detectInstaller(await fake('d.msi', 'anything'))).args, '/qn /norestart');
  assert.equal((await detectInstaller(await fake('e.cmd', 'echo hi'))).kind, 'script');
  const unknown = await detectInstaller(await fake('f.exe', 'nothing to see'));
  assert.equal(unknown.kind, 'unknown');
  assert.ok(unknown.alternatives.length > 0);
  assert.equal(unknown.isExecutable, true);
});
