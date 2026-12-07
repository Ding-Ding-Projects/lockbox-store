'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// Load the renderer's shortcut table with a stand-in document and window.
function load() {
  const listeners = [];
  global.document = { addEventListener: (n, fn) => listeners.push([n, fn]) };
  global.window = {};
  delete require.cache[require.resolve('../src/renderer/shortcuts.js')];
  require('../src/renderer/shortcuts.js');
  return { S: global.window.Shortcuts, keydown: listeners.find(([n]) => n === 'keydown')[1] };
}
const key = (k, mods = {}) => ({ key: k, ctrlKey: false, shiftKey: false, altKey: false, ...mods, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, target: {} });

test('a registered binding runs only in its context and is shown only there', () => {
  const { S, keydown } = load();
  let ran = 0; let ok = true;
  S.register({ id: 'x', keys: 'Ctrl+Shift+F', when: () => ok, run: () => { ran += 1; } });
  keydown(key('F', { ctrlKey: true, shiftKey: true }));
  assert.strictEqual(ran, 1);
  assert.strictEqual(S.label('x'), 'Ctrl+Shift+F');
  ok = false;
  keydown(key('F', { ctrlKey: true, shiftKey: true }));
  assert.strictEqual(ran, 1);
  assert.strictEqual(S.label('x'), '');
  assert.strictEqual(S.label('missing'), '');
});

test('modifiers must match exactly and platform bindings are never intercepted', () => {
  const { S, keydown } = load();
  let ran = 0;
  S.register({ id: 'one', keys: 'Ctrl+1', run: () => { ran += 1; } });
  S.register({ id: 'copy', keys: 'Ctrl+C', native: true });
  keydown(key('1', { ctrlKey: true, shiftKey: true }));
  assert.strictEqual(ran, 0);
  keydown(key('1', { ctrlKey: true }));
  assert.strictEqual(ran, 1);
  const e = key('c', { ctrlKey: true });
  keydown(e);
  assert.strictEqual(e.defaultPrevented, false);
  assert.strictEqual(S.label('copy'), 'Ctrl+C');
});

test('every shortcut a menu shows is registered in the shortcut table', () => {
  const dir = path.join(__dirname, '..', 'src', 'renderer');
  const src = ['menus.js', 'contextmenu.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  const shown = new Set([...src.matchAll(/shortcut: '([\w-]+)'/g)].map((m) => m[1]));
  const registered = new Set([...src.matchAll(/id: '([\w-]+)', keys: '/g)].map((m) => m[1]));
  for (const [, id] of src.matchAll(/\['([\w-]+)', '(?:Ctrl|Shift|Alt|F\d)[^']*'\]/g)) registered.add(id);
  assert.ok(shown.size >= 10, `found ${shown.size} shown shortcuts`);
  for (const id of shown) assert.ok(registered.has(id), `menu shows "${id}" but it is not registered`);
});

test('menus never print key text by hand: the keys column comes only from the table', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'contextmenu.js'), 'utf8');
  assert.match(src, /Shortcuts\.label\(it\.shortcut/);
  assert.ok(!/['"`]Ctrl\+[A-Z0-9]['"`]/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'menus.js'), 'utf8').replace(/keys: '[^']*'|\['[\w-]+', '[^']*'\]/g, '')));
});
