'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { buildView, buildNumber, versionFor, createBuildWatch, timelineLog, parseLog } = require('../src/core/build-watch');

const T = (min) => new Date(Date.UTC(2026, 11, 7, 8, 0) + min * 60000).toISOString();
const run = (n, status, conclusion, start, end) => ({ id: 1000 + n, run_number: n, status, conclusion, run_started_at: T(start), created_at: T(start), updated_at: T(end), head_sha: `abc${n}def0000`, display_title: `Build ${n}`, html_url: `https://github.com/x/runs/${n}` });
const history = [run(17, 'completed', 'success', -60, -50), run(16, 'completed', 'success', -90, -82), run(15, 'completed', 'success', -120, -108)];
const job = (status, steps) => ({ id: 77, name: 'installer', status, conclusion: status === 'completed' ? 'failure' : null, started_at: T(0), completed_at: status === 'completed' ? T(6) : null, runner_name: 'GitHub Actions 7', html_url: 'https://github.com/x/job/77', steps });

test('build numbers follow the release workflow', () => {
  assert.strictEqual(buildNumber('0.2.18'), 18);
  assert.strictEqual(buildNumber('nonsense'), 0);
  assert.strictEqual(versionFor('0.2.18', 19), '0.2.19');
});

test('no newer build means the block is absent', () => {
  assert.strictEqual(buildView({ currentVersion: '0.2.17', runs: history }).state, 'none');
});

test('a running build shows real step progress, counts and a labelled estimate', () => {
  const steps = [
    { number: 1, name: 'Set up job', status: 'completed', conclusion: 'success', started_at: T(0), completed_at: T(1) },
    { number: 2, name: 'Make', status: 'in_progress', conclusion: null, started_at: T(1) },
    { number: 3, name: 'Publish', status: 'queued', conclusion: null },
  ];
  const v = buildView({ currentVersion: '0.2.17', runs: [run(18, 'in_progress', null, 0, 2), ...history], jobs: [job('in_progress', steps)], now: Date.parse(T(4)) });
  assert.strictEqual(v.state, 'running');
  assert.strictEqual(v.coming, '0.2.18');
  assert.strictEqual(v.jobs[0].progress, 1 / 3);
  assert.deepStrictEqual(v.counts.steps, { done: 1, running: 1, waiting: 1, failed: 0, skipped: 0 });
  assert.strictEqual(v.runningStep.name, 'Make');
  assert.strictEqual(v.estimate.totalMs, 10 * 60000); // median of 10, 8 and 12 minutes
  assert.strictEqual(v.estimate.leftMs, 6 * 60000);
  assert.strictEqual(v.estimate.from, 3);
  assert.strictEqual(v.stalled, false);
});

test('a build running three times longer than usual says it is stalled', () => {
  const v = buildView({ currentVersion: '0.2.17', runs: [run(18, 'in_progress', null, 0, 1), ...history], jobs: [], now: Date.parse(T(45)) });
  assert.strictEqual(v.stalled, true);
});

test('a failed build leads with its first failure and lists problems newest first', () => {
  const steps = [{ number: 6, name: 'Make', status: 'completed', conclusion: 'failure', started_at: T(1), completed_at: T(5) }];
  const annotations = [
    { annotation_level: 'warning', message: 'old warning', at: T(2) },
    { annotation_level: 'failure', message: 'first failure', at: T(3) },
    { annotation_level: 'failure', message: 'second failure', at: T(5) },
  ];
  const v = buildView({ currentVersion: '0.2.17', runs: [run(18, 'completed', 'failure', 0, 6), ...history], jobs: [job('completed', steps)], annotations, now: Date.parse(T(10)) });
  assert.strictEqual(v.state, 'failed');
  assert.strictEqual(v.lead.message, 'first failure');
  assert.deepStrictEqual(v.problems.map((p) => p.message), ['second failure', 'first failure', 'old warning']);
});

