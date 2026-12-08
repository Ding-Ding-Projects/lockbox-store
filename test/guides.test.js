'use strict';
// Every control in the main areas has an info-button guide, and every guide is complete in both languages.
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
  vm.runInNewContext(fs.readFileSync(path.join(root, 'src/core/changelog.js'), 'utf8'), { window, module: undefined, globalThis: window });
  for (const f of ['guides.js', 'guides-views.js', 'guides-builder.js', 'guides-dialogs.js', 'guides-webstore.js', 'guides-lists.js', 'guides-voice.js', 'guides-folders.js', 'guides-schedules.js', 'guides-school.js', 'guides-dimsum.js']) vm.runInNewContext(fs.readFileSync(path.join(root, 'src/renderer', f), 'utf8'), { window });
  loadGuides.exempt = window.GUIDE_EXEMPT;
  return window.GUIDES;
}

// The controls in Settings, the Store, the Builder, the notification centre and the changelog,
// read from the page itself.
const AREAS = [['view-settings', '</section>'], ['view-store', '</section>'], ['view-builder', '</section>'], ['nc-panel', '</aside>'], ['cl-dlg', '</dialog>'],
  ['wizard', '</dialog>'], ['signin-dlg', '</dialog>'], ['lfs-dlg', '</dialog>'], ['create-dlg', '</dialog>'], ['repo-dlg', '</dialog>'],
  ['test-dlg', '</dialog>'], ['shot-dlg', '</dialog>'], ['edit-dlg', '</dialog>'], ['palette', '</dialog>'], ['takeover', '</div>'],
  ['folder-dlg', '</dialog>'], ['hist-dlg', '</dialog>'], ['backup-dlg', '</dialog>'], ['lost-dlg', '</dialog>'], ['sc-dlg', '</dialog>'], ['school-dlg', '</dialog>']];
function areaControls([area, end]) {
  const start = html.indexOf(`id="${area}"`);
  assert.ok(start > 0, `area ${area} not found`);
  // Read the whole area: count nested tags of the same kind so an inner section does not end it.
  const tag = end.slice(2, -1);
  const open = new RegExp('<' + tag + '[ >]|</' + tag + '>', 'g');
  open.lastIndex = html.lastIndexOf('<', start);
  let depth = 0; let stop = -1;
  for (let m; (m = open.exec(html));) { depth += m[0].startsWith('</') ? -1 : 1; if (depth === 0) { stop = m.index; break; } }
  assert.ok(stop > start, `area ${area} has no end`);
  const part = html.slice(start, stop);
  const ids = [];
  for (const m of part.matchAll(/<(input|select|button|textarea)\b([^>]*)>/g)) {
    const attrs = m[2];
    if (/type="file"/.test(attrs)) continue; // reached through its visible button
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    if (/role="tab"/.test(attrs)) ids.push(`tabs-in-${area}`); // one guide per tab list
    else if (id) ids.push(id);
    else if (/data-w=/.test(attrs)) ids.push('wsb-widths'); // the preview width buttons share one guide
    else if (/data-role=/.test(attrs)) ids.push('wiz-roles'); // the wizard role buttons share one guide
    else if (/name="cr-vis"/.test(attrs)) ids.push('cr-vis'); // the visibility radios too
    else if (/data-args=/.test(attrs)) ids.push('vb-presets'); // and the argument preset buttons
    else if (/data-template=/.test(attrs)) ids.push('wsb-templates'); // so do the template buttons
    else if (/type="submit"/.test(attrs)) ids.push('unlock-submit');
    else ids.push(`${m[1]}?`);
  }
  if (/id="s-accent"/.test(part)) ids.push('s-accent'); // built at run time inside this box
  return ids;
}

