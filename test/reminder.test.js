'use strict';
const test = require('node:test');
const assert = require('node:assert');
const r = require('../src/core/reminder');

const H = r.HOUR;

// Simulates the app over time: a saved state that survives restarts, and a show step that records the time.
function run(events) {
  let saved = { enabled: true, hours: 3, firstUse: undefined, last: undefined };
  let shown = 0;
  for (const ev of events) {
    if (ev.start) saved.firstUse ??= ev.start; // first launch only
    if (ev.tick !== undefined && r.isDue(saved, ev.tick)) { shown += 1; saved = { ...saved, last: ev.tick }; }
  }
  return shown;
}

test('exactly one reminder in 3 hours across restart, two windows and a long sleep', () => {
  const t0 = 1_000_000;
  // First use, a restart at 1 h, a second window at 2 h (same main clock), checks every minute up to 3 h.
  const ev = [{ start: t0 }, { start: t0 + 1 * H }, { start: t0 + 2 * H }];
  for (let m = 0; m <= 180; m += 1) ev.push({ tick: t0 + m * 60 * 1000 });
  assert.equal(run(ev), 1);
  // Still only one when the checks continue for another 2 h 59 min after it.
  for (let m = 181; m < 360; m += 1) ev.push({ tick: t0 + m * 60 * 1000 });
  assert.equal(run(ev), 1);
  // After a 30-hour sleep, at most one, not a pile of ten.
  ev.push({ tick: t0 + 36 * H }, { tick: t0 + 36 * H + 1000 });
  assert.equal(run(ev), 2);
});

test('the interval is never shorter than 3 hours and a longer one is kept', () => {
  assert.equal(r.cleanHours(1), 3);
  assert.equal(r.cleanHours('x'), 3);
  assert.equal(r.cleanHours(6), 6);
  assert.equal(r.cleanHours(5), 6);
  assert.equal(r.cleanHours(100), 24);
  assert.equal(r.isDue({ enabled: true, firstUse: 0, hours: 6 }, 5 * H), false);
  assert.equal(r.isDue({ enabled: true, firstUse: 0, hours: 6 }, 6 * H), true);
});

test('turned off means never due', () => {
  assert.equal(r.isDue({ enabled: false, firstUse: 0, hours: 3 }, 100 * H), false);
});

test('the reminder says the whole reason in every language and never takes focus or opens a dialog', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'i18n.js'), 'utf8');
  assert.ok(i18n.includes("remindWhy: [\"Your brother's expectations are sky high. Even an atom growing wrong will start a war!\", '你兄弟要求高到上天，連一粒原子生錯咗都會開戰！']"));
  assert.ok(i18n.includes("remindTitle: ['Did you clean the mess yet?', '執咗啲嘢未？']"));
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'app.js'), 'utf8');
  const body = app.slice(app.indexOf('function showReminder()'), app.indexOf('// ---------- takeover ----------'));
  assert.ok(body.includes("t('remindWhy')"), 'the toast shows the reason sentence');
  assert.ok(!/\.focus\(|showModal|<dialog|role: 'dialog'|role: 'alertdialog'/.test(body), 'no focus, no dialog');
  assert.ok(body.includes("role: 'status'"));
});