test('published, replaced and error states each have their own state', () => {
  assert.strictEqual(buildView({ currentVersion: '0.2.17', runs: [run(18, 'completed', 'success', 0, 9), ...history] }).state, 'published');
  const replaced = buildView({ currentVersion: '0.2.17', runs: [run(19, 'queued', null, 2, 2), run(18, 'completed', 'cancelled', 0, 1), ...history] });
  assert.strictEqual(replaced.state, 'running');
  assert.strictEqual(buildView({ currentVersion: '0.2.17', runs: [run(18, 'completed', 'cancelled', 0, 1), ...history] }).state, 'replaced');
  assert.strictEqual(buildView({ currentVersion: '0.2.17', error: { kind: 'offline' } }).state, 'offline');
  assert.strictEqual(buildView({ currentVersion: '0.2.17', error: { kind: 'limited', retryAt: 5 } }).retryAt, 5);
});

test('console lines come from the record or a real log, never invented', () => {
  const lines = timelineLog([job('completed', [{ name: 'Make', status: 'completed', conclusion: 'failure', started_at: T(1), completed_at: T(5) }])]);
  assert.strictEqual(lines.length, 2);
  assert.ok(lines[1].problem);
  const parsed = parseLog('2026-12-07T08:40:27.1234567Z hello\n2026-12-07T08:40:28.0000000Z ##[error]boom\n');
  assert.deepStrictEqual(parsed.map((l) => l.problem), [false, true]);
  assert.strictEqual(parsed[0].at, '2026-12-07T08:40:27.1234567Z');
});

function fakeFetch(routes, seen) {
  return async (url, opts) => {
    seen.push({ url, headers: opts.headers });
    const key = Object.keys(routes).find((k) => url.includes(k));
    const r = routes[key];
    if (!r) return { ok: false, status: 404, headers: new Map(), json: async () => ({}), text: async () => '' };
    return { ok: (r.status || 200) < 400, status: r.status || 200, headers: new Map(Object.entries(r.headers || {})), json: async () => r.body, text: async () => r.text || '' };
  };
}

test('the watcher reads only, sends no token without a sign-in, and reports the sign-in note', async () => {
  const seen = [];
  const routes = {
    '/runs?branch=main': { body: { workflow_runs: [run(18, 'in_progress', null, 0, 1), ...history] } },
    '/runs/1018/jobs': { body: { jobs: [job('in_progress', [{ number: 1, name: 'Set up job', status: 'completed', conclusion: 'success', started_at: T(0), completed_at: T(1) }])] } },
    '/compare/': { body: { commits: [{ sha: 'aaaaaaa1', commit: { message: 'First change\n\nbody' } }, { sha: 'bbbbbbb2', commit: { message: 'Second change' } }] } },
  };
  const sent = [];
  const w = createBuildWatch({ currentVersion: '0.2.17', fetchImpl: fakeFetch(routes, seen), send: (v) => sent.push(v), now: () => Date.parse(T(3)) });
  const v = await w.refresh();
  w.stop();
  assert.strictEqual(v.state, 'running');
  assert.strictEqual(v.logNote, 'signin');
  assert.deepStrictEqual(v.contents.map((c) => c.subject), ['Second change', 'First change']);
  assert.ok(seen.every((s) => !s.headers.Authorization));
  assert.ok(seen.every((s) => !/logs/.test(s.url)));
  assert.strictEqual(sent.length, 1);
});

test('the watcher reports rate limits and offline honestly', async () => {
  const limited = createBuildWatch({ currentVersion: '0.2.17', fetchImpl: fakeFetch({ '/runs': { status: 403, headers: { 'x-ratelimit-reset': '1800000000' } } }, []) });
  assert.strictEqual((await limited.refresh()).state, 'limited');
  limited.stop();
  const off = createBuildWatch({ currentVersion: '0.2.17', fetchImpl: async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }); } });
  assert.strictEqual((await off.refresh()).state, 'offline');
  off.stop();
});

test('nothing in the watcher can install, download or restart', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'build-watch.js'), 'utf8');
  assert.ok(!/autoUpdater|quitAndInstall|checkForUpdates|spawn|execFile|writeFile/.test(src));
});
