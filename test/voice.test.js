'use strict';
// Funny levels change the voice only: every level keeps the message word for word, each level
// sounds different, values are clamped, and English + Cantonese mode carries both voices.
const test = require('node:test');
const assert = require('node:assert');
const V = require('../src/core/voice');

const MSG = 'Installed 7-Zip 24.08 to C:/Program Files/7-Zip.';

test('every level and kind keeps the message word for word', () => {
  for (const lang of ['en', 'yue', 'both']) for (const kind of V.KINDS) for (let lv = V.MIN; lv <= V.MAX; lv++) {
    const out = V.style(MSG, { kind, lang, en: lv, yue: lv });
    assert.ok(out.includes(MSG), `${lang} ${kind} ${lv}: ${out}`);
  }
});

test('level 1 adds nothing; the five levels all sound different', () => {
  for (const lang of ['en', 'yue']) for (const kind of V.KINDS) {
    assert.strictEqual(V.style(MSG, { kind, lang, en: 1, yue: 1 }), MSG);
    const outs = new Set();
    for (let lv = 1; lv <= 5; lv++) outs.add(V.style(MSG, { kind, lang, en: lv, yue: lv }));
    assert.strictEqual(outs.size, 5, `${lang} ${kind}`);
  }
});

test('levels are clamped and bad values fall back to the default', () => {
  assert.strictEqual(V.clampLevel(0), 1);
  assert.strictEqual(V.clampLevel(9), 5);
  assert.strictEqual(V.clampLevel('3'), 3);
  assert.strictEqual(V.clampLevel('nope'), V.DEFAULT);
  assert.strictEqual(V.DEFAULT, 5);
});

test('English + Cantonese mode styles with both sliders independently', () => {
  const both = V.style(MSG, { kind: 'success', lang: 'both', en: 1, yue: 5 });
  assert.ok(both.startsWith(MSG));
  assert.ok(/ · /.test(both) && /燒賣/.test(both), both);
  assert.strictEqual(V.style(MSG, { kind: 'success', lang: 'both', en: 1, yue: 1 }), MSG);
});

test('an empty message stays empty and an unknown kind reads as information', () => {
  assert.strictEqual(V.style('', { en: 5 }), '');
  assert.strictEqual(V.style('x', { kind: 'weird', en: 2 }), 'Note: x');
});
