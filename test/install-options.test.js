'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const o = require('../src/core/install-options');

test('options build documented arguments and read them back', () => {
  const inno = o.buildArgs('inno', { ...o.defaults('inno'), dir: 'C:\\Program Files\\My App', tasks: '!desktopicon', scope: 'all' }, ['/NOCANCEL']);
  assert.equal(inno, '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /ALLUSERS /DIR="C:\\Program Files\\My App" /TASKS=!desktopicon /NOCANCEL');
  const back = o.parseArgs('inno', inno);
  assert.equal(back.values.dir, 'C:\\Program Files\\My App');
  assert.equal(back.values.scope, 'all');
  assert.equal(back.values.ui, 'verysilent');
  assert.deepEqual(back.extras, ['/NOCANCEL']);

  const nsis = o.buildArgs('nsis', { silent: true, dir: 'C:\\Program Files\\App' }, ['/allusers']);
  assert.equal(nsis, '/S /allusers /D=C:\\Program Files\\App');
  assert.deepEqual(o.parseArgs('nsis', nsis), { values: { silent: true, ncrc: false, dir: 'C:\\Program Files\\App' }, extras: ['/allusers'] });

  const msi = o.buildArgs('msi', { ui: 'passive', norestart: true, allusers: '2', log: '%TEMP%\\x y.log' });
  assert.equal(msi, '/passive /norestart ALLUSERS=2 MSIINSTALLPERUSER=1 /l*v "%TEMP%\\x y.log"');
  const mb = o.parseArgs('msi', msi);
  assert.equal(mb.values.allusers, '2');
  assert.equal(mb.values.log, '%TEMP%\\x y.log');
  assert.deepEqual(mb.extras, []);

  assert.equal(o.buildArgs('unknown', {}, ['/quiet']), '/quiet');
  assert.equal(o.schemaFor('script'), null);
});

test('extra switches are formatted in the style the vendor documents', () => {
  assert.equal(o.formatSwitch('slash', 'NoPrereqs'), '/NoPrereqs');
  assert.equal(o.formatSwitch('slash', 'LANG', 'en'), '/LANG=en');
  assert.equal(o.formatSwitch('dash', 'skip-prerequisites'), '-skip-prerequisites');
  assert.equal(o.formatSwitch('dashdash', 'install-dir', 'C:\\A B'), '--install-dir="C:\\A B"');
  assert.equal(o.formatSwitch('property', 'INSTALL_PREREQS', '0'), 'INSTALL_PREREQS=0');
  assert.throws(() => o.formatSwitch('slash', 'bad name'), /letters/);
});
