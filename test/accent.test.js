'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/core/accent');

test('clean fills in old settings files and clamps every field', () => {
  assert.deepStrictEqual(A.clean(undefined), { ...A.DEFAULT });
  assert.deepStrictEqual(A.clean({ mode: 'rainbow', lap: 8 }), { ...A.DEFAULT, mode: 'rainbow' });
  const v = A.clean({ mode: 'evil', color: 'red;}', lap: 999, dir: 'sideways', range: '__proto__', from: -5, to: 9999, sat: 0, light: 40, stepped: 'yes' });
  assert.deepStrictEqual(v, { ...A.DEFAULT, lap: 60, from: 0, to: 360, sat: 20, light: 15, stepped: true });
  assert.strictEqual(A.clean({ color: '#ABCDEF' }).color, '#abcdef');
  assert.strictEqual(A.clean({ lap: null }).lap, 8);
});

test('hex and HSV conversions round-trip', () => {
  for (const hex of ['#2f5fb3', '#b3261e', '#00aa88', '#ffffff', '#000000']) {
    const { h, s, v } = A.hexToHsv(hex);
    assert.strictEqual(A.hsvToHex(h, s, v), hex);
  }
  assert.strictEqual(Math.round(A.hexToHsl('#b3261e').h), 3);
});

test('rainbow spans for full, warm, cool and a chosen range', () => {
  assert.deepStrictEqual(A.rainbowSpan({}), { from: 0, to: 360 });
  assert.deepStrictEqual(A.rainbowSpan({ range: 'warm' }), { from: -40, to: 60 });
  assert.deepStrictEqual(A.rainbowSpan({ range: 'custom', from: 300, to: 60 }), { from: 300, to: 420 });
  assert.deepStrictEqual(A.rainbowSpan({ range: 'custom', from: 90, to: 90 }), { from: 90, to: 450 });
});

test('rainbow hue follows direction, bounce and steps', () => {
  assert.strictEqual(A.rainbowHue({}, 0.25), 90);
  assert.strictEqual(A.rainbowHue({ dir: 'reverse' }, 0.25), 270);
  assert.strictEqual(A.rainbowHue({ dir: 'alternate', range: 'cool' }, 0.5), 280);
  assert.strictEqual(A.rainbowHue({ dir: 'alternate', range: 'cool' }, 1), 160);
  assert.strictEqual(A.rainbowHue({ range: 'warm' }, 0), 320);
  const stepped = new Set(Array.from({ length: 200 }, (_, i) => A.rainbowHue({ stepped: true }, i / 200)));
  assert.ok(stepped.size <= 12, `stepped gave ${stepped.size} hues`);
  assert.strictEqual(A.stripStops({ range: 'cool', sat: 80 }, 3).join(' '), 'hsl(160 80% 55%) hsl(220 80% 55%) hsl(280 80% 55%)');
});

test('history keeps the look from before each change, merges quick changes, and never merges a restore', () => {
  const blue = { mode: 'preset', color: '#2f5fb3' };
  const red = { mode: 'preset', color: '#b3261e' };
  const green = { mode: 'custom', color: '#00aa88' };
  const t0 = Date.parse('2026-12-06T10:00:00Z');
  let h = A.recordHistory([], blue, blue, t0);
  assert.equal(h.length, 0);
  h = A.recordHistory(h, blue, red, t0);
  assert.equal(h.length, 1);
  assert.equal(h[0].before.color, '#2f5fb3');
  // A slider drag a second later merges into the same entry.
  h = A.recordHistory(h, red, green, t0 + 1000);
  assert.equal(h.length, 1);
  assert.equal(h[0].before.color, '#2f5fb3');
  // Going back to where the burst started removes the entry.
  assert.equal(A.recordHistory(h, green, blue, t0 + 2000).length, 0);
  // Later, a new entry.
  h = A.recordHistory(h, green, red, t0 + 60000);
  assert.deepEqual(h.map((e) => e.before.color), ['#00aa88', '#2f5fb3']);
  // A restore right after is its own entry.
  h = A.recordHistory(h, red, blue, t0 + 61000, { merge: false });
  assert.deepEqual(h.map((e) => e.before.color), ['#b3261e', '#00aa88', '#2f5fb3']);
  // Capped, and junk is dropped when cleaned.
  for (let i = 0; i < 30; i += 1) h = A.recordHistory(h, i % 2 ? red : blue, i % 2 ? blue : red, t0 + 120000 + i * 60000);
  assert.equal(h.length, A.HISTORY_MAX);
  assert.deepEqual(A.cleanHistory([null, { at: 'nope' }, { at: '2026-12-06T10:00:00Z', before: { color: 'red;}' } }]).map((e) => e.before.color), ['#2f5fb3']);
});
