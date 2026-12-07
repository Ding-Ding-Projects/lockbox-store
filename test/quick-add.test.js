'use strict';
// Quick add beside every Settings pointer: every message that sends the person to Settings to set
// or turn on something is on the hand-written list in src/renderer/quick-add.js, and each entry's
// quick control exists and writes the same stored key as the Settings row.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const i18n = read('src/renderer/i18n.js');
const html = read('src/renderer/index.html');
const app = read('src/renderer/app.js');
const main = read('src/main.js');

function list() {
  const window = {};
  vm.runInNewContext(read('src/renderer/quick-add.js'), { window });
  return window.QUICK_ADD;
}

// Every English message, by key.
function messages() {
  const out = {};
  for (const m of i18n.matchAll(/^\s*([A-Za-z0-9_]+): \[(['"])((?:\\.|(?!\2).)*)\2,/gm)) out[m[1]] = m[3];
  return out;
}

// Messages that mention Settings but do not ask the person to set or turn on anything there.
const NOT_POINTERS = {
  wizDone: 'The values it refers to were entered on the previous page of the same guide.',
  ncEmpty: 'Describes where notifications come from; nothing to set.',
  resetDone: 'Reports that Settings were reset; nothing to set.',
  cmGoSettings: 'A navigation command, not a pointer to a value.',
  settings: 'The heading itself.',
  scValues: 'A heading in the schedule editor: the settings a schedule changes.',
  scApiUrl: 'The label of the schedule address box: a web address that answers with settings.',
  searchSettings: 'The search box label.',
  qaSaved: 'The confirmation after a quick entry saved; nothing to set.',
};

test('every message that points to Settings is on the quick-add list or has a stated reason', () => {
  const listed = new Set(list().map((x) => x.message));
  const missing = Object.entries(messages())
    .filter(([k, v]) => /\bSettings\b/.test(v) && !listed.has(k) && !NOT_POINTERS[k])
    .map(([k]) => k);
  assert.deepStrictEqual(missing, []);
});

test('every listed message still exists and says the entry is right here', () => {
  const msgs = messages();
  for (const e of list()) {
    assert.ok(msgs[e.message], `${e.message} is not a message`);
    assert.match(msgs[e.message], /here/i, `${e.message} should say the entry is here`);
  }
});

test('each quick entry and its Settings row share one stored key', () => {
  for (const e of list()) {
    for (const key of e.keys) assert.match(main, new RegExp(`\\b${key}:`), `${key} is not a stored setting`);
    for (const q of e.quick) {
      if (q.startsWith('action:')) {
        // A notification action: the message is shown with that action, and the action writes the key.
        const at = app.indexOf(`t('${e.message}')`);
        assert.ok(at > 0, `${e.message} is never shown`);
        const near = app.slice(at, at + 500);
        assert.ok(near.includes(`t('${q.slice(7)}')`), `${e.message} has no ${q.slice(7)} action`);
        assert.ok(e.keys.some((k) => near.includes(`${k}: true`) || (k === 'lfsEnabled' && near.includes('enabled: true'))), `${e.message} action does not write ${e.keys}`);
      } else {
        const id = q.slice(1);
        const tag = (html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`)) || [])[0];
        assert.ok(tag, `quick entry ${q} is missing`);
        const key = (tag.match(/data-quick-key="([^"]+)"/) || [])[1];
        assert.ok(e.keys.includes(key), `${q} writes ${key}, not ${e.keys}`);
      }
    }
    for (const r of e.row) {
      assert.match(html, new RegExp(`id="${r.slice(1)}"`), `Settings row ${r} is missing`);
    }
  }
  // The rows really write those keys.
  assert.match(app, /\$\('#s-remind'\)\.addEventListener\('change', \(e\) => setSetting\(\{ cleanReminder:/);
  assert.match(app, /funnyEn' : 'funnyYue'/);
  assert.match(main, /lfsEnabled: Boolean\(enabled\)/);
});
