'use strict';
// Every settings control has an info-button guide, and every guide is complete in both languages.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/renderer/index.html'), 'utf8');

function loadGuides() {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/core/vocabulary.js'), 'utf8'), { window, module: undefined, globalThis: window });
  window.Vocabulary = window.Vocabulary || globalThis.Vocabulary;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/renderer/guides.js'), 'utf8'), { window });
  return window.GUIDES;
}

// The controls in the settings tiles, read from the page itself.
function settingsControls() {
  const start = html.indexOf('id="settings-list"');
  const part = html.slice(start, html.indexOf('</section>', start));
  const ids = [];
  for (const m of part.matchAll(/<(input|select|button|textarea)\b([^>]*)>/g)) {
    const attrs = m[2];
    if (/type="file"/.test(attrs)) continue; // reached through its visible button
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    ids.push(id || `${m[1]}?`);
  }
  if (/id="s-accent"/.test(part)) ids.push('s-accent'); // built at run time inside this box
  return ids;
}

test('every settings control has its own guide', () => {
  const guides = loadGuides();
  const targets = new Set(Object.values(guides).map((g) => g.target.replace(/^#/, '')));
  const controls = settingsControls();
  assert.ok(controls.length >= 20, `found only ${controls.length} controls`);
  const missing = controls.filter((id) => !targets.has(id));
  assert.deepStrictEqual(missing, [], `controls without a guide: ${missing.join(', ')}`);
});

test('every guide is complete in English and Cantonese, with a working sample playground', () => {
  const guides = loadGuides();
  const pair = (p, where) => {
    assert.ok(Array.isArray(p) && p.length === 2 && p.every((s) => typeof s === 'string' && s.trim()), `${where} needs English and Cantonese`);
    assert.notStrictEqual(p[0], p[1], `${where} repeats the English as Cantonese`);
  };
  const seen = new Set();
  for (const [id, g] of Object.entries(guides)) {
    assert.ok(g.target && g.name && g.what && g.steps && g.example && g.play, `${id} is missing a part`);
    pair(g.name, `${id} name`);
    pair(g.what, `${id} explanation`);
    assert.ok(!seen.has(g.what[0]), `${id} repeats another guide's explanation`);
    seen.add(g.what[0]);
    assert.ok(g.steps.length >= 2, `${id} needs at least two steps`);
    g.steps.forEach((s, i) => pair(s, `${id} step ${i + 1}`));
    pair(g.example.try, `${id} example`);
    pair(g.example.expect, `${id} expected result`);
    const p = g.play;
    const sample = p.kind === 'button' ? 1 : p.sample;
    const r = p.result(sample);
    assert.ok(r && Array.isArray(r.text), `${id} playground returns a result`);
    pair(r.text, `${id} playground result`);
  }
});

test('playground samples give the documented results', () => {
  const g = loadGuides();
  assert.match(g['dn-input'].play.result('x'.repeat(61)).text[0], /Too long: 61 of 60/);
  assert.strictEqual(g['dn-input'].play.result('x'.repeat(61)).ok, false);
  assert.match(g['work-folder'].play.result('Lockbox').text[0], /full path/);
  assert.match(g['work-folder'].play.result('').text[0], /temporary folder/);
  assert.match(g['remind-hours'].play.result('6').text[0], /next 15:00/);
  assert.match(g['create-catalog'].play.result('Example/Catalog').text[0], /lower case/);
});
