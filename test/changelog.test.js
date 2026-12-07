'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');
const C = require('../src/core/changelog');
const DATA = require('../src/changelog-data');

test('subjects fall into honest categories', () => {
  assert.strictEqual(C.categorize('Fix website build and make releases manual'), 'fixed');
  assert.strictEqual(C.categorize('Add encrypted package core: chunked AES-GCM'), 'security');
  assert.strictEqual(C.categorize('Design boards for screenshots'), 'design');
  assert.strictEqual(C.categorize('Record the fresh-machine launch'), 'docs');
  assert.strictEqual(C.categorize('Add the clean-up reminder'), 'added');
  assert.strictEqual(C.categorize('Redesign the app with an aurora backdrop'), 'changed');
});

test('typed dates: ISO, the locale order, partial and impossible input', () => {
  assert.deepStrictEqual(C.parseDate('2026-12-07'), { ok: true, date: '2026-12-07' });
  assert.deepStrictEqual(C.parseDate('12/07/2026', 'en-US'), { ok: true, date: '2026-12-07' });
  assert.deepStrictEqual(C.parseDate('07/12/2026', 'en-GB'), { ok: true, date: '2026-12-07' });
  assert.deepStrictEqual(C.parseDate('7.12.26', 'de-DE'), { ok: true, date: '2026-12-07' });
  assert.strictEqual(C.parseDate('12/07', 'en-US').reason, 'partial');
  assert.strictEqual(C.parseDate('2026-12', 'en-US').reason, 'partial');
  assert.strictEqual(C.parseDate('2026-02-30').reason, 'invalid');
  assert.strictEqual(C.parseDate('next tuesday', 'en-US').reason, 'invalid');
  assert.strictEqual(C.parseDate('   ').reason, 'empty');
});

test('presets are bounded ranges ending today', () => {
  const today = new Date(2026, 11, 7);
  assert.deepStrictEqual(C.preset('7d', today), { from: '2026-12-01', to: '2026-12-07' });
  assert.deepStrictEqual(C.preset('month', today), { from: '2026-12-01', to: '2026-12-07' });
  assert.deepStrictEqual(C.preset('year', today), { from: '2026-01-01', to: '2026-12-07' });
  assert.deepStrictEqual(C.preset('all', today), { from: '', to: '' });
});

const SAMPLE = {
  repository: 'o/r',
  versions: [
    { version: '2.0', released: '2026-12-07T12:00:00Z', entries: [
      { sha: 'a'.repeat(40), date: '2026-12-07T12:00:00Z', category: 'added', en: 'Add menus', yue: '加選單' },
      { sha: 'b'.repeat(40), date: '2026-12-01T12:00:00Z', category: 'fixed', en: 'Fix the build', yue: '' }] },
    { version: '1.5', released: '2026-11-20T12:00:00Z', entries: [] },
    { version: '1.0', released: '2026-11-01T12:00:00Z', entries: [
      { sha: 'c'.repeat(40), date: '2026-11-01T12:00:00Z', category: 'added', en: 'Add menus first draft', yue: '' }] },
  ],
};

test('search and date range compose instead of overriding each other', () => {
  const m = (s) => /menus/.test(s); m.filtered = true;
  assert.strictEqual(C.filter(SAMPLE, { match: m }).count, 2);
  assert.strictEqual(C.filter(SAMPLE, { from: '2026-12-01', match: m }).count, 1);
  assert.strictEqual(C.filter(SAMPLE, { from: '2026-12-02' }).count, 1);
  const none = (s) => /zzz/.test(s); none.filtered = true;
  assert.strictEqual(C.filter(SAMPLE, { match: none }).versions.length, 0);
});

test('an unfiltered view keeps a version with no recorded changes', () => {
  const all = C.filter(SAMPLE);
  assert.deepStrictEqual(all.versions.map((v) => v.version), ['2.0', '1.5', '1.0']);
  assert.match(C.toText(all), /1\.5, released .*\n {2}No recorded changes in this version\./);
});

test('exports keep the full SHA, the link and the range in the file', () => {
  const view = C.filter(SAMPLE, { from: '2026-12-01', to: '2026-12-07' });
  const md = C.toMarkdown(view, { from: '2026-12-01', to: '2026-12-07', query: 'menu', mode: 'regex', lang: 'both', repository: 'o/r' });
  assert.match(md, /Range: 2026-12-01 to 2026-12-07\. Search \(regular expression\): menu/);
  assert.ok(md.includes(`https://github.com/o/r/commit/${'a'.repeat(40)}`));
  assert.ok(md.includes(`commit ${'a'.repeat(40)}`));
  assert.ok(md.includes('  加選單'));
  const txt = C.toText(view, { lang: 'en' });
  assert.ok(txt.includes(`(commit ${'b'.repeat(40)})`));
  assert.ok(!txt.includes('加選單'));
});

test('the bundled changelog covers every released tag with real commit links', () => {
  assert.ok(DATA.versions.length >= 19);
  for (const v of DATA.versions) {
    assert.ok(v.version === 'next' || v.released, `${v.version} has a release date`);
    for (const e of v.entries) {
      assert.match(e.sha, /^[0-9a-f]{40}$/);
      assert.ok(C.CATEGORIES.includes(e.category));
      assert.ok(e.en.length > 0);
    }
  }
  const root = path.join(__dirname, '..');
  let shallow = true;
  try { shallow = execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: root, encoding: 'utf8' }).trim() !== 'false'; } catch { /* no git here */ }
  if (shallow) return;
  const tags = execFileSync('git', ['tag', '--list', 'v*'], { cwd: root, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  const shipped = new Set(DATA.versions.map((v) => v.tag));
  const generated = execFileSync('git', ['merge-base', '--is-ancestor', DATA.generatedFrom, 'HEAD'], { cwd: root }) !== null;
  assert.ok(generated);
  for (const tag of tags) {
    const atOrBefore = (() => { try { execFileSync('git', ['merge-base', '--is-ancestor', tag, DATA.generatedFrom], { cwd: root }); return true; } catch { return false; } })();
    if (atOrBefore) assert.ok(shipped.has(tag), `${tag} is in the changelog`);
  }
  for (const e of DATA.versions.flatMap((v) => v.entries)) execFileSync('git', ['rev-parse', '--verify', '--quiet', `${e.sha}^{commit}`], { cwd: root });
});
