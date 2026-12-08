'use strict';
/* global Shortcuts, ContextMenu, $, $$, t, tf, api, call, state, show, setSetting, openPalette, openNotes, closeNotes, setStoreTab, setBuilderTab,
   doInstall, runQueue, renderList, renderDetail, renderBulk, openEdit, newVersion, openRemove, markRead, deleteNotes, notes, notify, exportList */
// The app's keyboard shortcuts and its right-click menus. Shortcuts are
// registered once here; the menus show them from the same table.
(() => {
const dialogOpen = () => Boolean(document.querySelector('dialog[open]')) || !$('#takeover').hidden;
const unlocked = () => Boolean(state.catalog);
const inField = (target) => Boolean(target && target.closest && target.closest('input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, select, [contenteditable=""], [contenteditable=true]'));
const visibleView = () => ['store', 'builder', 'settings'].find((v) => !$(`#view-${v}`).hidden);

// ---------- shortcuts ----------
const R = (d) => Shortcuts.register(d);
R({ id: 'palette', keys: 'Ctrl+Shift+F', run: () => openPalette() });
R({ id: 'go-store', keys: 'Ctrl+1', when: () => !dialogOpen(), run: () => show('store') });
R({ id: 'go-builder', keys: 'Ctrl+2', when: () => !dialogOpen(), run: () => show('builder') });
R({ id: 'go-settings', keys: 'Ctrl+3', when: () => !dialogOpen(), run: () => show('settings') });
R({ id: 'notifications', keys: 'Ctrl+Shift+N', when: () => !dialogOpen(), run: () => ($('#nc-panel').hidden ? openNotes() : closeNotes()) });
R({ id: 'search', keys: 'Ctrl+F', when: () => !dialogOpen() && ['store', 'settings'].includes(visibleView()), run: () => { const i = visibleView() === 'store' ? $('#store-search') : $('#settings-search'); i.focus(); i.select(); } });
R({ id: 'refresh', keys: 'F5', when: () => !dialogOpen() && unlocked(), run: () => $('#refresh-btn').click() });
R({ id: 'lock', keys: 'Ctrl+L', when: () => !dialogOpen() && unlocked(), run: () => $('#lock-btn').click() });
// Text editing keys are handled by the platform itself; they are listed so menus show them.
for (const [id, keys] of [['cut', 'Ctrl+X'], ['copy', 'Ctrl+C'], ['paste', 'Ctrl+V'], ['select-all', 'Ctrl+A'], ['undo', 'Ctrl+Z'], ['redo', 'Ctrl+Y']]) {
  R({ id, keys, native: true, when: ({ target } = {}) => inField(target) });
}

// ---------- menus ----------
const pkgById = (id) => state.catalog && state.catalog.packages.find((p) => p.id === id);
const copy = async (text) => { try { await call(api.copyText(text)); notify({ body: t('cmCopied'), kind: 'success' }); } catch (err) { notify({ body: err.message, kind: 'error' }); } };

// Text fields: cut, copy, paste, select all, undo and redo through the window's own edit commands.
ContextMenu.addProvider((target) => {
  if (!inField(target) || target.tagName === 'SELECT') return [];
  const field = target.closest('input, textarea, [contenteditable]');
  const ro = field.readOnly || field.disabled;
  const run = (cmd) => () => { field.focus(); call(api.editCommand(cmd)).catch(() => {}); };
  return [
    { section: t('cmText') },
    { label: t('cmCut'), shortcut: 'cut', run: run('cut'), disabled: ro, reason: ro ? t('cmReadOnly') : '' },
    { label: t('cmCopy'), shortcut: 'copy', run: run('copy') },
    { label: t('cmPaste'), shortcut: 'paste', run: run('paste'), disabled: ro, reason: ro ? t('cmReadOnly') : '' },
    { label: t('cmSelectAll'), shortcut: 'select-all', run: run('selectAll') },
    { label: t('cmUndo'), shortcut: 'undo', run: run('undo'), disabled: ro },
    { label: t('cmRedo'), shortcut: 'redo', run: run('redo'), disabled: ro },
  ];
});

// A package in the Store list.
ContextMenu.addProvider((target) => {
  const li = target.closest('#pkg-list li[data-pkg]');
  const p = li && pkgById(li.dataset.pkg);
  if (!p) return [];
  const picked = state.picked.has(p.id);
  const busy = Boolean(state.installing);
  const installed = state.installed.packages[p.id];
  return [
    { section: p.name },
    { label: installed && installed.version !== p.version ? t('update') : installed ? t('reinstall') : t('install'), run: () => { state.selected = p.id; renderList(); renderDetail(); doInstall(p); }, disabled: busy, reason: busy ? t('cmBusy') : '' },
    { label: t('downloadOnly'), run: () => runQueue([{ entry: p, mode: 'save' }]), disabled: busy, reason: busy ? t('cmBusy') : '' },
    { label: t('cmShowDetails'), run: () => { state.selected = p.id; renderList(); renderDetail(); } },
    { label: t('cmSelected'), toggle: { get: () => state.picked.has(p.id), set: (on) => { if (on) state.picked.add(p.id); else state.picked.delete(p.id); renderList(); renderBulk(); } } },
    { label: picked ? t('cmUnselectAll') : t('cmSelectAllPkgs'), run: () => { $$('#pkg-list .pick').forEach((c) => { if (c.checked === picked) c.click(); }); } },
    { label: t('cmCopyName'), run: () => copy(`${p.name} ${p.version}`) },
  ];
});

// A package row in the Builder catalog.
ContextMenu.addProvider((target) => {
  const tr = target.closest('#mgr-rows tr[data-pkg]');
  const p = tr && pkgById(tr.dataset.pkg);
  if (!p) return [];
  const busy = Boolean(state.installing);
  return [
    { section: p.name },
    { label: t('edit'), run: () => openEdit(p) },
    { label: t('newVersion'), run: () => newVersion(p) },
    { label: t('download'), run: () => runQueue([{ entry: p, mode: 'save' }]), disabled: busy, reason: busy ? t('cmBusy') : '' },
    { label: t('cmCopyName'), run: () => copy(`${p.name} ${p.version}`) },
    { label: t('cmCopyId'), run: () => copy(p.id) },
    { label: `${t('remove')}…`, danger: true, run: () => openRemove([p], tr.querySelector('.danger-text')) },
  ];
});

// A notification in the notification centre.
ContextMenu.addProvider((target) => {
  const li = target.closest('#nc-list li[data-note]');
  const n = li && notes.list.find((x) => x.id === li.dataset.note);
  if (!n) return [];
  return [
    { section: n.title || t('notifications') },
    { label: t('ncMarkRead'), run: () => markRead([n.id]), disabled: n.read, reason: n.read ? t('cmAlreadyRead') : '' },
    { label: t('cmCopyText'), run: () => copy([n.title, n.body].filter(Boolean).join('\n')) },
    { label: `${t('cmDeleteNote')}…`, danger: true, run: () => deleteNotes([n.id], li) },
  ];
});

// A setting tile: its switch or choice is right in the menu.
ContextMenu.addProvider((target) => {
  const tile = target.closest('#settings-list .setting');
  if (!tile) return [];
  const name = tile.querySelector('h3')?.textContent || '';
  const rows = [{ section: name }];
  const sw = tile.querySelector(':scope > input.switch, :scope > .gi-wrap > input.switch');
  if (sw) rows.push({ label: name, toggle: { get: () => sw.checked, set: (on) => { if (sw.checked !== on) { sw.checked = on; sw.dispatchEvent(new Event('change')); } } } });
  const sel = tile.querySelector(':scope > select, :scope > .gi-wrap > select') || tile.querySelector('#s-remind-hours');
  if (sel && sel.options.length <= 4) rows.push({ label: name, choice: { options: [...sel.options].map((o) => [o.value, o.textContent]), get: () => sel.value, set: (v) => { sel.value = v; sel.dispatchEvent(new Event('change')); } } });
  else if (sel) rows.push({ label: name, range: { min: 0, max: sel.options.length - 1, get: () => sel.selectedIndex, set: (i) => { sel.selectedIndex = i; sel.dispatchEvent(new Event('change')); }, format: (i) => sel.options[i]?.textContent || '' } });
  const btn = tile.querySelector(':scope > button, :scope > .gi-wrap > button:not(.gi-btn), :scope > div > .row > button:not([hidden]), :scope > div > .row > .gi-wrap > button:not(.gi-btn):not([hidden])');
  if (btn && !btn.disabled) rows.push({ label: btn.textContent.trim(), run: () => btn.click() });
  return rows.length > 1 ? rows : [];
});

// Any element: copy its text, and the per-element tools.
ContextMenu.addProvider((target) => {
  // Copies keep the app's own words even when personal wording is shown.
  const sel = (window.wording ? window.wording.selectionText(window.getSelection()) : String(window.getSelection() || '')).trim();
  const owner = target.closest('button, a, li, td, th, h1, h2, h3, h4, p, label, strong, span, code, pre, kbd') || target;
  const text = (window.wording ? window.wording.originalText(owner) : owner.textContent).trim().replace(/\s+/g, ' ').slice(0, 2000);
  const rows = [];
  if (sel) rows.push({ label: t('cmCopySelection'), shortcut: 'copy', run: () => copy(sel) });
  if (text && !inField(target)) rows.push({ label: t('cmCopyText'), run: () => copy(text) });
  rows.push({ label: t('cmEditAppearance'), disabled: true, reason: t('cmNotBuilt') });
  rows.push({ label: t('cmLockElement'), disabled: true, reason: t('cmNotBuilt') });
  return rows;
});

// The app itself: places to go, and the settings people change most, live.
ContextMenu.addProvider(() => [
  { section: t('cmApp') },
  { label: t('cmGoStore'), shortcut: 'go-store', run: () => show('store') },
  { label: t('cmGoBuilder'), shortcut: 'go-builder', run: () => show('builder') },
  { label: t('cmGoSettings'), shortcut: 'go-settings', run: () => show('settings') },
  { label: t('notifications'), shortcut: 'notifications', run: () => openNotes() },
  { label: t('cmPalette'), shortcut: 'palette', run: () => openPalette() },
  { label: t('clOpen'), run: () => window.changelogView?.open() },
  ...(unlocked() ? [{ label: t('refresh'), shortcut: 'refresh', run: () => $('#refresh-btn').click() }, { label: t('lock'), shortcut: 'lock', run: () => $('#lock-btn').click() }, { label: t('cmExportCsv'), run: () => exportList('csv') }] : []),
  { label: t('theme'), choice: { options: [['system', t('system')], ['light', t('light')], ['dark', t('dark')]], get: () => state.settings.theme, set: (v) => setSetting({ theme: v }) } },
  ...(window.lockboxSchool?.allows('cantonese') === false ? [] : [{ label: t('language'), choice: { options: [['en', 'English'], ['yue', '廣東話'], ['both', 'EN + 粵']], get: () => state.settings.language, set: (v) => setSetting({ language: v }) } }]),
  { label: t('motion'), toggle: { get: () => Boolean(state.settings.motion), set: (on) => setSetting({ motion: on }) } },
  { label: t('sounds'), toggle: { get: () => Boolean(state.settings.sounds), set: (on) => setSetting({ sounds: on }) } },
  { label: t('remindSetting'), toggle: { get: () => state.settings.cleanReminder !== false, set: (on) => setSetting({ cleanReminder: on }) } },
  { label: t('csSetting'), toggle: { get: () => state.settings.buildWatch !== false, set: (on) => setSetting({ buildWatch: on }) } },
]);
})();
