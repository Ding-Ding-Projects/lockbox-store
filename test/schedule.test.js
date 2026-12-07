'use strict';
const test = require('node:test');
const assert = require('node:assert');
const schedule = require('../src/core/schedule');
const { createSchedules, tokenKey } = require('../src/schedules');

const at = (s) => { const [d, t] = s.split(' '); const [y, m, dd] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number); return new Date(y, m - 1, dd, h, mi); };
const rule = (over = {}) => schedule.cleanRule({ id: 'r-test-1', label: 'Night', startTime: '22:00', endTime: '06:00', days: 'all', values: { theme: 'dark' }, ...over });

test('a rule needs a name, times, days and something to change', () => {
  assert.match(schedule.cleanRule({ startTime: '09:00', endTime: '10:00', days: 'all', values: { theme: 'dark' } }).error, /name/);
  assert.match(schedule.cleanRule({ label: 'x', startTime: '9:00', endTime: '10:00', days: 'all', values: { theme: 'dark' } }).error, /start time/);
  assert.match(schedule.cleanRule({ label: 'x', startTime: '09:00', endTime: '24:00', days: 'all', values: { theme: 'dark' } }).error, /end time/);
  assert.match(schedule.cleanRule({ label: 'x', startTime: '09:00', endTime: '10:00', days: [], values: { theme: 'dark' } }).error, /weekday/);
  assert.match(schedule.cleanRule({ label: 'x', startTime: '09:00', endTime: '10:00', days: 'all', values: {} }).error, /at least one setting/);
  assert.match(schedule.cleanRule({ label: 'x', startDate: '2026-02-30', startTime: '09:00', endTime: '10:00', days: 'all', values: { theme: 'dark' } }).error, /real date/);
  assert.match(schedule.cleanRule({ label: 'x', startDate: '2026-05-02', endDate: '2026-05-01', startTime: '09:00', endTime: '10:00', days: 'all', values: { theme: 'dark' } }).error, /before the start/);
});

test('every day is one rule, and choosing all seven weekdays becomes every day', () => {
  assert.strictEqual(rule({ days: [0, 1, 2, 3, 4, 5, 6] }).rule.days, 'all');
  assert.deepStrictEqual(rule({ days: [5, 1, 1, 3] }).rule.days, [1, 3, 5]);
});

test('unknown settings and bad values are dropped from a rule', () => {
  const v = schedule.cleanValues({ theme: 'neon', language: 'yue', funnyEn: 9, funnyYue: 2, accent: '#ABCDEF', shell: 'rm', motion: 'yes', displayName: '  Night Store \u0007' });
  assert.deepStrictEqual(v, { language: 'yue', funnyYue: 2, accent: '#abcdef', displayName: 'Night Store' });
});

test('a same-day window opens at the start and closes at the end', () => {
  const r = rule({ startTime: '09:00', endTime: '17:00' }).rule;
  assert.strictEqual(schedule.inWindow(r, at('2026-12-07 08:59')), false);
  assert.strictEqual(schedule.inWindow(r, at('2026-12-07 09:00')), true);
  assert.strictEqual(schedule.inWindow(r, at('2026-12-07 16:59')), true);
  assert.strictEqual(schedule.inWindow(r, at('2026-12-07 17:00')), false);
});

test('a window that crosses midnight belongs to the day it starts on', () => {
  // Friday only: Friday 22:00 to Saturday 06:00, but not Thursday night into Friday morning.
  const r = rule({ days: [5] }).rule;
  assert.strictEqual(schedule.inWindow(r, at('2026-12-11 23:00')), true, 'Friday night');
  assert.strictEqual(schedule.inWindow(r, at('2026-12-12 05:59')), true, 'Saturday early morning');
  assert.strictEqual(schedule.inWindow(r, at('2026-12-12 06:00')), false, 'Saturday 06:00');
  assert.strictEqual(schedule.inWindow(r, at('2026-12-11 05:00')), false, 'Friday early morning belongs to Thursday');
  assert.strictEqual(schedule.inWindow(r, at('2026-12-11 12:00')), false, 'Friday noon');
});

