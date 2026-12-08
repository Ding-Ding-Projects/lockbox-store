'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { GROUPS, markdown } = require('../scripts/count-lines.js');
const { timing } = require('../scripts/release-timing.js');

const groupOf = (p) => GROUPS.find((g) => g.test(p)).key;

test('generated files and the lockfile stay out of the project groups', () => {
  assert.strictEqual(groupOf('package-lock.json'), 'lockfile');
  assert.strictEqual(groupOf('src/changelog-data.js'), 'generated');
  assert.strictEqual(groupOf('src/renderer/vivid.css'), 'generated');
  assert.strictEqual(groupOf('design/VividStore.dc.html'), 'generated');
  assert.strictEqual(groupOf('design/system/screens/store.dom.html'), 'generated');
  assert.strictEqual(groupOf('design/system/vivid.css'), 'styles');
  assert.strictEqual(groupOf('src/core/codename.js'), 'source');
  assert.strictEqual(groupOf('test/e2e.js'), 'tests');
  assert.strictEqual(groupOf('scripts/count-lines.js'), 'tooling');
  assert.strictEqual(groupOf('README.md'), 'docs');
  assert.strictEqual(GROUPS.filter((g) => !g.project).every((g) => g.key !== 'source'), true);
});

test('the table states its totals, exclusions, attribution rule and estimate', () => {
  const row = (key, project, lines) => ({ key, label: key, project, files: 1, lines, nonBlank: lines, agentLines: lines, personLines: 0 });
  const md = markdown({
    commit: 'abcdef1234567', skippedBinary: 3,
    rows: [row('source', true, 10), row('generated', false, 5)],
    project: { files: 1, lines: 10, nonBlank: 10, agentLines: 10, personLines: 0 },
    grand: { files: 2, lines: 15, nonBlank: 15, agentLines: 15, personLines: 0 },
    estimate: { lowHours: 1, highHours: 2, lowWeeks: 0, highWeeks: 0 },
  });
  for (const text of ['Line count at abcdef1', '**Project total**', '**Grand total**', 'not in project total',
    'node scripts/count-lines.js', 'Not counted: 3 binary files', 'git blame', 'Human time estimate', 'This is an estimate']) {
    assert.ok(md.includes(text), text);
  }
});

test('timing gives UTC times and an HH:mm:ss duration', () => {
  assert.deepStrictEqual(timing('2026-12-08T00:55:20Z', '2026-12-08T01:58:05.400Z'), [
    'Workflow started: 2026-12-08T00:55:20Z',
    'Workflow completed: 2026-12-08T01:58:05Z',
    'Workflow duration: 01:02:45',
  ]);
  assert.strictEqual(timing('2026-12-08T00:00:00Z', '2026-12-09T02:00:01Z')[2], 'Workflow duration: 26:00:01');
});

test('missing or impossible timestamps are reported, never guessed', () => {
  for (const [a, b] of [['', '2026-12-08T00:00:00Z'], ['garbage', '2026-12-08T00:00:00Z'], ['2026-12-08T02:00:00Z', '2026-12-08T01:00:00Z']]) {
    const out = timing(a, b);
    assert.strictEqual(out.length, 1);
    assert.match(out[0], /not recorded/);
    assert.doesNotMatch(out[0], /duration:/);
  }
});
