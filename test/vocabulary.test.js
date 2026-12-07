'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../src/core/vocabulary');

// Neutral fixtures only: these are made-up words, not anybody's personal vocabulary.
const good = (entries) => JSON.stringify({ schemaVersion: 1, entries });

test('a valid file is accepted with its count and optional headline', () => {
  const r = V.validate(good({ 'download machine': 'fetch box', apple: 'pear' }));
  assert.equal(r.ok, true);
  assert.equal(r.count, 2);
  assert.equal(r.headline, null);
  const h = V.validate(good({ 'private vocabulary': 'My words', apple: 'pear' }));
  assert.equal(h.headline, 'My words');
  assert.equal(V.validate('﻿' + good({ a: 'b' })).ok, true, 'a byte order mark is allowed');
  assert.equal(V.validate(good({})).ok, true, 'an empty list is valid and changes nothing');
});

test('every rule refuses the whole file and names the problem without its contents', () => {
  const cases = [
    ['not json', 'malformed'],
    ['', 'empty'],
    ['[]', 'wrong-shape'],
    ['{"schemaVersion":1}', 'wrong-shape'],
    ['{"entries":{}}', 'no-version'],
    ['{"schemaVersion":2,"entries":{}}', 'unsupported-version'],
    ['{"schemaVersion":"1","entries":{}}', 'unsupported-version'],
    ['{"schemaVersion":1,"entries":{},"extra":1}', 'unknown-field'],
    ['{"schemaVersion":1,"entries":{"a":"b","a":"c"}}', 'duplicate-key'],
    ['{"schemaVersion":1,"schemaVersion":1,"entries":{}}', 'duplicate-key'],
    ['{"schemaVersion":1,"entries":{"__proto__":"x"}}', 'unsafe-key'],
    ['{"schemaVersion":1,"entries":{"constructor":"x"}}', 'unsafe-key'],
    ['{"schemaVersion":1,"entries":{" ":"x"}}', 'empty-key'],
    ['{"schemaVersion":1,"entries":{"a":1}}', 'not-a-string'],
    ['{"schemaVersion":1,"entries":{"a":{"b":"c"}}}', 'not-a-string'],
    ['{"schemaVersion":1,"entries":{"a":"tab\\there"}}', 'control-character'],
    ['{"schemaVersion":1,"entries":{"a":"b"}} trailing', 'malformed'],
  ];
  for (const [text, code] of cases) {
    const r = V.validate(text);
    assert.equal(r.ok, false, text);
    assert.equal(r.code, code, text);
    assert.equal(r.entries, undefined, 'nothing is handed back from a refused file');
    assert.ok(!V.message(r.code, 'en').includes('tab'), 'the message never echoes the file');
  }
});

test('the size, depth and length bounds sit exactly at their limits', () => {
  assert.equal(V.validate(good({ ['k'.repeat(160)]: 'v' })).ok, true);
  assert.equal(V.validate(good({ ['k'.repeat(161)]: 'v' })).code, 'key-too-long');
  assert.equal(V.validate(good({ ['字'.repeat(160)]: 'v' })).ok, true, 'length counts characters, not bytes');
  assert.equal(V.validate(good({ k: 'v'.repeat(1000) })).ok, true);
  assert.equal(V.validate(good({ k: 'v'.repeat(1001) })).code, 'value-too-long');
  const nest = (n) => '{"a":'.repeat(n) + '1' + '}'.repeat(n);
  assert.doesNotThrow(() => V.parseStrict(nest(8)));
  assert.equal(V.validate(nest(9)).code, 'too-deep');
  const big = {};
  for (let i = 0; i < 400; i++) big[`word number ${i}`] = 'r'.repeat(640);
  const text = good(big);
  assert.ok(Buffer.byteLength(text) > 256 * 1024);
  assert.equal(V.validate(text).code, 'too-large');
  const many = {};
  for (let i = 0; i < 2000; i++) many[`w${i}`] = `r${i}`;
  assert.equal(V.validate(good(many)).count, 2000, 'no fixed entry count');
});

test('replacement: longest first, whole words, plurals and capitals follow', () => {
  const f = V.compile({ 'download machine': 'fetch box', download: 'grab', apple: 'pear', box: 'crate', 'C++': 'cee' });
  assert.equal(f('Download with a download machine'), 'Grab with a fetch box');
  assert.equal(f('two download machines'), 'two fetch boxs', 'a plain s follows the singular');
  assert.equal(f('apples and apple pie'), 'pears and pear pie');
  assert.equal(f('pineapple and applet'), 'pineapple and applet', 'never inside another word');
  assert.equal(f('Apple'), 'Pear');
  assert.equal(f('C++ code'), 'cee code');
  assert.equal(f(''), '');
  const g = V.compile({ owl: 'hawk', owls: 'falcons' });
  assert.equal(g('owls and an owl'), 'falcons and an hawk', 'the file’s own plural wins');
  assert.equal(V.compile({})('unchanged'), 'unchanged');
});

test('messages exist in English, Cantonese and both', () => {
  assert.match(V.message('too-large', 'en'), /256 KB/);
  assert.match(V.message('too-large', 'yue'), /256 KB/);
  assert.match(V.message('too-large', 'both'), / · /);
});
