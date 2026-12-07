'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('the app loads the same visual layer the design boards are built from', () => {
  assert.equal(read('src/renderer/vivid.css'), read('design/system/vivid.css'), 'src/renderer/vivid.css has drifted from design/system/vivid.css');
  const html = read('src/renderer/index.html');
  assert.ok(html.indexOf('href="vivid.css"') > html.indexOf('href="styles.css"'), 'vivid.css must load after styles.css');
  assert.ok(html.indexOf('src="vivid.js"') > html.indexOf('src="app.js"'), 'vivid.js must load after app.js');
});

test('every animation in the visual layer stops when motion is off or reduced', () => {
  const css = read('design/system/vivid.css');
  for (const sel of ['.shell::before', '.brand', '.view h1', '.pkg']) assert.ok(css.includes(`:root[data-motion="off"] ${sel}`), `motion off does not cover ${sel}`);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