test('equal start and end times mean the whole day', () => {
  const r = rule({ startTime: '00:00', endTime: '00:00', days: [0, 6] }).rule;
  assert.strictEqual(schedule.inWindow(r, at('2026-12-12 00:00')), true);
  assert.strictEqual(schedule.inWindow(r, at('2026-12-13 23:59')), true);
  assert.strictEqual(schedule.inWindow(r, at('2026-12-14 12:00')), false);
});

test('dates bound the day the window starts on, both ends included', () => {
  const r = rule({ startDate: '2026-12-24', endDate: '2026-12-25' }).rule;
  assert.strictEqual(schedule.inWindow(r, at('2026-12-23 23:00')), false);
  assert.strictEqual(schedule.inWindow(r, at('2026-12-24 22:00')), true);
  assert.strictEqual(schedule.inWindow(r, at('2026-12-26 05:00')), true, 'the 25th window runs into the 26th');
  assert.strictEqual(schedule.inWindow(r, at('2026-12-26 22:00')), false);
});

test('the lower of two matching rules wins for a setting both set, and the saved settings stay as they are', () => {
  const s = schedule.clean({ rules: [
    { id: 'r-aaaa', label: 'A', startTime: '00:00', endTime: '00:00', days: 'all', values: { theme: 'dark', language: 'yue' } },
    { id: 'r-bbbb', label: 'B', startTime: '00:00', endTime: '00:00', days: 'all', values: { theme: 'light' } },
    { id: 'r-cccc', label: 'C off', enabled: false, startTime: '00:00', endTime: '00:00', days: 'all', values: { motion: false } },
  ] });
  const r = schedule.resolve(s, at('2026-12-07 12:00'));
  assert.deepStrictEqual(r.overlay, { theme: 'light', language: 'yue' });
  assert.deepStrictEqual(r.active, ['r-aaaa', 'r-bbbb']);
});

test('Home Assistant rules apply only while the entity is on', () => {
  const s = schedule.clean({ rules: [{ id: 'r-haha', label: 'HA', startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'ha', baseUrl: 'https://ha.example', entity: 'input_boolean.night' }, values: { theme: 'dark' } }] });
  assert.equal(s.rules.length, 1);
  assert.deepStrictEqual(schedule.resolve(s, at('2026-12-07 12:00'), {}).overlay, {});
  assert.deepStrictEqual(schedule.resolve(s, at('2026-12-07 12:00'), { 'r-haha': { on: false } }).overlay, {});
  assert.deepStrictEqual(schedule.resolve(s, at('2026-12-07 12:00'), { 'r-haha': { on: true } }).overlay, { theme: 'dark' });
  assert.match(schedule.cleanRule({ label: 'x', startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'ha', baseUrl: 'https://ha.example', entity: 'light.kitchen' }, values: { theme: 'dark' } }).error, /binary_sensor or input_boolean/);
});

test('addresses must be https, with plain http only for this computer and no password inside', () => {
  assert.strictEqual(schedule.checkUrl('https://example.com/settings.json'), '');
  assert.strictEqual(schedule.checkUrl('http://localhost:8123'), '');
  assert.match(schedule.checkUrl('http://example.com'), /https/);
  assert.match(schedule.checkUrl('https://me:pw@example.com'), /password/);
  assert.match(schedule.checkUrl('file:///C:/Windows/win.ini'), /https/);
  assert.match(schedule.checkUrl('not a url'), /full address/);
});

test('a settings API answer is versioned and allowlisted', () => {
  assert.deepStrictEqual(schedule.parseApi('{"version":1,"settings":{"language":"both","theme":"dark"}}').values, { language: 'both', theme: 'dark' });
  assert.match(schedule.parseApi('{"version":2,"settings":{}}').error, /version/);
  assert.match(schedule.parseApi('{"version":1,"settings":{"workFolder":"C:/x"}}').error, /Unknown/);
  assert.match(schedule.parseApi('{"version":1,"settings":{"theme":"neon"}}').error, /Invalid/);
  assert.match(schedule.parseApi('<html>').error, /JSON/);
});

