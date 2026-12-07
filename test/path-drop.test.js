'use strict';
// Every folder and file path box has a drop helper beside it. The hand-written list in
// src/renderer/path-drop.js names each box; this test finds path boxes in the page and the
// renderer code and fails when one is missing from the list or is never given its helper.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const html = read('src/renderer/index.html');
const app = read('src/renderer/app.js');
const folders = read('src/renderer/folders.js');
const site = read('src/renderer/site-builder.js');

function boxes() {
  const window = {};
  vm.runInNewContext(read('src/renderer/path-drop.js'), { window, document: {} });
  return window.PATH_BOXES;
}

test('every path box written into the page is on the list', () => {
  const listed = new Set(boxes().map((b) => b.sel));
  const found = [];
  for (const m of html.matchAll(/<input\b([^>]*)>/g)) {
    const a = m[1];
    if (/type="(file|checkbox|radio|range|color|password|number|hidden)"/.test(a)) continue;
    const id = (a.match(/\bid="([^"]+)"/) || [])[1];
    const hint = `${id || ''} ${(a.match(/aria-label="([^"]+)"/) || [])[1] || ''} ${(a.match(/placeholder="([^"]+)"/) || [])[1] || ''}`;
    if (/folder|\bpath\b|%TEMP%|setup\.exe/i.test(hint) && id) found.push(`#${id}`);
  }
  assert.ok(found.length >= 3, `expected the known path boxes, found ${found}`);
  assert.deepStrictEqual(found.filter((s) => !listed.has(s)), []);
});

test('every path box built at run time is on the list', () => {
  const listed = new Set(boxes().map((b) => b.sel));
  // The web store folder and the folder, file and log values of the install options.
  assert.match(site, /'data-gk': 'wsb-folder'/);
  assert.ok(listed.has('[data-gk="wsb-folder"]'));
  for (const k of ['folder', 'file', 'save']) assert.ok(listed.has(`.opt-${k} input`), `.opt-${k} input missing`);
  // Any other run-time input labelled as a folder or path must be added to the list.
  const runtime = [...site.matchAll(/el\('input', \{([^}]*)\}/g), ...app.matchAll(/el\('input', \{([^}]*)\}/g)]
    .map((m) => m[1]).filter((a) => /folder|\bpath\b/i.test(a));
  const known = runtime.filter((a) => !/wsb-folder/.test(a));
  assert.deepStrictEqual(known, [], 'a run-time path box is not on the list');
});

test('every listed box is given its helper in the code', () => {
  for (const b of boxes()) {
    if (b.sel.startsWith('#')) {
      assert.ok(app.includes(`window.PathDrop.attach($('${b.sel}')`) || folders.includes(`window.PathDrop.attach($('${b.sel}')`), `${b.sel} has no helper`);
    } else if (b.sel.startsWith('[data-gk')) {
      assert.match(site, /window\.PathDrop\.attach\(folder,/);
      assert.match(site, /folderDrop\)\)/, 'the web store folder helper is not placed beside the box');
    } else {
      assert.match(app, /const drop = window\.PathDrop\.attach\(input,/);
      assert.match(app, /input, browse, clear\),\n\s+drop,/);
    }
  }
});

test('a drop on the helper never reaches the window-wide wording drop', () => {
  const pd = read('src/renderer/path-drop.js');
  for (const ev of ['dragover', 'drop']) assert.match(pd, new RegExp(`addEventListener\\('${ev}', [^\\n]*e\\.preventDefault\\(\\); e\\.stopPropagation\\(\\)|addEventListener\\('${ev}', async \\(e\\) => \\{\\n\\s+e\\.preventDefault\\(\\);\\n\\s+e\\.stopPropagation\\(\\)`));
  // The old whole-row drop on the installer folder is gone: a drop elsewhere never changes a path.
  assert.doesNotMatch(app, /pathRow\.addEventListener\('drop'/);
});