test('every control in Settings, Store, Builder, notifications and the changelog has a guide or a stated reason', () => {
  const guides = loadGuides();
  const exempt = loadGuides.exempt || {};
  const covered = new Set();
  for (const [id, g] of Object.entries(guides)) {
    if (/^#[\w-]+$/.test(g.target)) covered.add(g.target.slice(1));
    (g.covers || []).forEach((c) => covered.add(c));
  }
  if (guides['unlock-submit']) covered.add('unlock-submit');
  if (guides['store-tabs']) covered.add('tabs-in-view-store');
  if (guides['builder-tabs']) covered.add('tabs-in-view-builder');
  let total = 0;
  for (const area of AREAS) {
    const controls = areaControls(area);
    total += controls.length;
    const missing = controls.filter((c) => !covered.has(c) && !exempt[c]);
    assert.deepStrictEqual(missing, [], `${area[0]}: controls without a guide: ${missing.join(', ')}`);
  }
  assert.ok(total >= 80, `found only ${total} controls`);
  for (const [c, why] of Object.entries(exempt)) {
    assert.ok(Array.isArray(why) && why[0].length > 20 && why[1] && why[0] !== why[1], `exemption ${c} needs a reason in both languages`);
  }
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

// The web store builder builds its fields and rows at run time, so they are not in index.html.
// Every kind of script-built control carries data-gk, and each kind has one shared guide. The list
// below is written by hand so a kind that loses its guide, or its marker, is noticed.
test('every script-built web store control kind has a shared guide', () => {
  const guides = loadGuides();
  const src = fs.readFileSync(path.join(root, 'src/renderer/site-builder.js'), 'utf8');
  const kinds = new Set([...src.matchAll(/'data-gk': (?:multiline \? 'wsb-textarea' : 'wsb-text'|'([\w-]+)')/g)].map((m) => m[1] || 'wsb-text'));
  if (/multiline \? 'wsb-textarea'/.test(src)) kinds.add('wsb-textarea');
  const expected = ['wsb-text', 'wsb-textarea', 'wsb-seg', 'wsb-switch', 'wsb-slider', 'wsb-stepper', 'wsb-select', 'wsb-colour', 'wsb-image',
    'wsb-faq', 'wsb-block-dup', 'wsb-block-del', 'wsb-page-dup', 'wsb-page-del',
    'wsb-folder', 'wsb-browse', 'wsb-passcode', 'wsb-pass-new', 'wsb-pass-copy', 'wsb-stop'];
  assert.deepStrictEqual([...kinds].sort(), [...expected].sort(), 'the data-gk markers in site-builder.js changed; update this list and the guides');
  for (const k of expected) {
    const g = guides[k];
    assert.ok(g, `no shared guide for ${k}`);
    assert.strictEqual(g.target, `[data-gk="${k}"]`, `${k} guide targets the wrong controls`);
    assert.strictEqual(g.each, true, `${k} guide must be shared by every control of its kind`);
  }
  // The lists built at run time share one guide each, on the list itself.
  for (const id of ['wsb-itabs', 'wsb-pages', 'wsb-layers', 'wsb-palette', 'wsb-stores']) assert.strictEqual(guides[id].target, `#${id}`, `${id} guide sits on its list`);
});

// Lists whose rows are built at run time carry one guide on the list itself. Hand-written list.
test('every run-time list has one guide on the list', () => {
  const guides = loadGuides();
  const lists = { 'mgr-list': '.tblwrap:has(> table > #mgr-rows)', 'installed-list': '.tblwrap:has(> table > #installed-rows)', 'nc-list-rows': '#nc-list', 'rp-list-rows': '#rp-list',
    'hd-list-rows': '#hd-list', 'vb-files': '#vb-files', 'vb-detect': '#vb-detect', 'vb-opts-body': '#vb-opts-body', 'vb-args': '#vb-args', 'b-shots': '#b-shots', 'e-shots': '#e-shots' };
  for (const [id, target] of Object.entries(lists)) {
    assert.ok(guides[id], `no guide for ${id}`);
    assert.strictEqual(guides[id].target, target, `${id} guide is not on its list`);
    const inner = target.match(/#([\w-]+)\)?$/)[1];
    assert.ok(html.includes(`id="${inner}"`), `${inner} is not in the page`);
  }
});
