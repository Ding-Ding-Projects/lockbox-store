'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const school = require('../src/core/school');
const { createSchool, createFileVault } = require('../src/school');

const good = (o = {}) => JSON.stringify({ version: 1, enabled: true, displayName: 'Class time', revision: 3, credentialGeneration: 'ab12', updatedAt: '2026-12-07T10:00:00Z', ...o });

test('the shared record is read only when it is exactly version 1 with six valid fields', () => {
  assert.strictEqual(school.parseRecord(good()).record.displayName, 'Class time');
  assert.match(school.parseRecord(good({ version: 2 })).error, /version 1/);
  assert.match(school.parseRecord(good({ extra: 1 })).error, /six/);
  assert.match(school.parseRecord('{"version":1,"version":1,"enabled":false,"displayName":"x","revision":0,"credentialGeneration":"","updatedAt":"2026-12-07T10:00:00Z"}').error, /repeated/);
  assert.match(school.parseRecord(good({ enabled: true, credentialGeneration: '' })).error, /without an unlock answer/);
  assert.match(school.parseRecord(good({ displayName: 'a‮b' })).error, /name/);
  assert.match(school.parseRecord(good({ updatedAt: '2026-12-07 10:00' })).error, /time/);
  assert.match(school.parseRecord(' '.repeat(5000)).error, /4096/);
  assert.match(school.parseRecord('nope').error, /JSON/);
});

test('names: visible text up to 128 bytes, no control or direction characters', () => {
  assert.strictEqual(school.checkName('  Focus time ').name, 'Focus time');
  assert.ok(school.checkName('').error);
  assert.ok(school.checkName('x'.repeat(129)).error);
  assert.ok(school.checkName('a\u0007').error);
  assert.ok(school.checkName('‏‏').error);
});

test('the verifier is 70 bytes in the shared layout and checks the answer', async () => {
  const blob = await school.makeVerifier('pin', '2468');
  assert.strictEqual(blob.length, 70);
  assert.deepStrictEqual([blob[0], blob[1], blob.readUInt32BE(2)], [1, 0, 600000]);
  const info = school.verifierInfo(blob);
  assert.strictEqual(info.kind, 'pin');
  assert.match(info.generation, /^[0-9a-f]{32}$/);
  assert.strictEqual(await school.verify(blob, '2468'), true);
  assert.strictEqual(await school.verify(blob, '2469'), false);
  // The same layout as the other apps: PBKDF2-HMAC-SHA256 over the salt at bytes 6 to 21.
  const k = require('node:crypto').pbkdf2Sync('2468', blob.subarray(6, 22), 600000, 32, 'sha256');
  assert.ok(k.equals(blob.subarray(22, 54)));
  await assert.rejects(school.makeVerifier('pin', '12a4'), /4 to 32 digits/);
  await assert.rejects(school.makeVerifier('password', 'short'), /8 to 1,024/);
  assert.ok(school.verifierInfo(Buffer.alloc(70)).error);
});

test('while on, settings are English and serious; the saved choices are untouched', () => {
  const base = { language: 'yue', funnyEn: 5, funnyYue: 4, dialogEmoji: true, theme: 'dark' };
  assert.deepStrictEqual(school.effective(base, true), { language: 'en', funnyEn: 1, funnyYue: 1, dialogEmoji: true, theme: 'dark' });
  assert.deepStrictEqual(school.effective(base, false), base);
  assert.strictEqual(base.language, 'yue');
  for (const c of ['cantonese', 'bilingual', 'funny', 'vocabulary', 'dimsum']) assert.strictEqual(school.available(c, true), false);
  assert.strictEqual(school.available('theme', true), true);
  assert.deepStrictEqual([0, 4, 5, 6, 20].map(school.waitAfter), [0, 0, 30000, 60000, 900000]);
});

function runner() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-school-'));
  const handlers = {}; const sent = [];
  const s = createSchool({ handle: (n, f) => { handlers[n] = f; }, send: (n, v) => sent.push([n, v]), dir: path.join(dir, 'shared'), vault: createFileVault(path.join(dir, 'vault.json')), pollMs: 50 });
  s.register();
  return { s, h: handlers, sent, dir, record: path.join(dir, 'shared', 'school-mode-v1.json') };
}