test('the next change of a weekday rule is found and labelled', () => {
  const r = rule({ startTime: '09:00', endTime: '17:00', days: [1] }).rule; // Mondays
  const n = schedule.nextChange(r, at('2026-12-08 12:00')); // a Tuesday
  assert.strictEqual(n.opens, true);
  assert.strictEqual(schedule.ymd(n.at), '2026-12-14');
  assert.strictEqual(n.at.getHours(), 9);
});

// The main-process runner against a stand-in network.
function runner({ settings = {}, secrets = {}, routes = {}, nowAt = '2026-12-07 12:00' } = {}) {
  let st = { schedules: schedule.empty(), ...settings };
  const sec = { ...secrets };
  const sent = [];
  const handlers = {};
  const fetchImpl = async (url, opts) => {
    const r = routes[url];
    if (!r) throw new Error('offline');
    const v = typeof r === 'function' ? await r(opts) : r;
    return new Response(v.body, { status: v.status || 200, headers: v.headers || {} });
  };
  const s = createSchedules({
    handle: (n, f) => { handlers[n] = f; },
    send: (n, v) => sent.push([n, v]),
    loadSettings: () => st,
    saveSettings: async (p) => { st = { ...st, ...p }; return st; },
    loadSecrets: () => sec,
    saveSecret: async (k, v) => { if (v) sec[k] = v; else delete sec[k]; },
    fetchImpl,
    now: () => at(nowAt),
  });
  s.register();
  return { s, handlers, sent, sec, get settings() { return st; } };
}

test('saving a rule through the runner lays its values over the settings without changing them', async () => {
  const r = runner({ settings: { theme: 'light' } });
  const v = await r.handlers['schedules:save-rule']({ rule: { label: 'Always dark', startTime: '00:00', endTime: '00:00', days: 'all', values: { theme: 'dark' } } });
  assert.deepStrictEqual(v.overlay, { theme: 'dark' });
  assert.strictEqual(r.settings.theme, 'light', 'the saved theme is untouched');
  assert.strictEqual(r.settings.schedules.rules.length, 1);
  assert.ok(r.sent.some(([n, x]) => n === 'schedules:overlay' && x.overlay.theme === 'dark'));
});

test('a Home Assistant rule follows the entity, keeps the token in protected storage and reports a missing token', async () => {
  let state = 'on';
  const r = runner({ routes: { 'https://ha.example/api/states/input_boolean.night': (opts) => (opts.headers.Authorization === 'Bearer t0k' ? { body: JSON.stringify({ state }) } : { status: 401, body: '{}' }) } });
  const ruleIn = { label: 'Night', startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'ha', baseUrl: 'https://ha.example', entity: 'input_boolean.night' }, values: { theme: 'dark' } };
  let v = await r.handlers['schedules:save-rule']({ rule: ruleIn });
  assert.deepStrictEqual(v.overlay, {}, 'no token: nothing applies');
  assert.match(v.rules[0].status.error, /No Home Assistant token/);
  assert.ok(r.sent.some(([n]) => n === 'schedules:failed'));
  v = await r.handlers['schedules:save-rule']({ rule: { ...ruleIn, id: v.schedules.rules[0].id }, token: 't0k' });
  assert.deepStrictEqual(v.overlay, { theme: 'dark' });
  assert.strictEqual(r.sec[tokenKey('https://ha.example')], 't0k');
  assert.ok(!JSON.stringify(r.settings).includes('t0k'), 'the token never goes into settings');
  state = 'off';
  v = await r.handlers['schedules:refresh']();
  assert.deepStrictEqual(v.overlay, {});
  assert.strictEqual(v.rules[0].status.on, false);
  r.sec[tokenKey('https://ha.example')] = 'wrong';
  v = await r.handlers['schedules:refresh']();
  assert.match(v.rules[0].status.error, /not accepted/);
});

test('an API rule applies a valid answer and keeps the last good one when it fails or goes offline', async () => {
  let reply = { body: '{"version":1,"settings":{"language":"yue","motion":false}}' };
  const r = runner({ routes: { 'https://cfg.example/s.json': () => reply } });
  let v = await r.handlers['schedules:save-rule']({ rule: { label: 'Remote', startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'api', url: 'https://cfg.example/s.json' } } });
  assert.deepStrictEqual(v.overlay, { language: 'yue', motion: false });
  reply = { body: '{"version":1,"settings":{"theme":"neon"}}' };
  v = await r.handlers['schedules:refresh']();
  assert.deepStrictEqual(v.overlay, { language: 'yue', motion: false }, 'a bad answer keeps the last valid one');
  assert.match(v.rules[0].status.error, /Invalid/);
  reply = { status: 302, body: '', headers: { location: 'http://169.254.169.254/' } };
  v = await r.handlers['schedules:refresh']();
  assert.match(v.rules[0].status.error, /redirect/);
  reply = { body: 'x'.repeat(70 * 1024) };
  v = await r.handlers['schedules:refresh']();
  assert.match(v.rules[0].status.error, /64 KB/);
});

test('an older answer never replaces a newer one', async () => {
  let n = 0;
  const r = runner({ routes: { 'https://cfg.example/s.json': async () => { const mine = ++n; await new Promise((ok) => setTimeout(ok, mine === 1 ? 60 : 5)); return { body: JSON.stringify({ version: 1, settings: { theme: mine === 1 ? 'light' : 'dark' } }) }; } } });
  await r.handlers['schedules:save-rule']({ rule: { label: 'Remote', startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'api', url: 'https://cfg.example/s.json' } } }).catch(() => {});
  n = 0;
  const slow = r.s.refresh();
  const fast = r.s.refresh();
  await Promise.all([slow, fast]);
  assert.deepStrictEqual(r.s.overlay(), { theme: 'dark' });
});

test('rules can be reordered, switched off and removed', async () => {
  const r = runner();
  const base = { startTime: '00:00', endTime: '00:00', days: 'all' };
  await r.handlers['schedules:save-rule']({ rule: { ...base, label: 'A', values: { theme: 'dark' } } });
  let v = await r.handlers['schedules:save-rule']({ rule: { ...base, label: 'B', values: { theme: 'light' } } });
  assert.strictEqual(v.overlay.theme, 'light');
  const [a, b] = v.schedules.rules;
  v = await r.handlers['schedules:move']({ id: b.id, by: -1 });
  assert.strictEqual(v.overlay.theme, 'dark', 'A is now lower, so it wins');
  v = await r.handlers['schedules:toggle']({ id: a.id, enabled: false });
  assert.strictEqual(v.overlay.theme, 'light');
  v = await r.handlers['schedules:remove']({ id: b.id });
  assert.deepStrictEqual(v.overlay, {});
  assert.strictEqual(v.schedules.rules.length, 1);
});

test('a closed window is not asked, and the same failure is alerted only once', async () => {
  let asked = 0;
  const r = runner({ nowAt: '2026-12-07 12:00', routes: { 'https://cfg.example/s.json': () => { asked++; return { status: 500, body: '' }; } } });
  const closed = { label: 'Evening', startTime: '19:00', endTime: '23:00', days: 'all', source: { kind: 'api', url: 'https://cfg.example/s.json' } };
  await r.handlers['schedules:save-rule']({ rule: closed });
  await r.s.refresh();
  assert.strictEqual(asked, 0, 'a closed window needs no answer');
  assert.ok(!r.sent.some(([n]) => n === 'schedules:failed'), 'no alert for a closed window');
  await r.handlers['schedules:refresh']();
  assert.strictEqual(asked, 1, 'Check sources now asks it anyway, to test the address');
  const open = { label: 'All day', startTime: '00:00', endTime: '00:00', days: 'all', source: { kind: 'api', url: 'https://cfg.example/s.json' } };
  await r.handlers['schedules:save-rule']({ rule: open });
  const alerts = () => r.sent.filter(([n, l]) => n === 'schedules:failed' && l.some((f) => f.label === 'All day')).length;
  const first = alerts();
  await r.s.refresh();
  await r.s.refresh();
  assert.strictEqual(first, 1);
  assert.strictEqual(alerts(), 1, 'an unchanged failure is not alerted again');
});