test('turning on needs an answer, turning off needs the right one, and the record is shared', async () => {
  const r = runner();
  let v = await r.s.start();
  assert.strictEqual(v.status, 'missing'); assert.strictEqual(v.on, false);
  await assert.rejects(r.h['school:enable']({}), /PIN or password first/);
  await r.h['school:set-answer']({ kind: 'pin', answer: '2468' });
  v = await r.h['school:enable']({ name: 'Class time' });
  assert.strictEqual(v.on, true); assert.strictEqual(v.name, 'Class time');
  const rec = JSON.parse(fs.readFileSync(r.record, 'utf8'));
  assert.deepStrictEqual(Object.keys(rec).sort(), ['credentialGeneration', 'displayName', 'enabled', 'revision', 'updatedAt', 'version']);
  assert.ok(!fs.readFileSync(r.record, 'utf8').includes('2468'), 'the answer never goes into the record');
  await assert.rejects(r.h['school:disable']({ answer: '1111' }), /not the answer/);
  await assert.rejects(r.h['school:rename']({ name: 'Other', answer: '1111' }), /not the answer/);
  v = await r.h['school:disable']({ answer: '2468' });
  assert.strictEqual(v.on, false);
  assert.strictEqual(v.name, 'Class time', 'the chosen name stays after turning off');
  r.s.stop();
});

test('a change written by another app is picked up live, and deleting the record turns it off', async () => {
  const r = runner();
  await r.s.start();
  fs.mkdirSync(path.dirname(r.record), { recursive: true });
  fs.writeFileSync(r.record, good({ displayName: 'Exam' }));
  await new Promise((ok) => setTimeout(ok, 200));
  assert.strictEqual(r.s.view().on, true);
  assert.ok(r.sent.some(([n, x]) => n === 'school:changed' && x.name === 'Exam'));
  fs.writeFileSync(r.record, 'not json');
  await new Promise((ok) => setTimeout(ok, 200));
  assert.strictEqual(r.s.view().status, 'unreadable');
  assert.strictEqual(r.s.view().on, true, 'an unreadable record never means off');
  assert.strictEqual(r.s.view().name, 'Exam', 'the last good name is kept');
  fs.rmSync(r.record);
  await new Promise((ok) => setTimeout(ok, 200));
  assert.strictEqual(r.s.view().on, false);
  r.s.stop();
});

test('wrong answers wait after five tries, and a new answer needs the current one', async () => {
  const r = runner();
  await r.s.start();
  await r.h['school:set-answer']({ kind: 'password', answer: 'correct horse' });
  await assert.rejects(r.h['school:set-answer']({ kind: 'pin', answer: '1234', current: 'nope nope' }), /not the answer/);
  await r.h['school:enable']({});
  for (let i = 0; i < 4; i++) await assert.rejects(r.h['school:disable']({ answer: `wrong ${i}` }), /not the answer/);
  await assert.rejects(r.h['school:disable']({ answer: 'wrong 5' }), /Try again in 30 seconds/);
  await assert.rejects(r.h['school:disable']({ answer: 'correct horse' }), /Too many wrong answers/);
  assert.ok(r.s.view().waitMs > 0);
  r.s.stop();
});

test('a stale write is refused instead of overwriting another app', async () => {
  const r = runner();
  await r.s.start();
  await r.h['school:set-answer']({ kind: 'pin', answer: '2468' });
  await r.h['school:enable']({});
  const before = JSON.parse(fs.readFileSync(r.record, 'utf8')).revision;
  fs.writeFileSync(r.record, good({ revision: before + 5, credentialGeneration: JSON.parse(fs.readFileSync(r.record, 'utf8')).credentialGeneration, displayName: 'Changed elsewhere' }));
  await new Promise((ok) => setTimeout(ok, 150));
  await r.h['school:rename']({ name: 'Mine', answer: '2468' });
  const after = JSON.parse(fs.readFileSync(r.record, 'utf8'));
  assert.strictEqual(after.revision, before + 6, 'the write builds on the newest record');
  assert.strictEqual(after.displayName, 'Mine');
  r.s.stop();
});
