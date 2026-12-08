'use strict';
/* global RegexBuilder, i18n, InstallOptions */
const api = window.lockbox;
const { t, tf } = i18n;
// Controls School mode has taken out of the page are still found by the code that owns them.
const $ = (s, r = document) => r.querySelector(s) || (r === document && window.__hiddenStore ? window.__hiddenStore.querySelector(s) : null);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = { settings: {}, base: {}, overlay: {}, catalog: null, selected: null, installing: null, hasSaved: [], picked: new Set(), catPicked: new Set(), stab: 'all', installed: { packages: {}, history: [] }, queue: null };

// ---------- helpers ----------
function fmtBytes(n) {
  if (!Number.isFinite(n)) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i += 1; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}
function fmtMs(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}
function clock(d = new Date()) { return d.toLocaleTimeString('en-GB', { hour12: false }); }
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
// ---------- notifications ----------
// Every message is a non-blocking toast in the bottom-right corner and is kept in the notification centre.
// Errors and warnings stay until dismissed; everything else leaves after a few seconds.
const NOTE_KEY = 'lockbox-notifications';
const NOTE_MAX = 300;
const notes = { list: [], picked: new Set() };
try { const saved = JSON.parse(localStorage.getItem(NOTE_KEY) || '[]'); if (Array.isArray(saved)) notes.list = saved.filter((n) => n && typeof n.id === 'string').slice(0, NOTE_MAX); } catch { notes.list = []; }
function saveNotes() { try { localStorage.setItem(NOTE_KEY, JSON.stringify(notes.list.slice(0, NOTE_MAX))); } catch { /* storage full: the centre keeps this session only */ } }
// The funny level styles the voice of every message (notifications, results, confirmations and
// warnings alike); the message itself is kept word for word.
function voiceStyle(txt, kind = 'info') {
  const fs0 = (typeof state !== 'undefined' && state.settings) || {};
  return window.Voice ? window.Voice.style(txt, { kind, lang: fs0.language || 'en', en: fs0.funnyEn, yue: fs0.funnyYue }) : txt;
}
window.voiceStyle = voiceStyle;
function notify({ title = '', body = '', kind = 'info', actions = [], toastIt = true } = {}) {
  const styled = (txt) => voiceStyle(txt, kind);
  if (body) body = styled(body); else if (title) title = styled(title);
  const entry = { id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, time: Date.now(), kind, title: String(title).slice(0, 300), body: String(body).slice(0, 2000), read: false };
  notes.list.unshift(entry);
  notes.list.length = Math.min(notes.list.length, NOTE_MAX);
  saveNotes();
  renderNoteBadge();
  if (!$('#nc-panel').hidden) renderNotes();
  if (!toastIt) return entry;
  const sticky = kind === 'error' || kind === 'warning';
  let timer = null;
  const close = () => { clearTimeout(timer); n.classList.add('leaving'); setTimeout(() => n.remove(), 250); };
  const n = el('div', { class: `toast ${kind}`, role: sticky ? 'alert' : 'status' },
    el('div', { class: 'toast-text' }, entry.title ? el('strong', {}, entry.title) : null, entry.body ? el('span', {}, entry.body) : null),
    actions.length ? el('div', { class: 'toast-actions' }, actions.map(([label, fn]) => el('button', { class: 'btn text', type: 'button', onclick: () => { close(); fn(); } }, label))) : null,
    el('button', { class: 'toast-x', type: 'button', 'aria-label': t('dismiss'), title: t('dismiss'), onclick: () => { close(); markRead([entry.id]); } }, '×'));
  $('#toasts').append(n);
  if (!sticky) timer = setTimeout(close, 6000);
  return entry;
}
function toast(text, kind = 'info') { return notify({ body: text, kind }); }
function beep(ok) {
  if (!state.settings.sounds) return;
  try {
    const ctx = new AudioContext();
    const notes = ok ? [523, 659, 784] : [330, 220];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.12);
      o.stop(ctx.currentTime + i * 0.12 + 0.3);
    });
  } catch { /* sound is optional; the visible result already says what happened */ }
}
async function call(promise) {
  const r = await promise;
  if (!r.ok) { const e = new Error(r.error.message); e.code = r.error.code; throw e; }
  return r.value;
}

// ---------- views ----------
function show(view) {
  $$('.view').forEach((v) => {
    const on = v.id === `view-${view}`;
    if (on && v.hidden) { v.classList.toggle('view-enter', false); void v.offsetWidth; v.classList.add('view-enter'); }
    v.hidden = !on;
  });
  $$('.rail-item[data-view]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.view === view));
  if (view === 'builder') prefillBuilder();
  $('#main').focus({ preventScroll: true });
}
$$('.rail-item[data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
// Material ripple: a circle grows from the press point. Skipped when motion is off or reduced.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest?.('.btn, .icon-btn, .rail-item .ico');
  if (!b || b.disabled || document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = b.getBoundingClientRect(); const size = Math.max(r.width, r.height) * 2.2;
  const dot = el('span', { class: 'ripple', 'aria-hidden': 'true' });
  dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  b.append(dot);
  dot.addEventListener('animationend', () => dot.replaceWith());
});

// ---------- settings ----------
// The settings in effect: the saved ones with any schedule that is on right now laid over them.
// Settings controls always show and change the saved values; a schedule never changes them.
function setBase(base) {
  state.base = base || {};
  const o = state.overlay || {};
  const eff = { ...state.base };
  for (const k of ['language', 'theme', 'motion', 'sounds', 'funnyEn', 'funnyYue', 'dialogEmoji', 'displayName']) if (k in o) eff[k] = o[k];
  if (o.accent) eff.appearance = { ...(state.base.appearance || {}), mode: 'custom', color: o.accent };
  window.lockboxSchool?.effective(eff); // School mode wins over saved values and schedules
  state.settings = eff;
  return eff;
}
window.lockboxOpenSchedules = () => { show('settings'); const tile = document.querySelector('#sc-tile'); if (tile) { tile.scrollIntoView({ block: 'center' }); document.querySelector('#sc-add')?.focus(); } };
window.lockboxScheduleOverlay = (overlay) => {
  state.overlay = overlay || {};
  setBase(state.base);
  i18n.setDisplayName(state.overlay.displayName || state.base.displayName || '');
  applySettings();
};
function applySettings() {
  const s = state.settings;
  const b = state.base && Object.keys(state.base).length ? state.base : s;
  i18n.applyLanguage(s.language);
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.motion = s.motion ? 'on' : 'off';
  // The editor keeps showing the saved look; a scheduled accent is only painted.
  window.appearance?.sync(b.appearance, b.appearanceHistory);
  if (state.overlay?.accent) window.appearance?.apply(s.appearance);
  window.comingSoon?.sync();
  window.changelogView?.sync();
  window.displayNameView?.sync();
  window.personalWording?.sync();
  window.Fold?.refresh();
  window.Guide?.refresh();
  $('#s-language').value = b.language;
  $('#s-theme').value = b.theme;
  $('#s-motion').checked = b.motion;
  $('#s-sounds').checked = b.sounds;
  syncFunny(b);
  $('#s-remind').checked = s.cleanReminder !== false;
  fillRemindHours(s.cleanReminderHours);
  $('#s-autoupdate').checked = s.autoUpdate !== false;
  $('#s-keep').checked = s.keepFiles;
  $('#s-work').value = s.workFolder;
  $('#s-secrets').textContent = state.hasSaved.length
    ? `Saved on this computer with Windows protected storage: ${state.hasSaved.join(', ')}.`
    : 'Nothing is saved. Passwords and tokens are kept only while the app is open.';
  if (!$('#u-registry').value) $('#u-registry').value = s.registry;
  if (!$('#u-repo').value) $('#u-repo').value = s.repository;
  if (!$('#u-user').value) $('#u-user').value = s.pullUser;
}
async function refreshSettings() {
  const v = await call(api.getSettings());
  setBase(v.settings);
  state.hasSaved = v.hasSaved;
  applySettings();
}
window.lockboxSetSetting = (patch) => setSetting(patch);
// A settings file restored from the folder history is read back and applied at once.
window.addEventListener('lockbox:settings-restored', () => { refreshSettings().catch(() => {}); });
async function setSetting(patch) {
  setBase(await call(api.setSettings(patch)));
  applySettings();
  return state.settings;
}
$('#s-language').addEventListener('change', (e) => setSetting({ language: e.target.value }));
$('#s-theme').addEventListener('change', (e) => setSetting({ theme: e.target.value }));
$('#s-motion').addEventListener('change', (e) => setSetting({ motion: e.target.checked }));
$('#s-sounds').addEventListener('change', (e) => setSetting({ sounds: e.target.checked }));
// Funny levels and the dialog emoji switch.
function syncFunny(s) {
  const en = window.Voice.clampLevel(s.funnyEn); const yue = window.Voice.clampLevel(s.funnyYue);
  $('#s-funny-en').value = String(en); $('#s-funny-en-out').textContent = String(en);
  $('#s-funny-yue').value = String(yue); $('#s-funny-yue-out').textContent = String(yue);
  $('#wiz-funny-en').value = String(en); $('#wiz-funny-en-out').textContent = String(en);
  $('#wiz-funny-yue').value = String(yue); $('#wiz-funny-yue-out').textContent = String(yue);
  $('#s-dialog-emoji').checked = s.dialogEmoji !== false;
  document.documentElement.dataset.dialogEmoji = s.dialogEmoji !== false ? 'on' : 'off';
  funnySample(en, yue, s.language);
}
function funnySample(en, yue, lang) {
  const sample = window.Voice.style(t('funnySampleText'), { kind: 'success', lang: lang || 'en', en, yue });
  $('#s-funny-sample').textContent = `${t('funnySample')} ${sample}`;
}
for (const k of ['en', 'yue']) {
  const box = $(`#s-funny-${k}`);
  box.addEventListener('input', () => { $(`#s-funny-${k}-out`).textContent = box.value; funnySample(Number($('#s-funny-en').value), Number($('#s-funny-yue').value), state.settings.language); });
  box.addEventListener('change', () => setSetting({ [k === 'en' ? 'funnyEn' : 'funnyYue']: Number(box.value) }));
  $(`#s-funny-${k}-reset`).addEventListener('click', () => { setSetting({ [k === 'en' ? 'funnyEn' : 'funnyYue']: window.Voice.DEFAULT }); toast(t(k === 'en' ? 'funnyResetEnDone' : 'funnyResetYueDone'), 'success'); });
}
$('#s-dialog-emoji').addEventListener('change', (e) => setSetting({ dialogEmoji: e.target.checked }));
// Quick add: every quick entry named in quick-add.js writes the same stored key as its Settings row.
for (const box of document.querySelectorAll('[data-quick-key]')) {
  const out = document.getElementById(`${box.id}-out`);
  box.addEventListener('input', () => { if (out) out.textContent = box.value; });
  box.addEventListener('change', async () => { await setSetting({ [box.dataset.quickKey]: box.type === 'checkbox' ? box.checked : Number(box.value) }); toast(t('qaSaved'), 'success'); });
}
$('#s-remind').addEventListener('change', (e) => setSetting({ cleanReminder: e.target.checked }));
$('#s-remind-hours').addEventListener('change', (e) => setSetting({ cleanReminderHours: Number(e.target.value) }));
$('#s-remind-reset').addEventListener('click', () => setSetting({ cleanReminder: true, cleanReminderHours: 3 }));
$('#s-autoupdate').addEventListener('change', (e) => setSetting({ autoUpdate: e.target.checked }));

// Automatic updates: the main process reports each state; the restart only happens when the person asks.
const UPDATE_TEXT = { idle: 'updIdle', checking: 'updChecking', downloading: 'updDownloading', ready: 'updReady', none: 'updNone', error: 'updError', unsupported: 'updUnsupported' };
function showUpdate(st) {
  if (!st) return;
  const key = UPDATE_TEXT[st.state] || 'updIdle';
  const extra = (st.state === 'error' || st.state === 'unsupported') && st.message ? ` ${st.message}` : '';
  $('#update-status').textContent = t(key) + extra;
  $('#update-restart').hidden = st.state !== 'ready';
  $('#update-check').disabled = ['checking', 'downloading', 'ready', 'unsupported'].includes(st.state);
  if (st.state === 'ready' && !showUpdate.told) { showUpdate.told = true; toast(t('updReady')); }
}
if (api.updates) {
  api.updates.onState(showUpdate);
  call(api.updates.get()).then(showUpdate).catch(() => {});
  $('#update-check').addEventListener('click', async () => showUpdate(await call(api.updates.check())));
  $('#update-restart').addEventListener('click', () => call(api.updates.restart()));
}
$('#s-keep').addEventListener('change', (e) => setSetting({ keepFiles: e.target.checked }));
$('#s-work').addEventListener('change', (e) => setSetting({ workFolder: e.target.value.trim() }));
$('#s-forget').addEventListener('click', async (ev) => {
  const names = { catalogPassword: t('catalogPassword'), pullToken: t('pullToken'), pushToken: t('pushToken') };
  if (!state.hasSaved.length) { toast(t('noSecrets')); return; }
  if (!await window.superConfirm({ anchor: ev.currentTarget, action: t('forgetAction'), items: state.hasSaved.map((n) => names[n] || n), details: t('forgetDetails'), verb: t('forgetVerb') })) return;
  for (const n of ['catalogPassword', 'pullToken', 'pushToken']) await call(api.setSecret(n, ''));
  await refreshSettings();
  toast('Saved secrets were removed from this computer.');
});
$('#s-reset').addEventListener('click', async (ev) => {
  if (!await window.superConfirm({ anchor: ev.currentTarget, action: t('resetAction'), items: [t('resetItems')], details: t('resetHelp'), verb: t('resetVerb') })) return;
  setBase(await call(api.resetSettings())); applySettings(); toast(t('resetDone'), 'success');
});

const settingsRx = new RegexBuilder($('#settings-regex'), $('#settings-regex-btn'), $('#settings-search'), () => {
  const m = settingsRx.matcher();
  $$('.setting').forEach((row) => { row.hidden = !m(`${row.textContent} ${row.dataset.keywords}`); });
});

// ---------- store ----------
const storeRx = new RegexBuilder($('#store-regex'), $('#store-regex-btn'), $('#store-search'), () => renderList());
$('#store-sort').addEventListener('change', () => renderList());

$('#unlock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#unlock-err').textContent = '';
  const input = {
    registry: $('#u-registry').value.trim(),
    repository: $('#u-repo').value.trim(),
    pullUser: $('#u-user').value.trim(),
    pullToken: $('#u-token').value,
    password: $('#u-password').value,
    remember: $('#u-remember').checked,
  };
  const btn = e.submitter;
  btn.disabled = true;
  try {
    await setSetting({ registry: input.registry, repository: input.repository, pullUser: input.pullUser });
    if (input.pullToken) await call(api.setSecret('pullToken', input.pullToken)).catch(() => {});
    state.catalog = await call(api.loadCatalog(input));
    $('#u-password').value = '';
    onUnlocked();
    await refreshSettings();
  } catch (err) {
    $('#unlock-err').textContent = err.message;
  } finally { btn.disabled = false; }
});

function onUnlocked() {
  $('#unlock-form').hidden = true;
  $('#store-body').hidden = false;
  $('#lock-btn').hidden = false;
  // Each catalog is its own store: its name is the heading.
  $('#store-h').removeAttribute('data-i18n');
  $('#store-h').textContent = state.catalog.name || t('store');
  $('#catalog-status').textContent = `${state.catalog.name} · ${state.settings.repository} · updated ${new Date(state.catalog.updatedAt).toLocaleString('en-GB', { hour12: false })}`;
  renderList();
  renderCatalog();
  renderInstalled();
}

$('#lock-btn').addEventListener('click', async () => {
  await call(api.lock());
  state.catalog = null;
  state.selected = null;
  $('#store-body').hidden = true;
  $('#unlock-form').hidden = false;
  $('#lock-btn').hidden = true;
  $('#store-h').setAttribute('data-i18n', 'store');
  $('#store-h').textContent = t('store');
  $('#catalog-status').textContent = t('locked');
  state.picked.clear();
  state.catPicked.clear();
  renderCatalog();
});
$('#refresh-btn').addEventListener('click', async () => {
  try { state.catalog = await call(api.loadCatalog({})); onUnlocked(); toast('Catalog refreshed.'); } catch (err) { toast(err.message, 'error'); }
});

function visiblePackages() {
  if (!state.catalog) return [];
  const m = storeRx.matcher();
  let list = state.catalog.packages.filter((p) => m(`${p.name} ${p.id} ${p.publisher} ${p.description} ${p.version}`));
  if (state.stab === 'updates') list = list.filter((p) => hasUpdate(p));
  const sort = $('#store-sort').value;
  if (sort === 'new') list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  else if (sort === 'size') list.sort((a, b) => b.size - a.size);
  else list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

function avatar(name) {
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return el('span', { class: 'avatar', style: `--h:${hue}`, 'aria-hidden': 'true' }, name.slice(0, 1).toUpperCase());
}

function renderList() {
  const ul = $('#pkg-list');
  ul.replaceChildren();
  if (!state.catalog) return;
  const list = visiblePackages();
  $('#pkg-count').textContent = `${list.length} / ${state.catalog.packages.length}`;
  if (!state.catalog.packages.length) { ul.append(el('li', { class: 'empty' }, t('emptyCatalog'))); renderDetail(); return; }
  if (!list.length) { ul.append(el('li', { class: 'empty' }, t('noMatch'))); return; }
  list.forEach((p, i) => {
    const li = el('li', { style: `--i:${Math.min(i, 20)}`, 'data-pkg': p.id },
      el('input', { type: 'checkbox', class: 'pick', 'aria-label': `Select ${p.name}`, checked: state.picked.has(p.id), onchange: (e) => { if (e.target.checked) state.picked.add(p.id); else state.picked.delete(p.id); renderBulk(); } }),
      el('button', {
        class: `pkg${state.selected === p.id ? ' sel' : ''}`,
        'aria-pressed': String(state.selected === p.id),
        onclick: () => { state.selected = p.id; renderList(); renderDetail(); },
      },
      avatar(p.name),
      el('span', { class: 'pkg-text' }, el('strong', {}, p.name), el('small', {}, `${p.version} · ${p.publisher || p.id} · ${fmtBytes(p.size)}`),
        hasUpdate(p) ? el('span', { class: 'tag upd', title: `${t('updateAvailable')}: ${state.installed.packages[p.id].version} → ${p.version}` }, el('span', { class: 'sr-only' }, `${t('updateAvailable')}: `), `${state.installed.packages[p.id].version} → ${p.version}`) : null),
      inst(p).requiresAdmin ? el('span', { class: 'chip small', title: 'Requires administrator' }, 'Admin') : null));
    ul.append(li);
  });
  renderBulk();
  renderDetail();
}

function renderDetail() {
  const box = $('#detail');
  box.replaceChildren();
  const p = state.catalog?.packages.find((x) => x.id === state.selected);
  if (!p) { box.append(el('p', { class: 'muted' }, t('selectPackage'))); return; }
  box.append(
    el('div', { class: 'detail-head' }, avatar(p.name), el('div', {}, el('h2', {}, p.name), el('p', { class: 'muted' }, `${p.publisher || 'Unknown publisher'} · ${p.id}`))),
    el('p', {}, p.description || 'No description.'),
    galleryFor(p) || "",
    el('dl', { class: 'facts' },
      el('dt', {}, 'Version'), el('dd', {}, p.version),
      el('dt', {}, 'Download'), el('dd', {}, fmtBytes(p.size)),
      el('dt', {}, 'Installed size'), el('dd', {}, `${fmtBytes(p.payloadSize)} in ${p.fileCount} files`),
      el('dt', {}, 'Command'), el('dd', { class: 'mono' }, `${inst(p).command} ${inst(p).args}`.trim()),
      el('dt', {}, 'Success codes'), el('dd', {}, inst(p).successCodes.join(', ')),
      state.installed.packages[p.id] ? [el('dt', {}, 'On this computer'), el('dd', {}, `${state.installed.packages[p.id].version} · ${new Date(state.installed.packages[p.id].at).toLocaleString('en-GB', { hour12: false })}`)] : null,
      el('dt', {}, 'Published'), el('dd', {}, new Date(p.createdAt).toLocaleString('en-GB', { hour12: false })),
      p.history?.length ? [el('dt', {}, 'Earlier versions'), el('dd', {}, p.history.map((h) => h.version).join(', '))] : null),
    inst(p).requiresAdmin ? el('p', { class: 'chip warnchip' }, 'Requires administrator: Windows will ask for your consent.') : '',
    el('div', { class: 'row' },
      el('button', { class: 'btn filled', id: 'install-btn', onclick: () => doInstall(p), disabled: state.installing ? true : false }, hasUpdate(p) ? t('update') : state.installed.packages[p.id] ? t('reinstall') : t('install')),
      el('button', { class: 'btn tonal', id: 'save-btn', onclick: () => runQueue([{ entry: p, mode: 'save' }]), disabled: state.installing ? true : false }, t('downloadOnly')),
      el('button', { class: 'btn text', id: 'detail-edit', type: 'button', onclick: () => openEdit(p), title: t('editAppHint') }, t('editApp')),
      el('button', { class: 'btn text', id: 'detail-newver', type: 'button', onclick: () => { show('builder'); newVersion(p); } }, t('newVersion'))),
    el('ol', { class: 'stages', id: 'install-stages', hidden: true }),
  );
}

const INSTALL_STAGES = [['download', 'Download, verify and decrypt'], ['run', 'Run installer'], ['cleanup', 'Clean up']];
function stageList(container, stages) {
  container.hidden = false;
  container.replaceChildren(...stages.map(([k, label]) => el('li', { 'data-stage': k, class: 'pending' }, el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', { class: 'label' }, label), el('span', { class: 'meta' }), el('span', { class: 'bar', 'aria-hidden': 'true' }, el('span')))));
}
function markStage(container, key, meta, frac) {
  const items = $$('li', container);
  const idx = items.findIndex((li) => li.dataset.stage === key);
  if (idx < 0) return;
  items.forEach((li, i) => { li.className = i < idx ? 'done' : i === idx ? 'active' : li.className === 'done' ? 'done' : 'pending'; });
  if (meta != null) $('.meta', items[idx]).textContent = meta;
  if (frac != null) $('.bar > span', items[idx]).style.width = `${Math.round(frac * 100)}%`;
}

async function doInstall(p) {
  if (state.installing) return;
  state.installing = p.id;
  const start = Date.now();
  renderDetail();
  const stages = $('#install-stages');
  stageList(stages, INSTALL_STAGES);
  markStage(stages, 'download', `started ${clock()}`, 0);
  const off = api.onInstallProgress((ev) => {
    if (ev.id !== p.id) return;
    if (ev.stage === 'download') markStage(stages, 'download', `${fmtBytes(ev.done)} of ${fmtBytes(ev.total)} · ${fmtMs(Date.now() - start)}`, ev.total ? ev.done / ev.total : null);
    else if (ev.stage === 'run') markStage(stages, 'run', ev.command, null);
    else if (ev.stage === 'cleanup') markStage(stages, 'cleanup', '', 1);
    else if (ev.stage === 'source') markStage(stages, 'download', 'from the second destination', null);
  });
  try {
    const r = await call(api.install({ entry: p }));
    $$('li', stages).forEach((li) => { li.className = r.ok ? 'done' : li.className; });
    takeover(r.ok, r.ok ? `${p.name} ${t('installed')}` : `${p.name} ${t('failed')}`, [
      ['Package', `${p.name} ${p.version}`],
      ['Command', r.command],
      ['Exit code', String(r.exitCode)],
      ['Time taken', fmtMs(r.totalMs ?? r.elapsedMs)],
      ['Finished', clock()],
      r.closedAfter && r.closedAfter.length ? [t('closedAfter'), r.closedAfter.join(', ')] : null,
      r.source === 'cheaplfs' ? ['Downloaded from', 'Second destination (the registry copy was missing or unreachable, or you chose this copy first)'] : null,
      r.rebootRequired ? ['Note', 'The installer says a restart is needed to finish. Restart when you are ready.'] : null,
      r.keptAt ? ['Installer files kept at', r.keptAt] : null,
    ], r.ok ? null : r.outputTail, r.ok ? '' : (r.cancelled ? 'Administrator consent was cancelled, so nothing was installed. Choose Install again and accept the Windows prompt.' : r.error || 'Check the exit code in the installer vendor documentation, or try the command with different arguments in the Builder.'));
  } catch (err) {
    takeover(false, `${p.name} ${t('failed')}`, [['Package', `${p.name} ${p.version}`], ['Error', err.message], ['Finished', clock()]], null,
      err.code === 'LBX_WRONG_PASSWORD' ? 'The catalog password no longer opens this package. Lock and unlock the catalog with the current password.' : 'Check the network connection and the registry details, then try again.');
  } finally {
    off();
    state.installing = null;
    const btn = $('#install-btn');
    if (btn) btn.disabled = false;
    await refreshInstalled();
  }
}

// ---------- notification centre ----------
const ncRx = new RegexBuilder($('#nc-regex'), $('#nc-regex-btn'), $('#nc-search'), () => renderNotes());
const NOTE_ICON = { info: 'ℹ', success: '✓', warning: '!', error: '✕' };
function renderNoteBadge() {
  const unread = notes.list.filter((n) => !n.read).length;
  const b = $('#nc-badge');
  b.textContent = unread > 99 ? '99+' : String(unread);
  b.hidden = unread === 0;
  $('#nc-open').setAttribute('aria-label', unread ? tf('ncOpenUnread', { n: unread }) : t('notifications'));
}
function noteMatches() {
  const m = ncRx.matcher();
  const kind = $('#nc-kind').value;
  // While School mode is on, notes about what it hides are kept but not shown.
  const school = window.lockboxSchool?.on() ? window.lockboxSchool : null;
  return notes.list.filter((n) => (kind === 'all' || (kind === 'unread' ? !n.read : n.kind === kind)) && m(`${n.title} ${n.body}`) && !(school && school.mentionsHidden(`${n.title} ${n.body}`)));
}
function fmtNoteTime(ms) { const d = new Date(ms); return `${d.toLocaleDateString()} ${d.toTimeString().slice(0, 8)}`; }
function renderNotes() {
  const shown = noteMatches();
  for (const id of [...notes.picked]) if (!notes.list.some((n) => n.id === id)) notes.picked.delete(id);
  $('#nc-count').textContent = tf('ncCount', { shown: shown.length, total: notes.list.length, picked: notes.picked.size });
  const any = notes.picked.size > 0;
  for (const id of ['#nc-read', '#nc-delete']) $(id).disabled = !any;
  $('#nc-list').replaceChildren(...(shown.length ? shown.map((n) => el('li', { class: `nc-item ${n.kind}${n.read ? '' : ' unread'}`, 'data-note': n.id },
    el('input', { type: 'checkbox', 'aria-label': tf('ncPick', { what: n.title || n.body.slice(0, 60) }), checked: notes.picked.has(n.id), onchange: (e) => { if (e.target.checked) notes.picked.add(n.id); else notes.picked.delete(n.id); renderNotes(); } }),
    el('span', { class: 'nc-ico', 'aria-hidden': 'true' }, NOTE_ICON[n.kind] || 'ℹ'),
    el('div', { class: 'nc-text' }, n.title ? el('strong', {}, n.title) : null, n.body ? el('span', {}, n.body) : null, el('time', { datetime: new Date(n.time).toISOString() }, fmtNoteTime(n.time))),
    n.read ? null : el('button', { class: 'btn text small', type: 'button', onclick: () => markRead([n.id]) }, t('ncMarkRead'))))
    : [el('li', { class: 'nc-empty' }, notes.list.length ? t('ncNoMatch') : t('ncEmpty'))]));
}
function markRead(ids) {
  let changed = false;
  for (const n of notes.list) if (ids.includes(n.id) && !n.read) { n.read = true; changed = true; }
  if (changed) { saveNotes(); renderNoteBadge(); if (!$('#nc-panel').hidden) renderNotes(); }
}
function openNotes() {
  $('#nc-panel').hidden = false;
  $('#nc-open').setAttribute('aria-expanded', 'true');
  renderNotes();
  $('#nc-search').focus();
}
function closeNotes() {
  $('#nc-panel').hidden = true;
  $('#nc-open').setAttribute('aria-expanded', 'false');
  $('#nc-open').focus();
}
$('#nc-open').addEventListener('click', () => ($('#nc-panel').hidden ? openNotes() : closeNotes()));
$('#nc-close').addEventListener('click', closeNotes);
$('#nc-panel').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.supercf')) { e.preventDefault(); closeNotes(); } });
$('#nc-kind').addEventListener('change', renderNotes);
$('#nc-all').addEventListener('click', () => { for (const n of noteMatches()) notes.picked.add(n.id); renderNotes(); });
$('#nc-invert').addEventListener('click', () => { for (const n of noteMatches()) { if (notes.picked.has(n.id)) notes.picked.delete(n.id); else notes.picked.add(n.id); } renderNotes(); });
$('#nc-read').addEventListener('click', () => { markRead([...notes.picked]); notes.picked.clear(); renderNotes(); });
$('#nc-readall').addEventListener('click', () => markRead(notes.list.map((n) => n.id)));
async function deleteNotes(ids, anchor) {
  const picked = notes.list.filter((n) => ids.includes(n.id));
  if (!picked.length) return;
  const ok = await window.superConfirm({ anchor, action: tf('ncDeleteAction', { n: picked.length }), items: picked.map((n) => n.title || n.body.slice(0, 80)), verb: t('ncDeleteVerb') });
  if (!ok) return;
  notes.list = notes.list.filter((n) => !ids.includes(n.id));
  for (const id of ids) notes.picked.delete(id);
  saveNotes();
  renderNoteBadge();
  renderNotes();
  notify({ body: tf('ncDeleted', { n: picked.length }), kind: 'success' });
}
$('#nc-delete').addEventListener('click', (e) => deleteNotes([...notes.picked], e.currentTarget));
async function exportNotes(format) {
  // Exports what the current search and filter show, or only the selected ones when some are selected.
  const shown = noteMatches();
  const rows = (notes.picked.size ? shown.filter((n) => notes.picked.has(n.id)) : shown).map((n) => ({ time: new Date(n.time).toISOString(), kind: n.kind, read: n.read, title: n.title, body: n.body }));
  try {
    const r = await call(api.exportNotifications({ rows, format }));
    if (!r.cancelled) notify({ body: tf('exported', { n: r.count, path: r.path }), kind: 'success' });
  } catch (err) { toast(err.message, 'error'); }
}
$('#nc-csv').addEventListener('click', () => exportNotes('csv'));
$('#nc-json').addEventListener('click', () => exportNotes('json'));
renderNoteBadge();
// The end-to-end run raises notifications directly, so it can check how they behave.
if (api.isE2E) window.__testNotify = (kind, body) => notify({ kind, body });
if (api.isE2E) window.__testRemind = () => showReminder();

// ---------- clean-up reminder ----------
// A small note in the toast area. It never takes focus, never covers the screen and waits while a result,
// a dialog, an install or a full-screen view is showing. The main process decides when one is due.
const REMIND_HOURS = [3, 4, 6, 8, 12, 24];
function fillRemindHours(value) {
  const sel = $('#s-remind-hours');
  sel.replaceChildren(...REMIND_HOURS.map((h) => el('option', { value: String(h) }, tf('remindHours', { h }))));
  sel.value = String(REMIND_HOURS.includes(Number(value)) ? Number(value) : 3);
}
function remindBusy() {
  return !$('#takeover').hidden || !!document.querySelector('dialog[open]') || !!state.installing || !!(state.queue && !state.queue.finished) || !!document.fullscreenElement;
}
function showReminder() {
  if ($('#toasts .remind')) return false;
  const hours = Number(state.settings.cleanReminderHours) || 3;
  let timer = null;
  const close = () => { clearTimeout(timer); n.classList.add('leaving'); setTimeout(() => n.remove(), 250); };
  const n = el('div', { class: 'toast remind', role: 'status' },
    el('span', { class: 'remind-rice', 'aria-hidden': 'true' }),
    el('div', { class: 'remind-text' }, el('strong', {}, t('remindTitle')), el('span', {}, t('remindWhy'))),
    el('div', { class: 'remind-actions' },
      el('button', { class: 'btn text', type: 'button', onclick: close }, t('remindCleaned')),
      el('button', { class: 'btn text', type: 'button', onclick: close }, tf('remindLater', { h: hours })),
      el('button', { class: 'btn text', type: 'button', onclick: () => { close(); setSetting({ cleanReminder: false }); notify({ body: t('remindOffDone'), kind: 'info', actions: [[t('qaTurnOn'), async () => { await setSetting({ cleanReminder: true }); toast(t('qaRemindOn'), 'success'); }]] }); } }, t('remindOff'))),
    el('button', { class: 'toast-x', type: 'button', 'aria-label': t('dismiss'), title: t('dismiss'), onclick: close }, '×'));
  $('#toasts').append(n);
  timer = setTimeout(close, 30000);
  return true;
}
if (api.reminder) {
  api.reminder.onDue(() => {
    if (state.settings.cleanReminder === false || remindBusy()) return;
    if (showReminder()) { api.reminder.shown(); notify({ title: t('remindTitle'), body: t('remindWhy'), toastIt: false }); }
  });
}

// ---------- takeover ----------
let lastFocus = null;
function takeover(ok, title, facts, output, help) {
  beep(ok);
  lastFocus = document.activeElement;
  const box = $('#takeover');
  box.className = `takeover ${ok ? 'success' : 'failure'}`;
  $('#to-title').textContent = `${ok ? '✓' : '✕'} ${voiceStyle(title, ok ? 'success' : 'error')}`;
  $('#to-facts').replaceChildren(...facts.filter(Boolean).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  const pre = $('#to-output');
  pre.hidden = !output?.length;
  pre.textContent = output?.length ? output.join('\n') : '';
  $('#to-help').textContent = help || '';
  box.hidden = false;
  $('#to-close').focus();
  clearTimeout(box.timer);
  // Success leaves on its own; a failure stays until it is dismissed.
  if (ok) box.timer = setTimeout(closeTakeover, 7000);
}
function closeTakeover() { $('#takeover').hidden = true; if (lastFocus) lastFocus.focus(); }
$('#to-close').addEventListener('click', closeTakeover);
$('#takeover').addEventListener('click', (e) => { if (e.target.id === 'takeover' && e.currentTarget.classList.contains('success')) closeTakeover(); });

// ---------- builder ----------
function prefillBuilder() {
  const s = state.settings;
  if (!$('#b-registry').value) $('#b-registry').value = s.registry;
  if (!$('#b-repo').value) $('#b-repo').value = s.repository;
  if (!$('#b-user').value) $('#b-user').value = s.pushUser;
}
function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64); }
// ---------- visual builder: what runs ----------
const vb = { folder: '', files: [], detected: new Map(), asText: false, testing: false };
function tokenize(str) {
  const out = [];
  let cur = '';
  let q = false;
  for (const ch of String(str || '')) {
    if (ch === '"') q = !q;
    if (/\s/.test(ch) && !q) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function argList() { return tokenize($('#b-args').value); }
function setArgs(value, { focus } = {}) {
  $('#b-args').value = Array.isArray(value) ? value.join(' ') : String(value || '');
  renderArgs(focus);
  updatePreview();
  if (!vb.inOpts) { vb.inOpts = true; try { renderOptionsSoon(); } finally { vb.inOpts = false; } }
}
let optTimer = null;
function renderOptionsSoon() { clearTimeout(optTimer); optTimer = setTimeout(() => { if (typeof renderOptions === 'function' && !document.activeElement?.closest?.('#vb-opts-body input')) renderOptions(); }, 30); }
function renderArgs(focusIndex) {
  const list = argList();
  const box = $('#vb-args');
  box.replaceChildren(...list.map((a, i) => el('span', { class: 'argchip', role: 'listitem' },
    el('button', { type: 'button', class: 'mv', 'aria-label': tf('vbMoveLeft', { arg: a }), disabled: i === 0, onclick: () => { const l = argList(); [l[i - 1], l[i]] = [l[i], l[i - 1]]; setArgs(l, { focus: i - 1 }); } }, '‹'),
    el('code', {}, a),
    el('button', { type: 'button', class: 'mv', 'aria-label': tf('vbMoveRight', { arg: a }), disabled: i === list.length - 1, onclick: () => { const l = argList(); [l[i + 1], l[i]] = [l[i], l[i + 1]]; setArgs(l, { focus: i + 1 }); } }, '›'),
    el('button', { type: 'button', class: 'x', 'aria-label': tf('vbRemoveArg', { arg: a }), onclick: () => { const l = argList(); l.splice(i, 1); setArgs(l); $('#vb-add').focus(); } }, '✕'))));
  if (!list.length) box.append(el('span', { class: 'hint' }, t('vbNoArgs')));
  if (focusIndex != null) box.children[focusIndex]?.querySelector('code')?.parentElement.querySelector('.x')?.focus();
  box.hidden = vb.asText;
  $('#b-args').hidden = !vb.asText;
}
function addArg() {
  vb.autoArgs = false;
  const v = $('#vb-add').value.trim();
  if (!v) return;
  setArgs([...argList(), ...tokenize(v)]);
  $('#vb-add').value = '';
}
$('#vb-add').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addArg(); } });
$('#vb-add-btn').addEventListener('click', addArg);
$('#vb-astext').addEventListener('click', () => {
  vb.asText = !vb.asText;
  $('#vb-astext').setAttribute('aria-pressed', String(vb.asText));
  $('#vb-astext').textContent = t(vb.asText ? 'vbAsChips' : 'vbAsText');
  renderArgs();
  if (vb.asText) $('#b-args').focus();
});
$('#b-args').addEventListener('input', () => { renderArgs(); updatePreview(); });
function updatePreview() {
  const cmd = $('#b-command').value.trim() || 'setup.exe';
  const isMsi = /\.msi$/i.test(cmd);
  const line = isMsi ? `msiexec /i "${cmd}" ${$('#b-args').value}` : `${/\s/.test(cmd) ? `"${cmd}"` : cmd} ${$('#b-args').value}`;
  $('#b-preview').replaceChildren(el('span', { class: 'prompt', 'aria-hidden': 'true' }, $('#b-admin').checked ? '# ' : '> '), line.trim(), $('#b-admin').checked ? el('span', { class: 'tag' }, t('asAdmin')) : '');
}
['#b-command', '#b-admin'].forEach((s) => $(s).addEventListener('input', updatePreview));
$('#b-command').addEventListener('change', () => chooseFile($('#b-command').value.trim(), { keepArgs: true }));

const FILE_ICON = { '.exe': '⬢', '.msi': '◆', '.bat': '›_', '.cmd': '›_', '.ps1': 'PS' };
function renderFiles() {
  const box = $('#vb-files');
  if (!vb.files.length) { box.replaceChildren(el('p', { class: 'hint' }, vb.folder ? t('vbNoRunnable') : t('vbNoFolder'))); return; }
  const cur = $('#b-command').value.trim();
  box.replaceChildren(...vb.files.map((f, i) => {
    const d = vb.detected.get(f.rel);
    const ext = (f.rel.match(/\.[^.]+$/) || [''])[0].toLowerCase();
    const on = f.rel === cur;
    return el('button', {
      type: 'button', role: 'radio', class: `vb-file${on ? ' on' : ''}`, 'aria-checked': String(on), tabindex: on || (!cur && i === 0) ? '0' : '-1',
      onclick: () => chooseFile(f.rel),
      onkeydown: (e) => {
        const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!k) return;
        e.preventDefault();
        const next = box.children[(i + k + vb.files.length) % vb.files.length];
        next.focus(); next.click();
      },
    },
    el('span', { class: `ficon k-${ext.slice(1)}`, 'aria-hidden': 'true' }, FILE_ICON[ext] || '•'),
    el('span', { class: 'fmeta' }, el('strong', { class: 'mono' }, f.rel), el('small', {}, `${fmtBytes(f.size)}${d ? ` · ${d.label}` : ` · ${t('vbReading')}`}`),
      f.best ? el('span', { class: 'tag ok' }, t('vbRecommended')) : ''));
  }));
}
// Administrator is ticked for installer types that need it, and unticked again
// when the choice changes, unless the publisher set it by hand.
function setAutoAdmin(on) {
  if (vb.manualAdmin) return;
  $('#b-admin').checked = Boolean(on);
}
$('#b-admin').addEventListener('change', () => { vb.manualAdmin = true; });
async function chooseFile(rel, { keepArgs = false } = {}) {
  if (!rel) return;
  $('#b-command').value = rel;
  renderFiles();
  updatePreview();
  let d = vb.detected.get(rel);
  if (!d && vb.folder) { try { d = await call(api.detect(vb.folder, rel)); vb.detected.set(rel, d); } catch { d = null; } }
  renderFiles();
  renderDetect(d, keepArgs);
}
function renderDetect(d, keepArgs) {
  const box = $('#vb-detect');
  vb.kind = d?.kind || null;
  if (!d) { box.hidden = true; renderOptions(); return; }
  box.hidden = false;
  const apply = (args) => { setArgs(args); setAutoAdmin(d.needsAdmin); updatePreview(); toast(tf('vbApplied', { args: args || t('vbNone') }), 'success'); };
  const BADGE = { nsis: 'NSIS', inno: 'INNO', msi: 'MSI', installshield: 'IS', 'wix-burn': 'WIX', squirrel: 'SQ', 'advanced-installer': 'AI', 'electron-nsis': 'EB', script: '>_', msix: 'MSIX', unknown: '?' };
  box.replaceChildren(
    el('div', { class: 'row wrap between detect-row' },
      el('span', { class: 'detect-badge', 'aria-hidden': 'true' }, BADGE[d.kind] || '?'),
      el('div', { class: 'grow' }, el('strong', {}, d.kind === 'unknown' ? t('vbUnknown') : tf('vbDetected', { kind: d.label })),
        el('p', { class: 'hint' }, d.args ? tf('vbSuggest', { args: d.args }) : t('vbNoSilent'), d.note ? ` ${d.note}` : '', d.needsAdmin ? ` ${t('vbNeedsAdmin')}` : '')),
      d.args ? el('button', { type: 'button', class: 'btn filled', onclick: () => apply(d.args) }, t('vbUseSuggested')) : ''),
    d.alternatives.length ? el('div', { class: 'presets', role: 'group', 'aria-label': t('vbAlternatives') }, el('span', { class: 'hint' }, t('vbAlternatives')), ...d.alternatives.map((a) => el('button', { type: 'button', class: 'chip', onclick: () => apply(a) }, a))) : '');
  if (!keepArgs && (!$('#b-args').value.trim() || vb.autoArgs) && d.args) { setArgs(d.args); vb.autoArgs = true; }
  else if (!keepArgs && vb.autoArgs && !d.args) { setArgs(''); }
  if (!keepArgs) setAutoAdmin(d.needsAdmin);
  updatePreview();
  renderOptions();
}
async function loadFiles(r) {
  vb.folder = r.folder;
  vb.detected.clear();
  const sizes = new Map(r.tree.map((f) => [f.rel, f.size]));
  vb.files = r.runnable.map((rel) => ({ rel, size: sizes.get(rel) ?? NaN })).sort((a, b) => a.rel.split('/').length - b.rel.split('/').length || a.rel.localeCompare(b.rel));
  const guess = r.runnable.find((x) => /^setup\.exe$/i.test(x)) || r.runnable.find((x) => /\.msi$/i.test(x)) || r.runnable.find((x) => /\.exe$/i.test(x)) || r.runnable[0];
  vb.files.forEach((f) => { f.best = f.rel === guess; });
  renderFiles();
  await Promise.all(vb.files.slice(0, 24).map(async (f) => { try { vb.detected.set(f.rel, await call(api.detect(vb.folder, f.rel))); } catch { /* shown as unread */ } }));
  renderFiles();
  if (guess && !$('#b-command').value) chooseFile(guess);
  else if ($('#b-command').value) renderDetect(vb.detected.get($('#b-command').value.trim()), true);
}
$('#vb-pick').addEventListener('click', async () => {
  const folder = $('#b-folder').value.trim();
  if (!folder) { toast(t('vbNoFolder'), 'error'); $('#b-folder').focus(); return; }
  try {
    const rel = await call(api.pickFile(folder));
    if (!rel) return;
    if (!vb.files.some((f) => f.rel === rel)) { vb.files.push({ rel, size: NaN }); }
    chooseFile(rel);
  } catch (err) { toast(err.message, 'error'); }
});

// ---------- options builder (per installer type) ----------
function renderOptions() {
  const box = $('#vb-opts');
  const schema = vb.kind ? InstallOptions.schemaFor(vb.kind) : null;
  if (!schema) { box.hidden = true; return; }
  box.hidden = false;
  $('#vb-opts-h').textContent = tf('vbOptsFor', { kind: schema.title.replace(/ options$/, '') });
  const { values, extras } = InstallOptions.parseArgs(vb.kind, $('#b-args').value);
  // Each change starts from the arguments as they are now, so switches added
  // elsewhere since this panel was drawn are never dropped.
  const update = (key, v) => {
    const cur = InstallOptions.parseArgs(vb.kind, $('#b-args').value);
    cur.values[key] = v;
    values[key] = v;
    setArgs(InstallOptions.buildArgs(vb.kind, cur.values, cur.extras));
  };
  void extras;
  $('#vb-opts-body').replaceChildren(...schema.options.map((o) => {
    const id = `opt-${o.id}`;
    if (o.kind === 'toggle') {
      return el('label', { class: 'opt opt-toggle', for: id },
        el('input', { type: 'checkbox', class: 'switch', id, checked: Boolean(values[o.id]), onchange: (e) => update(o.id, e.target.checked) }),
        el('span', {}, el('b', {}, o.label), o.help ? el('small', {}, o.help) : '', el('code', { class: 'mono' }, o.on)));
    }
    if (o.kind === 'choice') {
      return el('div', { class: 'opt opt-choice', role: 'radiogroup', 'aria-label': o.label }, el('b', {}, o.label),
        el('div', { class: 'seg' }, ...o.choices.map(([val, arg, label]) => el('button', {
          type: 'button', role: 'radio', 'aria-checked': String((values[o.id] ?? '') === val), class: (values[o.id] ?? '') === val ? 'sel' : '', title: arg || t('vbNoSwitch'),
          onclick: () => { update(o.id, val); renderOptions(); },
        }, label))));
    }
    return richValue(o, id, values, update);
  }));
}

// ---------- rich value controls ----------
// Every value option gets a control suited to what it holds: folders and files
// get browsers and one-tap locations, lists get token editors with on/off
// toggles and suggestions. Typing stays possible everywhere.
const BSL = String.fromCharCode(92);
const KIND_OF = { dir: 'folder', log: 'save', transforms: 'file', tasks: 'tokens', components: 'tokens', addlocal: 'tokens', group: 'name' };
const TOKEN_SUGGEST = {
  tasks: ['desktopicon', 'quicklaunchicon', 'associate', 'addtopath', 'startup'],
  components: ['main', 'help', 'plugins', 'languages'],
  addlocal: ['ALL'],
};
function appName() { return ($('#b-name').value.trim() || 'App').replace(/[<>:"/|?*]/g, ''); }
function relToPackage(p) {
  const root = (vb.folder || '').replace(/[\\/]+$/, '');
  if (root && p.toLowerCase().startsWith(root.toLowerCase() + BSL)) return p.slice(root.length + 1);
  return p;
}
function richValue(o, id, values, update) {
  const kind = KIND_OF[o.id] || 'text';
  const set = (v) => { update(o.id, v); renderOptions(); };
  const input = el('input', { id, value: values[o.id] || '', placeholder: o.placeholder || '', spellcheck: 'false', autocomplete: 'off',
    onchange: (e) => set(e.target.value.trim()), 'aria-describedby': `${id}-help` });
  const head = [el('b', {}, o.label), el('small', { id: `${id}-help` }, o.help || t(`optHelp_${kind}`))];
  const clear = values[o.id] ? el('button', { type: 'button', class: 'btn text small', 'aria-label': tf('optClear', { what: o.label }), onclick: () => set('') }, t('clear')) : '';
  if (kind === 'folder' || kind === 'save' || kind === 'file') {
    const browse = el('button', { type: 'button', class: 'btn tonal small', onclick: async () => {
      try {
        const picked = await call(api.pick({
          mode: kind, title: o.label,
          defaultPath: kind === 'save' ? (values[o.id] || `${appName()}-setup.log`) : kind === 'file' ? (vb.folder || '') : (values[o.id] || ''),
          filters: kind === 'file' ? [{ name: 'Transforms', extensions: ['mst'] }, { name: 'All files', extensions: ['*'] }] : kind === 'save' ? [{ name: 'Log files', extensions: ['log', 'txt'] }] : [],
        }));
        if (picked) set(kind === 'file' ? relToPackage(picked) : picked);
      } catch (err) { toast(err.message, 'error'); }
    } }, kind === 'folder' ? t('optBrowseFolder') : t('optBrowseFile'));
    const places = kind === 'folder' ? [
      ['Program Files', `%ProgramFiles%${BSL}${appName()}`],
      ['Program Files (x86)', `%ProgramFiles(x86)%${BSL}${appName()}`],
      [t('optPerUser'), `%LOCALAPPDATA%${BSL}Programs${BSL}${appName()}`],
      ['C:' + BSL + 'Apps', `C:${BSL}Apps${BSL}${appName()}`],
    ] : kind === 'save' ? [
      [t('optTempLog'), `%TEMP%${BSL}${appName()}-setup.log`],
      [t('optPublicLog'), `%PUBLIC%${BSL}Documents${BSL}${appName()}-setup.log`],
    ] : [];
    const chips = places.map(([label, value]) => el('button', { type: 'button', class: `chip${values[o.id] === value ? ' sel' : ''}`, title: value, onclick: () => set(value) }, label));
    const note = kind === 'folder' && values[o.id] && !/^([a-z]:\\|%[a-z()0-9_]+%|\\\\)/i.test(values[o.id])
      ? el('p', { class: 'opt-warn', role: 'status' }, t('optNotAbsolute')) : '';
    const drop = window.PathDrop.attach(input, { kind: kind === 'folder' ? 'folder' : 'file', ext: kind === 'file' ? ['mst'] : kind === 'save' ? ['log', 'txt'] : [], accept: (p) => { set(kind === 'file' ? relToPackage(p) : p); } });
    return el('div', { class: `opt opt-value opt-${kind}` }, ...head,
      el('div', { class: 'opt-pathrow' }, el('span', { class: 'opt-ico', 'aria-hidden': 'true' }, kind === 'folder' ? '📁' : '📄'), input, browse, clear),
      drop,
      chips.length ? el('div', { class: 'chips opt-places', role: 'group', 'aria-label': t('optQuick') }, ...chips) : '', note,
      kind !== 'file' ? el('p', { class: 'hint' }, t('optTargetNote')) : '');
  }
  if (kind === 'tokens') {
    const negatable = o.id === 'tasks';
    const tokens = String(values[o.id] || '').split(',').map((x) => x.trim()).filter(Boolean);
    const write = (list) => set(list.join(','));
    const list = el('div', { class: 'tokens', role: 'list', 'aria-label': o.label }, ...tokens.map((tok, i) => {
      const off = negatable && tok.startsWith('!');
      const name = off ? tok.slice(1) : tok;
      return el('span', { class: `token${off ? ' off' : ''}`, role: 'listitem' },
        negatable ? el('button', { type: 'button', class: 'tk-toggle', role: 'switch', 'aria-checked': String(!off), 'aria-label': tf(off ? 'optTurnOn' : 'optTurnOff', { name }),
          onclick: () => { const l = tokens.slice(); l[i] = off ? name : `!${name}`; write(l); } }, off ? '○' : '●') : '',
        el('code', {}, name), negatable ? el('small', {}, off ? t('optOff') : t('optOn')) : '',
        el('button', { type: 'button', class: 'x', 'aria-label': tf('vbRemoveArg', { arg: tok }), onclick: () => { const l = tokens.slice(); l.splice(i, 1); write(l); } }, '✕'));
    }), tokens.length ? '' : el('span', { class: 'hint' }, t('optNoTokens')));
    const add = el('input', { placeholder: t('optAddToken'), spellcheck: 'false', 'aria-label': tf('optAddTo', { what: o.label }),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); const v = e.target.value.trim().replace(/,/g, ''); if (v) write([...tokens, v]); } } });
    const sugg = (TOKEN_SUGGEST[o.id] || []).filter((s) => !tokens.some((tk) => tk.replace(/^!/, '').toLowerCase() === s.toLowerCase()));
    return el('div', { class: 'opt opt-value opt-tokens' }, ...head, list,
      el('div', { class: 'opt-pathrow' }, add, el('button', { type: 'button', class: 'btn tonal small', onclick: () => { const v = add.value.trim().replace(/,/g, ''); if (v) write([...tokens, v]); } }, t('add')), clear),
      sugg.length ? el('div', { class: 'chips opt-places', role: 'group', 'aria-label': t('optSuggestions') }, el('span', { class: 'hint' }, t('optSuggestions')),
        ...sugg.map((s) => el('button', { type: 'button', class: 'chip', onclick: () => write([...tokens, negatable ? `!${s}` : s]) }, negatable ? `${t('optSkip')} ${s}` : s))) : '');
  }
  if (kind === 'name') {
    return el('div', { class: 'opt opt-value' }, ...head, el('div', { class: 'opt-pathrow' }, input,
      el('button', { type: 'button', class: 'chip', onclick: () => set(appName()) }, tf('optUseName', { name: appName() })), clear));
  }
  return el('div', { class: 'opt opt-value' }, ...head, el('div', { class: 'opt-pathrow' }, input, clear));
}
const VX_EXAMPLES = [
  ['vbExSkipPrereq', 'slash', 'NoPrereqs', ''],
  ['vbExNoLaunch', 'slash', 'NoLaunch', ''],
  ['vbExLang', 'slash', 'LANG', 'en'],
  ['vbExMsiProp', 'property', 'INSTALL_PREREQUISITES', '0'],
];
function vxPreview() {
  try { $('#vx-preview').textContent = $('#vx-name').value.trim() ? InstallOptions.formatSwitch($('#vx-style').value, $('#vx-name').value, $('#vx-value').value) : ''; }
  catch (err) { $('#vx-preview').textContent = err.message; }
}
['#vx-style', '#vx-name', '#vx-value'].forEach((x) => $(x).addEventListener('input', vxPreview));
for (const [btn, mode] of [['#vx-value-folder', 'folder'], ['#vx-value-file', 'file']]) {
  $(btn).addEventListener('click', async () => {
    try {
      const picked = await call(api.pick({ mode, title: $('#vx-name').value.trim() || t('optValue'), defaultPath: vb.folder || '' }));
      if (picked) { $('#vx-value').value = mode === 'file' ? relToPackage(picked) : picked; vxPreview(); }
    } catch (err) { toast(err.message, 'error'); }
  });
}
$('#vx-add').addEventListener('click', () => {
  try {
    const sw = InstallOptions.formatSwitch($('#vx-style').value, $('#vx-name').value, $('#vx-value').value);
    vb.autoArgs = false;
    const { values, extras } = InstallOptions.parseArgs(vb.kind, $('#b-args').value);
    setArgs(vb.kind && InstallOptions.schemaFor(vb.kind) ? InstallOptions.buildArgs(vb.kind, values, [...extras, sw]) : [...argList(), sw]);
    toast(tf('vbSwitchAdded', { sw }), 'success');
    $('#vx-name').value = ''; $('#vx-value').value = ''; vxPreview();
  } catch (err) { toast(err.message, 'error'); }
});
$('#vx-common').append(el('span', { class: 'hint' }, t('vbExamples')), ...VX_EXAMPLES.map(([key, style, name, value]) => el('button', {
  type: 'button', class: 'chip', onclick: () => { $('#vx-style').value = style; $('#vx-name').value = name; $('#vx-value').value = value; vxPreview(); $('#vx-name').focus(); },
}, t(key))));

// Test: runs the chosen command on this computer, as the Store will.
function testInput() {
  return { folder: $('#b-folder').value.trim(), command: $('#b-command').value.trim(), args: $('#b-args').value.trim(), requiresAdmin: $('#b-admin').checked, noLaunch: $('#b-nolaunch').checked, successCodes: $('#b-codes').value };
}
$('#vb-test').addEventListener('click', () => {
  const inp = testInput();
  if (!inp.folder) { toast(t('vbNoFolder'), 'error'); return; }
  if (!inp.command) { toast(t('vbNoCommand'), 'error'); $('#b-command').focus(); return; }
  $('#td-p').textContent = t(inp.requiresAdmin ? 'tdPAdmin' : 'tdP');
  $('#td-cmd').textContent = $('#b-preview').textContent;
  $('#test-dlg').showModal();
  $('#td-cancel').focus();
});
$('#td-cancel').addEventListener('click', () => $('#test-dlg').close());
$('#td-go').addEventListener('click', async () => {
  $('#test-dlg').close();
  const inp = testInput();
  const con = $('#vb-console');
  const res = $('#vb-result');
  con.hidden = false;
  con.textContent = `${clock()}  ${$('#b-preview').textContent}\n`;
  res.hidden = false;
  res.className = 'vb-result running';
  res.replaceChildren(el('span', { class: 'spinner', 'aria-hidden': 'true' }), t('vbRunning'));
  vb.testing = true;
  $('#vb-test').disabled = true;
  $('#vb-stop').hidden = false;
  const off = api.onTestOutput(({ text, stream }) => {
    con.append(stream === 'stderr' ? el('span', { class: 'err' }, text) : text);
    if (con.textContent.length > 200000) con.textContent = con.textContent.slice(-150000);
    con.scrollTop = con.scrollHeight;
  });
  try {
    const r = await call(api.testInstall(inp));
    con.append(`\n${clock()}  exit code ${r.exitCode} · ${fmtMs(r.elapsedMs)}\n`);
    res.className = `vb-result ${r.ok ? 'ok' : 'bad'}`;
    const facts = [[t('exitCode'), String(r.exitCode)], [t('took'), fmtMs(r.elapsedMs)], [t('countsAs'), r.ok ? t('success') : t('failure')]];
    if (r.rebootRequired) facts.push([t('note'), t('rebootNeeded')]);
    res.replaceChildren(el('span', { class: 'verdict-ico', 'aria-hidden': 'true' }, r.ok ? '✓' : '✕'), el('strong', {}, r.ok ? t('vbPassed') : r.stopped ? t('vbStopped') : r.cancelled ? t('vbCancelled') : t('vbFailed')),
      el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
      r.error ? el('p', { class: 'hint' }, r.error) : '',
      !r.ok && !r.stopped && !r.cancelled ? el('p', { class: 'hint' }, tf('vbFailHelp', { code: r.exitCode })) : '');
    beep(r.ok);
    if (r.ok) toast(t('vbPassed'), 'success');
  } catch (err) {
    res.className = 'vb-result bad';
    res.replaceChildren(el('strong', {}, t('vbFailed')), el('p', { class: 'hint' }, err.message));
  } finally {
    off();
    vb.testing = false;
    $('#vb-test').disabled = false;
    $('#vb-stop').hidden = true;
    $('#vb-test').focus();
  }
});
$('#vb-stop').addEventListener('click', () => api.stopTest());
$('#b-name').addEventListener('input', () => { if (!$('#b-id').dataset.touched) $('#b-id').value = slug($('#b-name').value); });
$('#b-id').addEventListener('input', () => { $('#b-id').dataset.touched = '1'; });
$$('#vb > .presets .chip').forEach((c) => c.addEventListener('click', () => setArgs(c.dataset.args)));
$('#b-password').addEventListener('input', (e) => {
  const v = e.target.value;
  let score = 0;
  if (v.length >= 10) score += 1;
  if (v.length >= 16) score += 1;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score += 1;
  if (/\d/.test(v) && /[^\w]/.test(v)) score += 1;
  $('#b-strength').value = score;
});

async function scanFolder(folder) {
  $('#b-scan').textContent = 'Reading folder...';
  try {
    const r = await call(api.scanFolder(folder));
    $('#b-folder').value = r.folder;
    $('#b-scan').textContent = `${r.fileCount} files, ${fmtBytes(r.totalBytes)}. ${r.runnable.length} runnable file(s) found.`;
    $('#b-runnable').replaceChildren(...r.runnable.map((x) => el('option', { value: x })));
    loadFiles(r);
    if (!$('#b-name').value) { $('#b-name').value = r.folder.split(/[\\/]/).filter(Boolean).pop(); $('#b-name').dispatchEvent(new Event('input')); }
    $('#b-tree').replaceChildren(...r.tree.map((f) => el('li', {}, el('span', { class: 'mono' }, f.rel), ' ', el('small', {}, fmtBytes(f.size)))), r.truncated ? el('li', {}, '...') : '');
    updatePreview();
  } catch (err) { $('#b-scan').textContent = err.message; }
}
$('#b-browse').addEventListener('click', async () => { const f = await call(api.pickFolder()); if (f) scanFolder(f); });
$('#b-folder').addEventListener('change', (e) => scanFolder(e.target.value.trim()));
// Drop helpers beside the path boxes (src/renderer/path-drop.js). A drop elsewhere never changes a path.
window.voiceToast = (m, k) => toast(m, k);
window.PathDrop.attach($('#b-folder'), { kind: 'folder', accept: (p) => { window.PathDrop.fill($('#b-folder'), p); } });
window.PathDrop.attach($('#b-command'), { kind: 'file', accept: (p) => {
  const rel = relToPackage(p);
  if (vb.folder && rel === p) return t('pdOutsideFolder');
  window.PathDrop.fill($('#b-command'), rel);
} });
window.PathDrop.attach($('#s-work'), { kind: 'folder', accept: (p) => { window.PathDrop.fill($('#s-work'), p); } });
$('#s-work-browse').addEventListener('click', async () => { const f = await call(api.pickFolder()); if (f) window.PathDrop.fill($('#s-work'), f); });


// ---------- screenshots ----------
// One editor drives both the Builder and the Edit dialog. Items are either new
// picks ({token, preview}) or shots already in the catalog ({shot}).
function shotEditor(box) {
  const ed = { items: [], box };
  const add = (picked) => {
    const room = 8 - ed.items.length;
    if (picked.length > room) toast(t('shotsMax'), 'error');
    ed.items.push(...picked.slice(0, Math.max(0, room)).map((p) => ({ token: p.token, preview: p.preview, caption: '', name: p.name, width: p.width, height: p.height })));
    render();
  };
  const pick = async () => { try { add(await call(api.pickShots())); } catch (err) { toast(err.message, 'error'); } };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= ed.items.length) return; [ed.items[i], ed.items[j]] = [ed.items[j], ed.items[i]]; render(); $$('.shot', box)[j]?.querySelector(d < 0 ? '.mv-l' : '.mv-r')?.focus(); };
  function render() {
    const tiles = ed.items.map((it, i) => {
      const img = el('img', { alt: it.caption || it.name || `Screenshot ${i + 1}`, src: it.preview || '' });
      if (!it.preview && it.shot) loadShot(it.shot).then((u) => { it.preview = u; img.src = u; }).catch(() => { img.alt = t('shotUnavailable'); });
      return el('figure', { class: 'shot', style: `--i:${i}` },
        el('button', { class: 'shot-view', type: 'button', onclick: () => openLightbox(ed.items.map((x) => ({ src: x.preview, caption: x.caption, shot: x.shot })), i), 'aria-label': `View screenshot ${i + 1}` }, img),
        el('input', { class: 'shot-cap', value: it.caption, maxlength: '140', placeholder: t('shotCaption'), 'aria-label': `Caption for screenshot ${i + 1}`, oninput: (e) => { it.caption = e.target.value; } }),
        el('div', { class: 'shot-acts' },
          el('button', { class: 'icon-btn mv-l', type: 'button', disabled: i === 0, onclick: () => move(i, -1), 'aria-label': `Move screenshot ${i + 1} earlier`, title: 'Move earlier' }, '‹'),
          el('span', { class: 'muted' }, it.width ? `${it.width}×${it.height}` : ''),
          el('button', { class: 'icon-btn mv-r', type: 'button', disabled: i === ed.items.length - 1, onclick: () => move(i, 1), 'aria-label': `Move screenshot ${i + 1} later`, title: 'Move later' }, '›'),
          el('button', { class: 'icon-btn danger-text', type: 'button', onclick: () => { ed.items.splice(i, 1); render(); }, 'aria-label': `Remove screenshot ${i + 1}`, title: 'Remove' }, '✕')));
    });
    const zone = el('button', { class: 'shot-drop', type: 'button', onclick: pick, hidden: ed.items.length >= 8 },
      el('span', { class: 'big', 'aria-hidden': 'true' }, '＋'), el('span', {}, t('shotsAdd')), el('small', { class: 'muted' }, t('shotsDrop')));
    box.replaceChildren(...tiles, zone);
  }
  box.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); box.classList.add('drop'); } });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', async (e) => {
    e.preventDefault(); box.classList.remove('drop');
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile?.(f) || '').filter(Boolean);
    if (!paths.length) return;
    try { add(await call(api.shotsFromPaths(paths))); } catch (err) { toast(err.message, 'error'); }
  });
  ed.reset = (existing = []) => { ed.items = existing.map((s) => ({ shot: s, caption: s.caption || '', width: s.width, height: s.height })); render(); };
  ed.render = render;
  render();
  return ed;
}
const shotUrls = new Map();
async function loadShot(shot) {
  if (!shotUrls.has(shot.digest)) shotUrls.set(shot.digest, call(api.getShot({ shot, repository: state.settings.repository })).catch((err) => { shotUrls.delete(shot.digest); throw err; }));
  return shotUrls.get(shot.digest);
}
let lb = { list: [], i: 0 };
async function showLightbox() {
  const it = lb.list[lb.i];
  $('#shot-cap').textContent = it.caption || '';
  $('#shot-n').textContent = `${lb.i + 1} / ${lb.list.length}`;
  $('#shot-prev').disabled = lb.i === 0;
  $('#shot-next').disabled = lb.i === lb.list.length - 1;
  const img = $('#shot-img');
  img.alt = it.caption || `Screenshot ${lb.i + 1}`;
  img.src = it.src || '';
  if (!it.src && it.shot) { try { it.src = await loadShot(it.shot); img.src = it.src; } catch { img.alt = t('shotUnavailable'); } }
}
function openLightbox(list, i) { lb = { list, i }; $('#shot-dlg').showModal(); showLightbox(); }
$('#shot-prev').addEventListener('click', () => { if (lb.i > 0) { lb.i -= 1; showLightbox(); } });
$('#shot-next').addEventListener('click', () => { if (lb.i < lb.list.length - 1) { lb.i += 1; showLightbox(); } });
$('#shot-close').addEventListener('click', () => $('#shot-dlg').close());
$('#shot-dlg').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') { $('#shot-prev').click(); e.preventDefault(); }
  if (e.key === 'ArrowRight') { $('#shot-next').click(); e.preventDefault(); }
});
$('#shot-dlg').addEventListener('click', (e) => { if (e.target === $('#shot-dlg')) $('#shot-dlg').close(); });
const builderShots = shotEditor($('#b-shots'));
const editShots = shotEditor($('#e-shots'));
function resetShots() { builderShots.reset([]); }
function galleryFor(p) {
  if (!p.screenshots?.length) return null;
  const list = p.screenshots.map((s) => ({ shot: s, caption: s.caption }));
  return el('div', { class: 'gallery', role: 'list', 'aria-label': t('shotsH') }, ...p.screenshots.map((s, i) => {
    const img = el('img', { alt: s.caption || `${p.name} screenshot ${i + 1}`, loading: 'lazy' });
    loadShot(s).then((u) => { img.src = u; list[i].src = u; }).catch(() => { img.alt = t('shotUnavailable'); });
    return el('button', { class: 'gal-item', type: 'button', role: 'listitem', style: `--i:${i}`, onclick: () => openLightbox(list, i), 'aria-label': `Open ${s.caption || `screenshot ${i + 1}`}` }, img, s.caption ? el('span', { class: 'gal-cap' }, s.caption) : null);
  }));
}

const PUBLISH_STAGES = [['catalog-check', 'Check catalog password'], ['pack', 'Pack files'], ['encrypt', 'Encrypt'], ['upload', 'Upload'], ['catalog', 'Update catalog']];
const MIRROR_STAGE = ['mirror', 'Copy to second destination'];
$('#builder-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#b-err').textContent = '';
  const btn = $('#b-publish');
  btn.disabled = true;
  const stages = $('#b-stages');
  const mirrorOn = Boolean(state.settings.lfsEnabled);
  stageList(stages, mirrorOn ? [...PUBLISH_STAGES.slice(0, 4), MIRROR_STAGE, PUBLISH_STAGES[4]] : PUBLISH_STAGES);
  const start = Date.now();
  const off = api.onPublishProgress((ev) => {
    if (ev.stage === 'digest') return markStage(stages, 'encrypt', 'checking digest', 1);
    const frac = ev.total ? ev.done / ev.total : null;
    const meta = ev.total ? `${fmtBytes(ev.done)} of ${fmtBytes(ev.total)} · ${fmtMs(Date.now() - start)}` : fmtMs(Date.now() - start);
    markStage(stages, ev.stage, meta, frac);
  });
  const input = {
    folder: $('#b-folder').value.trim(),
    registry: $('#b-registry').value.trim(),
    repository: $('#b-repo').value.trim(),
    pushUser: $('#b-user').value.trim(),
    pushToken: $('#b-token').value,
    rememberPushToken: $('#b-remember-token').checked,
    password: $('#b-password').value,
    meta: {
      id: $('#b-id').value.trim(), name: $('#b-name').value.trim(), version: $('#b-version').value.trim(),
      publisher: $('#b-publisher').value.trim(), description: $('#b-desc').value.trim(),
      command: $('#b-command').value.trim(), args: $('#b-args').value.trim(),
      requiresAdmin: $('#b-admin').checked, noLaunch: $('#b-nolaunch').checked, successCodes: $('#b-codes').value,
    },
    screenshots: builderShots.items.filter((s) => s.token).map((s) => ({ token: s.token, caption: s.caption.trim() })),
  };
  try {
    await setSetting({ registry: input.registry, repository: input.repository, pushUser: input.pushUser });
    const out = await call(api.publish(input));
    $$('li', stages).forEach((li) => { li.className = 'done'; });
    state.catalog = out.catalog;
    if (!$('#store-body').hidden || state.catalog) onUnlocked();
    takeover(true, `${out.entry.name} ${out.entry.version} ${t('published')}`, [
      ['Repository', input.repository], ['Upload size', fmtBytes(out.entry.size)], ['Files', String(out.entry.fileCount)],
      ['Time taken', fmtMs(Date.now() - start)], ['Finished', clock()],
      out.entry.screenshots?.length ? ['Screenshots', String(out.entry.screenshots.length)] : null,
      out.entry.commandInPackage ? null : ['Note', `"${out.entry.command}" is not a file in the folder, so it will run as a program on the target computer.`],
      out.entry.mirror ? ['Second destination', `${out.entry.mirror.repository} · ${out.entry.mirror.parts.length} part(s), verified`] : null,
      out.mirrorError ? ['Second destination', `Not copied: ${out.mirrorError} Use Copy everything now in Settings to try again.`] : null,
      out.catalogMirrorError ? ['Catalog copy', `Not updated: ${out.catalogMirrorError}`] : null,
    ]);
    if (out.mirrorError) toast(`The package is in the registry, but the copy to the second destination did not finish: ${out.mirrorError}`, 'error');
    await refreshSettings();
  } catch (err) {
    $('#b-err').textContent = err.message;
    takeover(false, 'Publishing did not finish', [['Error', err.message], ['Finished', clock()]], null,
      err.code === 'LBX_WRONG_PASSWORD' ? 'This catalog already uses a different password. Enter the catalog password that was used before.' : 'Nothing was added to the catalog. Fix the problem above and publish again.');
  } finally { off(); btn.disabled = false; }
});

// ---------- shared catalog helpers ----------
// The install settings that actually run: catalog edits override what was published.
function inst(p) { return { command: p.command, args: p.args, requiresAdmin: p.requiresAdmin, successCodes: p.successCodes, ...(p.install || {}) }; }
function hasUpdate(p) { const r = state.installed.packages[p.id]; return Boolean(r && r.version !== p.version); }
function day(iso) { return iso ? new Date(iso).toLocaleString('en-GB', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''; }
// Narrow screens show table rows as cards; each cell carries its column name.
function labelCells(table) {
  const heads = $$('thead th', table).map((th) => th.textContent.trim());
  $$('tbody tr', table).forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i]) td.dataset.label = heads[i]; }));
}
function selectTab(container, attr, value) {
  $$('[role="tab"]', container).forEach((b) => b.setAttribute('aria-selected', String(b.dataset[attr] === value)));
}
// Arrow keys move between tabs, as on every tab list.
function tabKeys(container) {
  container.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = $$('[role="tab"]', container);
    let i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowLeft') i = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'ArrowRight') i = (i + 1) % tabs.length;
    else i = e.key === 'Home' ? 0 : tabs.length - 1;
    tabs[i].focus();
    tabs[i].click();
    e.preventDefault();
  });
}

// ---------- store tabs, selection, queue, installed ----------
async function refreshInstalled() {
  try { state.installed = await call(api.getInstalled()); } catch { /* the installed list is optional */ }
  if (state.catalog) { renderList(); renderInstalled(); }
}
function setStoreTab(tab) {
  state.stab = tab;
  selectTab($('#store-tabs'), 'stab', tab);
  const showTable = tab === 'installed';
  $('#store-grid').hidden = showTable;
  $('#installed-panel').hidden = !showTable;
  $('#store-body > .toolbar').hidden = showTable;
  $('#store-bulk').hidden = showTable || !state.picked.size;
  renderList();
  renderInstalled();
}
$$('#store-tabs [role="tab"]').forEach((b) => b.addEventListener('click', () => setStoreTab(b.dataset.stab)));
tabKeys($('#store-tabs'));

function renderBulk() {
  const n = state.picked.size;
  $('#store-bulk').hidden = !n || state.stab === 'installed';
  $('#store-bulk-n').textContent = tf('nSelected', { n });
  $('#store-bulk-install').disabled = Boolean(state.installing);
  $('#store-bulk-save').disabled = Boolean(state.installing);
}
function pickedEntries() { return state.catalog ? state.catalog.packages.filter((p) => state.picked.has(p.id)) : []; }
$('#store-bulk-clear').addEventListener('click', () => { state.picked.clear(); renderList(); });
$('#store-bulk-install').addEventListener('click', () => runQueue(pickedEntries().map((entry) => ({ entry, mode: 'install' }))));
$('#store-bulk-save').addEventListener('click', async () => {
  const parent = await call(api.pickFolder());
  if (!parent) return;
  const sep = parent.includes('\\') ? '\\' : '/';
  runQueue(pickedEntries().map((entry) => ({ entry, mode: 'save', destDir: `${parent}${sep}${entry.id}-${entry.version}` })));
});
$('#update-all').addEventListener('click', () => {
  const list = state.catalog ? state.catalog.packages.filter(hasUpdate) : [];
  if (!list.length) { toast(t('upToDate')); return; }
  runQueue(list.map((entry) => ({ entry, mode: 'install' })));
});

function renderQueue() {
  const q = state.queue;
  $('#queue').hidden = !q;
  if (!q) return;
  $('#queue-sub').textContent = q.finished ? tf('queueDone', { ok: q.items.filter((x) => x.state === 'done').length, n: q.items.length }) : tf('queueSub', { time: q.started });
  $('#queue-cancel').hidden = q.finished;
  $('#queue-list').replaceChildren(...q.items.map((it) => el('li', { class: it.state },
    el('strong', {}, `${it.entry.name} ${it.entry.version}`),
    el('span', { class: `tag ${it.state === 'done' ? 'ok' : it.state === 'failed' ? 'err' : 'neutral'}` }, it.badge || t('waiting')),
    el('small', {}, it.info || (it.mode === 'save' ? tf('saveTo', { path: it.destDir || '...' }) : t('waiting'))),
    el('span', { class: 'bar', 'aria-hidden': 'true' }, el('span', { style: `width:${Math.round((it.frac || 0) * 100)}%` })))));
}
$('#queue-cancel').addEventListener('click', () => { if (state.queue) state.queue.cancel = true; });

// Runs installs and downloads one at a time. A single install keeps the full
// result screen; several end with one summary.
async function runQueue(items) {
  if (state.installing || !items.length) return;
  if (items.length === 1 && items[0].mode === 'install') { doInstall(items[0].entry); return; }
  const q = { items: items.map((x) => ({ ...x, state: 'waiting' })), started: clock(), cancel: false, finished: false };
  state.queue = q;
  state.installing = 'queue';
  renderBulk();
  renderDetail();
  renderQueue();
  const begin = Date.now();
  let current = null;
  const off = api.onInstallProgress((ev) => {
    if (!current || ev.id !== current.entry.id) return;
    if (ev.stage === 'download') { current.frac = ev.total ? ev.done / ev.total : 0; current.info = tf('downloading', { done: fmtBytes(ev.done), total: fmtBytes(ev.total) }); }
    else if (ev.stage === 'run') { current.frac = 1; current.info = tf('running', { cmd: ev.command }); }
    renderQueue();
  });
  for (const it of q.items) {
    if (q.cancel) { it.state = 'cancelled'; it.badge = t('cancelled'); continue; }
    current = it;
    it.state = 'running';
    it.badge = '...';
    renderQueue();
    const t0 = Date.now();
    try {
      if (it.mode === 'save') {
        const r = await call(api.save({ entry: it.entry, destDir: it.destDir }));
        if (r.cancelled) { it.state = 'cancelled'; it.badge = t('cancelled'); continue; }
        it.state = 'done'; it.badge = '✓'; it.frac = 1;
        it.info = tf('doneSave', { path: r.destDir });
      } else {
        const r = await call(api.install({ entry: it.entry }));
        it.state = r.ok ? 'done' : 'failed';
        it.badge = r.ok ? '✓' : `exit ${r.exitCode}`;
        it.frac = 1;
        it.info = r.ok ? tf('doneInstall', { code: r.exitCode, time: fmtMs(r.totalMs ?? (Date.now() - t0)) }) + (r.rebootRequired ? ` · ${t('restartNeeded')}` : '')
          : tf('failedItem', { msg: r.cancelled ? 'administrator consent was cancelled' : r.error || `exit code ${r.exitCode}` });
        it.result = r;
      }
    } catch (err) {
      it.state = 'failed'; it.badge = '✕'; it.info = tf('failedItem', { msg: err.message });
    }
    renderQueue();
  }
  off();
  q.finished = true;
  state.installing = null;
  state.picked.clear();
  renderQueue();
  await refreshInstalled();
  renderDetail();
  const ok = q.items.filter((x) => x.state === 'done').length;
  const failed = q.items.filter((x) => x.state === 'failed');
  takeover(!failed.length && ok > 0, tf('queueDone', { ok, n: q.items.length }), [
    ...q.items.map((x) => [`${x.entry.name} ${x.entry.version}`, x.info || x.badge]),
    ['Time taken', fmtMs(Date.now() - begin)], ['Finished', clock()],
  ], failed.flatMap((x) => x.result?.outputTail?.slice(-5) || []), failed.length ? 'The packages that failed are listed above with their exit codes. Install them one at a time to see the full output.' : '');
}

function renderInstalled() {
  const db = state.installed;
  const ids = Object.keys(db.packages);
  const byId = new Map((state.catalog?.packages || []).map((p) => [p.id, p]));
  const updates = ids.filter((id) => byId.has(id) && byId.get(id).version !== db.packages[id].version);
  $('#upd-count').hidden = !updates.length;
  $('#upd-count').textContent = String(updates.length);
  $('#installed-sub').textContent = tf('installedSub', { n: ids.length, u: updates.length });
  $('#update-all').disabled = !updates.length || Boolean(state.installing);
  const rows = ids.sort((a, b) => db.packages[a].name.localeCompare(db.packages[b].name)).map((id, i) => {
    const rec = db.packages[id];
    const cur = byId.get(id);
    const status = !cur ? el('span', { class: 'tag neutral' }, t('notInCatalog'))
      : cur.version !== rec.version ? el('span', { class: 'tag upd' }, t('updateAvailable')) : el('span', { class: 'tag ok' }, t('upToDate'));
    return el('tr', { style: `--i:${Math.min(i, 20)}` },
      el('td', {}, el('strong', {}, rec.name), el('br'), el('small', { class: 'mono' }, id)),
      el('td', { class: 'mono' }, rec.version),
      el('td', { class: 'mono' }, cur ? cur.version : '-'),
      el('td', {}, `${day(rec.at)} · exit ${rec.exitCode}`, rec.rebootRequired ? [' ', el('span', { class: 'tag admin' }, t('restartNeeded'))] : null),
      el('td', {}, el('span', { class: 'acts' }, status, cur ? el('button', { class: 'btn tonal', onclick: () => doInstall(cur), disabled: Boolean(state.installing) }, cur.version !== rec.version ? t('update') : t('reinstall')) : null)));
  });
  $('#installed-rows').replaceChildren(...(rows.length ? rows : [el('tr', {}, el('td', { colspan: '5', class: 'muted' }, t('noInstalled')))]));
  labelCells($('#installed-rows').closest('table'));
  const hist = db.history.slice(0, 50);
  $('#hist-list').replaceChildren(...(hist.length ? hist.map((h) => el('li', {},
    el('span', {}, el('strong', {}, `${h.name} ${h.version}`), ' ', el('small', {}, `${day(h.at)}${h.ms != null ? ` · ${fmtMs(h.ms)}` : ''}`)),
    el('span', { class: `tag ${h.ok ? (h.rebootRequired ? 'admin' : 'ok') : 'err'}` }, `exit ${h.exitCode}${h.rebootRequired ? `, ${t('restartNeeded')}` : ''}`)))
    : [el('li', { class: 'muted' }, t('noHistory'))]));
}
$('#hist-clear').addEventListener('click', async (ev) => {
  const n = (state.installed.history || []).length;
  if (!await window.superConfirm({ anchor: ev.currentTarget, action: t('histClearAction'), items: [tf('histClearItems', { n })], details: t('histClearDetails'), verb: t('histClearVerb') })) return;
  state.installed = await call(api.clearInstalled()); renderInstalled(); renderList(); toast(t('noHistory'), 'success');
});

// ---------- builder tabs and catalog management ----------
function setBuilderTab(tab) {
  selectTab($('#builder-tabs'), 'tab', tab);
  $('#btab-publish').hidden = tab !== 'publish';
  $('#btab-catalog').hidden = tab !== 'catalog';
  $('#btab-web').hidden = tab !== 'web';
  if (tab === 'catalog') renderCatalog();
  if (tab === 'web' && window.siteBuilder) window.siteBuilder.open();
}
$$('#builder-tabs [role="tab"]').forEach((b) => b.addEventListener('click', () => setBuilderTab(b.dataset.tab)));
tabKeys($('#builder-tabs'));
$('#mgr-go-unlock').addEventListener('click', () => { show('store'); $('#u-password').focus(); });

const catRx = new RegexBuilder($('#mgr-regex'), $('#mgr-regex-btn'), $('#mgr-search'), () => renderCatalog());

function catVisible() {
  if (!state.catalog) return [];
  const m = catRx.matcher();
  return state.catalog.packages.filter((p) => m(`${p.name} ${p.id} ${p.publisher} ${p.description} ${p.version} ${inst(p).command} ${inst(p).args}`));
}
function renderCatalog() {
  const unlocked = Boolean(state.catalog);
  $('#mgr-locked').hidden = unlocked;
  $('#mgr-body').hidden = !unlocked;
  $('#bt-count').textContent = unlocked ? String(state.catalog.packages.length) : '';
  if (!unlocked) return;
  if (!$('#c-user').value) $('#c-user').value = state.settings.pushUser || '';
  for (const id of [...state.catPicked]) if (!state.catalog.packages.some((p) => p.id === id)) state.catPicked.delete(id);
  const list = catVisible();
  const rows = list.map((p, i) => {
    const r = inst(p);
    const picked = state.catPicked.has(p.id);
    return el('tr', { style: `--i:${Math.min(i, 20)}`, class: picked ? 'selrow' : '', 'data-pkg': p.id },
      el('td', {}, el('input', { type: 'checkbox', 'aria-label': `Select ${p.name}`, checked: picked, onchange: (e) => { if (e.target.checked) state.catPicked.add(p.id); else state.catPicked.delete(p.id); renderCatalog(); } })),
      el('td', {}, el('strong', {}, p.name), p.install ? [' ', el('span', { class: 'tag upd' }, t('edited'))] : null, el('br'), el('small', { class: 'mono' }, p.id)),
      el('td', { class: 'mono' }, p.version),
      el('td', {}, p.publisher || ''),
      el('td', {}, fmtBytes(p.size)),
      el('td', {}, r.requiresAdmin ? el('span', { class: 'tag admin' }, 'Required') : el('span', { class: 'tag neutral' }, 'No')),
      el('td', {}, day(p.createdAt)),
      el('td', {}, p.history?.length ? tf('nEarlier', { n: p.history.length }) : t('none')),
      el('td', {}, el('span', { class: 'acts' },
        el('button', { class: 'btn tonal', type: 'button', onclick: () => openEdit(p), 'aria-label': `${t('edit')} ${p.name}` }, t('edit')),
        el('button', { class: 'btn text', type: 'button', onclick: () => newVersion(p), 'aria-label': `${t('newVersion')} ${p.name}` }, t('newVersion')),
        el('button', { class: 'btn text', type: 'button', onclick: () => runQueue([{ entry: p, mode: 'save' }]), disabled: Boolean(state.installing), 'aria-label': `${t('download')} ${p.name}` }, t('download')),
        el('button', { class: 'btn text danger-text', type: 'button', onclick: (ev) => openRemove([p], ev.currentTarget), 'aria-label': `${t('remove')} ${p.name}` }, t('remove')))));
  });
  $('#mgr-rows').replaceChildren(...(rows.length ? rows : [el('tr', {}, el('td', { colspan: '9', class: 'muted' }, state.catalog.packages.length ? t('noMatch') : [t('emptyCatalog'), ' ', el('button', { class: 'btn filled', type: 'button', onclick: addApp }, t('addApp'))]))]));
  labelCells($('#mgr-table'));
  const n = state.catPicked.size;
  $('#mgr-bulk').hidden = !n;
  $('#mgr-bulk-n').textContent = tf('nSelected', { n });
  const all = $('#mgr-all');
  all.checked = list.length > 0 && list.every((p) => state.catPicked.has(p.id));
  all.indeterminate = !all.checked && list.some((p) => state.catPicked.has(p.id));
}
$('#mgr-all').addEventListener('change', (e) => { for (const p of catVisible()) { if (e.target.checked) state.catPicked.add(p.id); else state.catPicked.delete(p.id); } renderCatalog(); });
$('#mgr-bulk-clear').addEventListener('click', () => { state.catPicked.clear(); renderCatalog(); });
$('#mgr-bulk-remove').addEventListener('click', (ev) => openRemove(state.catalog.packages.filter((p) => state.catPicked.has(p.id)), ev.currentTarget));

function writeCreds() {
  return { registry: state.settings.registry, repository: state.settings.repository, pushUser: $('#c-user').value.trim() || state.settings.pushUser, pushToken: $('#c-token').value };
}
function afterChange(catalog) {
  state.catalog = catalog;
  onUnlocked();
}

async function exportList(format) {
  try {
    const r = await call(api.exportCatalog({ catalog: state.catalog, format }));
    if (!r.cancelled) toast(tf('exported', { n: r.count, path: r.path }));
  } catch (err) { toast(err.message, 'error'); }
}
$('#mgr-export').addEventListener('click', () => exportList('csv'));
$('#mgr-export-json').addEventListener('click', () => exportList('json'));

// Start a brand-new app for the catalog: an empty publish form, focused on the folder.
function addApp() {
  show('builder');
  setBuilderTab('publish');
  for (const id of ['#b-name', '#b-id', '#b-publisher', '#b-desc', '#b-command', '#b-version', '#b-folder']) $(id).value = '';
  delete $('#b-id').dataset.touched;
  setArgs('');
  $('#b-admin').checked = false;
  $('#b-nolaunch').checked = false;
  $('#b-codes').value = '0 3010';
  if (typeof resetShots === 'function') resetShots();
  updatePreview();
  $('#b-folder').focus();
  toast(t('addAppToast'));
}
$('#mgr-add').addEventListener('click', addApp);
$('#store-add').addEventListener('click', addApp);

function newVersion(p) {
  const r = inst(p);
  setBuilderTab('publish');
  $('#b-name').value = p.name;
  $('#b-id').value = p.id;
  $('#b-id').dataset.touched = '1';
  $('#b-publisher').value = p.publisher || '';
  $('#b-desc').value = p.description || '';
  $('#b-command').value = r.command;
  setArgs(r.args);
  $('#b-admin').checked = r.requiresAdmin;
  $('#b-nolaunch').checked = Boolean(r.noLaunch);
  $('#b-codes').value = r.successCodes.join(' ');
  $('#b-version').value = '';
  $('#b-folder').value = '';
  updatePreview();
  $('#b-folder').focus();
  toast(`Choose the folder for the new version of ${p.name}, then enter its version.`);
}

let editing = null;
function openEdit(p) {
  editing = p;
  const r = inst(p);
  $('#edit-h').textContent = tf('editTitle', { name: p.name, version: p.version });
  $('#e-name').value = p.name;
  $('#e-publisher').value = p.publisher || '';
  $('#e-desc').value = p.description || '';
  $('#e-command').value = r.command;
  $('#e-args').value = r.args;
  $('#e-codes').value = r.successCodes.join(' ');
  $('#e-admin').checked = r.requiresAdmin;
  $('#e-nolaunch').checked = Boolean(r.noLaunch);
  editShots.reset(p.screenshots || []);
  $('#e-published').textContent = `Published with: ${p.command} ${p.args}`.trim() + (p.requiresAdmin ? ' (as administrator)' : '');
  $('#e-err').textContent = '';
  $('#e-history').replaceChildren(...(p.history?.length ? p.history.map((h) => el('li', {},
    el('span', {}, el('strong', {}, h.version), ' ', el('small', {}, day(h.createdAt))),
    el('button', { class: 'btn text', type: 'button', disabled: !h.layerDigest, title: h.layerDigest ? '' : 'Published by an older release without restore details. Publish it again instead.', onclick: () => doRollback(p, h) }, `${t('rollBack')} → ${h.version}`)))
    : [el('li', { class: 'muted' }, t('none'))]));
  $('#edit-dlg').showModal();
  $('#e-name').focus();
}
$('#edit-form').addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'save' || !editing) return;
  e.preventDefault();
  $('#e-err').textContent = '';
  const btn = $('#e-save');
  btn.disabled = true;
  try {
    const out = await call(api.edit({
      ...writeCreds(), id: editing.id,
      changes: { name: $('#e-name').value, publisher: $('#e-publisher').value, description: $('#e-desc').value, command: $('#e-command').value.trim(), args: $('#e-args').value.trim(), successCodes: $('#e-codes').value, requiresAdmin: $('#e-admin').checked, noLaunch: $('#e-nolaunch').checked },
    }));
    let catalog = out.catalog;
    const before = (editing.screenshots || []).map((s) => `${s.tag}|${s.caption || ''}`).join(',');
    const after = editShots.items.map((s) => (s.token ? `new:${s.token}` : `${s.shot.tag}|${s.caption.trim()}`)).join(',');
    if (before !== after) {
      const items = editShots.items;
      const shotsOut = await call(api.setShots({
        ...writeCreds(), id: editing.id,
        keep: items.filter((s) => s.shot).map((s) => ({ tag: s.shot.tag, caption: s.caption.trim() })),
        add: items.filter((s) => s.token).map((s) => ({ token: s.token, caption: s.caption.trim() })),
        order: (() => { let n = 0; return items.map((s) => (s.token ? `a:${n++}` : `k:${s.shot.tag}`)); })(),
      }));
      catalog = shotsOut.catalog;
    }
    $('#edit-dlg').close();
    afterChange(catalog);
    toast(tf('savedEdit', { name: out.entry.name }));
  } catch (err) { $('#e-err').textContent = err.message; } finally { btn.disabled = false; }
});
async function doRollback(p, h) {
  $('#e-err').textContent = '';
  try {
    const out = await call(api.rollback({ ...writeCreds(), id: p.id, version: h.version, tag: h.tag }));
    $('#edit-dlg').close();
    afterChange(out.catalog);
    toast(tf('rolledBack', { name: p.name, version: h.version }));
  } catch (err) { $('#e-err').textContent = err.message; }
}

let removing = [];
// Removing packages goes through the super confirmation beside the Remove button that was pressed.
async function openRemove(list, anchor) {
  if (!list.length) return;
  removing = list;
  const one = list.length === 1 ? list[0] : null;
  const ok = await window.superConfirm({
    anchor,
    action: (one ? tf('removeTitle', { name: one.name, version: one.version }) : tf('removeMany', { n: list.length })).replace(/\?|？/, ''),
    items: one ? [tf(one.history?.length ? 'removeBody' : 'removeBodyNone', { name: one.name, n: one.history?.length || 0 })] : list.map((p) => `${p.name} ${p.version}`),
    details: t('removeWarn'),
    verb: one ? t('removeVerbOne') : t('removeVerbMany'),
  });
  if (!ok) return;
  let catalog = state.catalog;
  const done = [];
  try {
    for (const p of removing) {
      catalog = await call(api.remove({ ...writeCreds(), id: p.id }));
      done.push(p.name);
      state.catPicked.delete(p.id);
    }
  } catch (err) {
    toast(done.length ? tf('removePartial', { names: done.join(', '), error: err.message }) : err.message, 'error');
  } finally {
    if (done.length) { afterChange(catalog); toast(done.length === 1 ? tf('removedOne', { name: done[0] }) : tf('removedMany', { n: done.length }), 'success'); }
  }
}

// ---------- command palette ----------
const COMMANDS = [
  ['Go to Store', () => show('store')],
  ['Go to Builder', () => show('builder')],
  ['Go to Settings', () => show('settings')],
  ['Docker sign-in', () => openSignIn()],
  ['Create a catalog', () => openCreate()],
  ['Choose a repository', () => openRepoPicker($('#u-repo'))],
  ['Builder: catalog management', () => { show('builder'); setBuilderTab('catalog'); }],
  ['Store: installed on this computer', () => { show('store'); setStoreTab('installed'); }],
  ['Store: updates', () => { show('store'); setStoreTab('updates'); }],
  ['Export package list as CSV', () => exportList('csv')],
  ['Lock catalog', () => $('#lock-btn').click()],
  ['Refresh catalog', () => $('#refresh-btn').click()],
  ['Toggle dark theme', () => setSetting({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })],
  ['Toggle motion', () => setSetting({ motion: !state.settings.motion })],
  ['Language: English', () => setSetting({ language: 'en' }), 'cantonese'],
  ['Language: 廣東話', () => setSetting({ language: 'yue' }), 'cantonese'],
  ['Language: both', () => setSetting({ language: 'both' }), 'cantonese'],
  ['Show first-run guide', () => openWizard()],
  ['Rename the app (App name)', () => { show('settings'); $('#dn-input').focus(); }],
  ['Personal wording: choose a wording file', () => { show('settings'); $('#pw-pick').focus(); $('#pw-pick').click(); }, 'vocabulary'],
  ['Personal wording: clear it', () => { show('settings'); $('#pw-clear').focus(); if (!$('#pw-clear').disabled) $('#pw-clear').click(); }, 'vocabulary'],
  ["What's new: the changelog of every version", () => window.changelogView?.open()],
];
function openPalette() {
  const d = $('#palette');
  d.showModal();
  $('#palette-input').value = '';
  renderPalette();
  $('#palette-input').focus();
}
function renderPalette() {
  const q = $('#palette-input').value.toLowerCase();
  // School mode leaves out the commands for what it hides, so they are not even found by search.
  const list = COMMANDS.filter(([, , cap]) => !cap || window.lockboxSchool?.allows(cap) !== false);
  // School mode's own entry carries whatever name it has been given.
  if (window.lockboxSchool) list.push([`${window.lockboxSchool.name()}: settings`, () => { show('settings'); const tile = document.querySelector('#school-tile'); tile?.scrollIntoView({ block: 'center' }); document.querySelector('#school-tile button:not([hidden])')?.focus(); }]);
  $('#palette-list').replaceChildren(...list.filter(([n]) => n.toLowerCase().includes(q)).map(([n, fn], i) =>
    el('li', { role: 'option', tabindex: '0', 'aria-selected': String(i === 0), onclick: () => { $('#palette').close(); fn(); }, onkeydown: (e) => { if (e.key === 'Enter') { $('#palette').close(); fn(); } } }, n)));
}
$('#palette-input').addEventListener('input', renderPalette);
$('#palette-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#palette-list li')?.click(); if (e.key === 'ArrowDown') $('#palette-list li')?.focus(); });
$('#palette-open').addEventListener('click', openPalette);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#takeover').hidden) closeTakeover();
});

// ---------- Docker quick sign-in ----------
const TOKEN_URL = 'https://app.docker.com/settings/personal-access-tokens';
const signin = { detected: null };
async function detectDocker(registry) {
  try { signin.detected = await call(api.detectDocker({ registry })); } catch { signin.detected = { found: false }; }
  return signin.detected;
}
async function openSignIn() {
  const d = $('#signin-dlg');
  $('#si-user').value = state.settings.pushUser || '';
  $('#si-token').value = '';
  $('#si-repo').value = state.settings.repository || '';
  $('#si-found').hidden = true;
  $('#si-use').hidden = true;
  $('#si-access').textContent = '';
  $('#si-quick-p').textContent = t('quickLooking');
  d.showModal();
  const r = await detectDocker(state.settings.registry);
  if (r.found) {
    $('#si-quick-p').textContent = t('quickFoundP');
    $('#si-av').textContent = r.username.slice(0, 1).toUpperCase();
    $('#si-who').textContent = tf('signedInAs', { user: r.username, source: r.source });
    $('#si-src').textContent = t('quickStays');
    $('#si-found').hidden = false;
    $('#si-use').hidden = false;
    if (!$('#si-user').value) $('#si-user').value = r.username;
  } else {
    $('#si-quick-p').textContent = t('quickNone');
  }
}
function accessText(a, repo) {
  if (!a.read) return tf('accessNone', { repo });
  return tf(a.write ? 'accessRW' : 'accessRO', { repo, user: a.username });
}
async function checkSignIn(useDetected) {
  const repo = $('#si-repo').value.trim();
  const btn = useDetected ? $('#si-use') : $('#si-check');
  btn.disabled = true;
  $('#si-access').textContent = t('checking');
  try {
    const a = await call(api.checkDocker({ useDetected, user: $('#si-user').value.trim(), token: $('#si-token').value, repository: repo, remember: true }));
    $('#si-access').textContent = accessText(a, repo);
    if (!useDetected) $('#si-found').hidden = false;
    if (a.read) {
      await refreshSettings();
      toast(accessText(a, repo), a.write ? 'success' : 'info');
      $('#si-token').value = '';
    } else toast(accessText(a, repo), 'error');
  } catch (err) {
    $('#si-access').textContent = err.message;
    toast(err.message, 'error');
  } finally { btn.disabled = false; }
}
$('#si-use').addEventListener('click', () => checkSignIn(true));
$('#si-check').addEventListener('click', () => checkSignIn(false));
$('#si-close').addEventListener('click', () => $('#signin-dlg').close());
$('#si-make-token').addEventListener('click', () => api.openExternal(TOKEN_URL));

// ---------- second destination (Cheap LFS) ----------
const lfs = { status: null, facts: null };
const GH_CLI_URL = 'https://cli.github.com/';
function lfsFacts(f) {
  const item = (ok, text) => el('li', { class: ok ? 'ok' : 'bad' }, el('span', { class: 'verdict-ico', 'aria-hidden': 'true' }, ok ? '✓' : '✕'), text);
  $('#lfs-facts').replaceChildren(
    item(f.isPrivate, f.isPrivate ? t('lfsPrivate') : t('lfsPublic')),
    item(f.writable, f.writable ? t('lfsWritable') : t('lfsNotWritable')),
    item(Boolean(f.defaultBranch), f.defaultBranch ? tf('lfsHasCommit', { branch: f.defaultBranch }) : t('lfsNoCommit')),
  );
}
async function lfsRefresh() {
  $('#lfs-who').textContent = t('checking');
  try {
    lfs.status = await call(api.lfsStatus());
  } catch (err) { lfs.status = { ghFound: true, signedIn: false }; $('#lfs-err').textContent = err.message; }
  const s = lfs.status;
  $('#lfs-get-gh').hidden = s.ghFound;
  $('#lfs-signin').hidden = !s.ghFound;
  $('#lfs-av').textContent = s.signedIn ? s.login.slice(0, 1).toUpperCase() : '?';
  $('#lfs-who').textContent = !s.ghFound ? t('lfsNoGh') : s.signedIn ? tf('lfsSignedIn', { user: s.login }) : t('lfsSignedOut');
  $('#lfs-who-row').classList.toggle('is-in', Boolean(s.signedIn));
  if (s.settings) {
    if (!$('#lfs-repo').value) $('#lfs-repo').value = s.settings.lfsRepository || (s.login ? `${s.login}/lockbox-vault` : '');
    $('#lfs-enabled').checked = Boolean(s.settings.lfsEnabled);
    $('#lfs-prefer').checked = Boolean(s.settings.lfsPrefer);
  }
  $('#lfs-copy').disabled = !(s.settings && s.settings.lfsEnabled);
}
async function openLfs() {
  $('#lfs-err').textContent = '';
  $('#lfs-facts').replaceChildren();
  $('#lfs-results').replaceChildren();
  $('#lfs-progress').hidden = true;
  $('#lfs-repo').value = '';
  $('#lfs-dlg').showModal();
  await lfsRefresh();
}
async function lfsDo(btn, fn) {
  $('#lfs-err').textContent = '';
  btn.disabled = true;
  try { return await fn(); } catch (err) { $('#lfs-err').textContent = err.message; toast(err.message, 'error'); return null; } finally { btn.disabled = false; }
}
$('#s-lfs').addEventListener('click', openLfs);
$('#lfs-close').addEventListener('click', () => $('#lfs-dlg').close());
$('#lfs-get-gh').addEventListener('click', () => api.openExternal(GH_CLI_URL));
$('#lfs-signin').addEventListener('click', () => lfsDo($('#lfs-signin'), async () => { await call(api.lfsSignIn()); toast(t('lfsSignInStarted')); }));
$('#lfs-recheck').addEventListener('click', () => lfsDo($('#lfs-recheck'), lfsRefresh));
$('#lfs-check').addEventListener('click', () => lfsDo($('#lfs-check'), async () => { lfsFacts(await call(api.lfsCheck($('#lfs-repo').value.trim()))); }));
$('#lfs-create').addEventListener('click', () => lfsDo($('#lfs-create'), async () => {
  const repo = $('#lfs-repo').value.trim();
  if (!confirm(voiceStyle(window.wording ? window.wording.apply(tf('lfsCreateConfirm', { repo })) : tf('lfsCreateConfirm', { repo }), 'warning'))) return;
  const r = await call(api.lfsCreate(repo));
  toast(r.created ? tf('lfsCreated', { repo: r.repository }) : tf('lfsExisted', { repo: r.repository }), 'success');
  lfsFacts(await call(api.lfsCheck(repo)));
}));
$('#lfs-save').addEventListener('click', () => lfsDo($('#lfs-save'), async () => {
  await call(api.lfsSave({ enabled: $('#lfs-enabled').checked, repository: $('#lfs-repo').value.trim(), prefer: $('#lfs-prefer').checked }));
  await refreshSettings();
  if ($('#lfs-enabled').checked) toast(t('lfsOn'), 'success');
  else notify({ body: t('lfsOff'), kind: 'info', actions: [[t('qaTurnOn'), async () => {
    $('#lfs-enabled').checked = true;
    await call(api.lfsSave({ enabled: true, repository: $('#lfs-repo').value.trim(), prefer: $('#lfs-prefer').checked }));
    await refreshSettings();
    toast(t('qaLfsOn'), 'success');
    await lfsRefresh();
  }]] });
  await lfsRefresh();
}));
$('#lfs-copy').addEventListener('click', () => lfsDo($('#lfs-copy'), async () => {
  $('#lfs-progress').hidden = false;
  $('#lfs-bar').style.width = '0%';
  $('#lfs-results').replaceChildren();
  const off = api.onLfsProgress((ev) => {
    const frac = ev.total ? ev.done / ev.total : 0;
    $('#lfs-bar').style.width = `${Math.round(frac * 100)}%`;
    $('#lfs-ptext').textContent = `${ev.name || ''} · ${fmtBytes(ev.done)} of ${fmtBytes(ev.total)}`;
  });
  try {
    const out = await call(api.lfsCopyAll({}));
    state.catalog = out.catalog;
    $('#lfs-bar').style.width = '100%';
    $('#lfs-ptext').textContent = tf('lfsCopyDone', { copied: out.results.filter((r) => r.state === 'copied').length, already: out.results.filter((r) => r.state === 'already').length, failed: out.results.filter((r) => r.state === 'failed').length });
    $('#lfs-results').replaceChildren(...out.results.map((r) => el('li', { class: r.state }, el('strong', {}, r.name), ' ', r.state === 'failed' ? r.error : t(`lfsState_${r.state}`))));
    if (out.catalogMirrorError) toast(tf('lfsCatalogFailed', { error: out.catalogMirrorError }), 'error');
  } finally { off(); }
}));

// ---------- repository picker ----------
const rp = { target: null, registry: '', data: null, tab: 'all', chosen: '', access: new Map() };
const rpRx = new RegexBuilder($('#rp-regex'), $('#rp-regex-btn'), $('#rp-search'), () => renderRepos());
function registryFor(input) {
  const map = { 'u-repo': 'u-registry', 'b-repo': 'b-registry', 'w-repo': 'w-registry', 'si-repo': null };
  const id = map[input.id];
  return (id && $(`#${id}`)?.value.trim()) || state.settings.registry || 'registry-1.docker.io';
}
async function openRepoPicker(input) {
  rp.target = input;
  rp.registry = registryFor(input);
  rp.chosen = input.value.trim();
  rp.tab = 'all';
  $('#rp-typed').value = rp.chosen;
  $('#rp-search').value = '';
  $('#repo-dlg').showModal();
  $('#rp-search').focus();
  await loadRepos();
}
async function loadRepos() {
  $('#rp-who').textContent = t('rpLoading');
  $('#rp-list').replaceChildren(...[0, 1, 2].map(() => el('li', { class: 'rp-item skeleton', 'aria-hidden': 'true' }, el('span'), el('span'))));
  try {
    rp.data = await call(api.listRepos({ registry: rp.registry }));
    $('#rp-who').textContent = rp.data.signedIn ? tf('rpSignedIn', { user: rp.data.username, source: rp.data.source, registry: rp.registry }) : t('rpSignedOut');
    if (!rp.data.repos.length && rp.data.recent.length) rp.tab = 'recent';
    $('#rp-list').classList.add('fresh');
    setTimeout(() => $('#rp-list').classList.remove('fresh'), 600);
  } catch (err) {
    rp.data = { signedIn: false, repos: [], recent: [], message: err.message };
    $('#rp-who').textContent = err.message;
  }
  renderRepos();
}
function renderRepos() {
  if (!rp.data) return;
  selectTab($('#rp-tabs'), 'data-rpt', rp.tab);
  const m = rpRx.matcher();
  const recentSet = new Set(rp.data.recent.map((r) => r.repository));
  const rows = rp.tab === 'recent'
    ? rp.data.recent.map((r) => ({ repository: r.repository, isPrivate: rp.data.repos.find((x) => x.repository === r.repository)?.isPrivate ?? null, lastUpdated: null, usedAt: r.usedAt }))
    : rp.data.repos;
  const list = rows.filter((r) => m(`${r.repository} ${r.description || ''}`));
  $('#rp-msg').textContent = rp.data.message || (!list.length ? t(rows.length ? 'rpNoMatch' : rp.tab === 'recent' ? 'rpNoRecent' : 'rpNone') : tf('rpCount', { n: list.length }));
  $('#rp-list').replaceChildren(...list.map((r, i) => {
    const on = r.repository === rp.chosen;
    const acc = rp.access.get(`${rp.registry} ${r.repository}`);
    return el('li', {
      role: 'option', class: `rp-item${on ? ' on' : ''}`, 'aria-selected': String(on), tabindex: on || (!rp.chosen && i === 0) ? '0' : '-1',
      onclick: () => pickRepo(r.repository), ondblclick: () => { pickRepo(r.repository); useRepo(); },
      onkeydown: (e) => {
        if (e.key === 'Enter') { e.preventDefault(); pickRepo(r.repository); useRepo(); return; }
        const k = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (k) { e.preventDefault(); const items = $$('#rp-list .rp-item'); const n = items[(i + k + items.length) % items.length]; n.focus(); n.click(); }
      },
    },
    el('span', { class: 'avatar', style: `--h:${[...r.repository].reduce((a, c) => a + c.charCodeAt(0), 0) % 360}`, 'aria-hidden': 'true' }, r.repository.split('/').pop().slice(0, 1).toUpperCase()),
    el('span', { class: 'rp-text' }, el('strong', { class: 'mono' }, r.repository),
      el('small', {}, [r.isPrivate === true ? t('privateWord') : r.isPrivate === false ? t('publicWord') : '', r.lastUpdated ? tf('rpUpdated', { when: day(r.lastUpdated) }) : '', r.usedAt ? tf('rpUsed', { when: day(r.usedAt) }) : '', recentSet.has(r.repository) && rp.tab !== 'recent' ? t('rpRecentTag') : ''].filter(Boolean).join(' · '))),
    acc ? el('span', { class: 'rp-acc' }, acc.pending ? el('span', { class: 'spinner', 'aria-label': t('checking') }) : [
      el('span', { class: `tag ${acc.read ? 'ok' : 'err'}` }, acc.read ? (acc.write ? t('rpRW') : t('rpRO')) : t('rpNoAccess')),
      acc.catalogExists ? el('span', { class: 'tag ok' }, t('rpHasCatalog')) : acc.read ? el('span', { class: 'tag' }, t('rpNoCatalog')) : '']) :
      el('button', { type: 'button', class: 'btn text small', onclick: (e) => { e.stopPropagation(); checkRepo(r.repository); } }, t('rpCheck')));
  }));
}
function pickRepo(repo) { rp.chosen = repo; $('#rp-typed').value = repo; renderRepos(); }
async function checkRepo(repo) {
  const key = `${rp.registry} ${repo}`;
  rp.access.set(key, { pending: true });
  renderRepos();
  try { rp.access.set(key, await call(api.checkRepo({ registry: rp.registry, repository: repo }))); }
  catch (err) { rp.access.set(key, { read: false, write: false, message: err.message }); }
  renderRepos();
}
function useRepo() {
  const v = $('#rp-typed').value.trim().toLowerCase();
  if (!/^[a-z0-9._-]+(\/[a-z0-9._-]+)+$/.test(v)) { toast(t('rpBadName'), 'error'); $('#rp-typed').focus(); return; }
  rp.target.value = v;
  rp.target.dispatchEvent(new Event('input', { bubbles: true }));
  rp.target.dispatchEvent(new Event('change', { bubbles: true }));
  $('#repo-dlg').close();
  rp.target.focus();
}
$('#rp-typed').addEventListener('input', () => { rp.chosen = $('#rp-typed').value.trim(); renderRepos(); });
$('#rp-typed').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); useRepo(); } });
$('#rp-ok').addEventListener('click', useRepo);
$('#rp-cancel').addEventListener('click', () => $('#repo-dlg').close());
$('#rp-refresh').addEventListener('click', loadRepos);
$('#rp-new').addEventListener('click', () => { $('#repo-dlg').close(); openCreate(); });
$$('#rp-tabs [role=tab]').forEach((b) => b.addEventListener('click', () => { rp.tab = b.dataset.rpt; renderRepos(); }));
tabKeys($('#rp-tabs'));
// A Browse button beside every repository field.
for (const id of ['u-repo', 'b-repo', 'w-repo', 'si-repo']) {
  const input = $(`#${id}`);
  const wrap = el('span', { class: 'repo-field' });
  input.replaceWith(wrap);
  wrap.append(input, el('button', { type: 'button', class: 'btn tonal small', 'aria-label': t('rpBrowseLabel'), onclick: () => openRepoPicker(input) }, t('browse')));
}

// ---------- assisted creation ----------
const cr = { step: 0, useDetected: false, busy: false };
function pwScore(pw) {
  let s = 0;
  if (pw.length >= 12) s += 1;
  if (pw.length >= 16) s += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
  if (/\d/.test(pw)) s += 1;
  if (/[^A-Za-z0-9]/.test(pw) || / \S+ /.test(pw)) s += 1;
  return Math.min(4, s);
}
async function openCreate() {
  Object.assign(cr, { step: 0, useDetected: false, busy: false });
  $('#cr-registry').value = state.settings.registry || 'registry-1.docker.io';
  $('#cr-user').value = state.settings.pushUser || '';
  $('#cr-token').value = '';
  $('#cr-ns').value = state.settings.pushUser || '';
  $('#cr-name').value = 'catalog';
  $('#cr-title').value = '';
  $('#cr-pw').value = '';
  $('#cr-pw2').value = '';
  $('#cr-stages').replaceChildren();
  $('#cr-signed').textContent = t('quickLooking');
  renderCreate();
  $('#create-dlg').showModal();
  const r = await detectDocker($('#cr-registry').value.trim());
  if (r.found) {
    cr.useDetected = true;
    $('#cr-signed').replaceChildren(el('strong', {}, tf('signedInAs', { user: r.username, source: r.source })), ' ', el('button', { class: 'btn text', type: 'button', onclick: () => { cr.useDetected = false; renderCreate(); $('#cr-user').focus(); } }, t('useOther')));
    if (!$('#cr-ns').value) $('#cr-ns').value = r.username;
    if (!$('#cr-user').value) $('#cr-user').value = r.username;
  } else {
    $('#cr-signed').textContent = t('quickNone');
  }
  renderCreate();
}
function renderCreate() {
  $$('.cr-page').forEach((p) => { p.hidden = Number(p.dataset.page) !== cr.step; });
  $$('#cr-steps li').forEach((li) => { const n = Number(li.dataset.step); li.classList.toggle('on', n <= cr.step); li.toggleAttribute('aria-current', n === cr.step); });
  $('#cr-count').textContent = tf('stepOf', { n: cr.step + 1, total: 4 });
  $('#cr-token-fields').hidden = cr.useDetected;
  $('#cr-back').disabled = cr.step === 0 || cr.busy;
  $('#cr-next').disabled = cr.busy;
  $('#cr-next').textContent = cr.step === 3 ? t('createNow') : t('next');
  if (cr.step === 2) updateMeter();
  if (cr.step === 3) {
    const vis = $('input[name="cr-vis"]:checked').value;
    $('#cr-summary').replaceChildren(
      el('li', {}, cr.useDetected ? tf('signedInAs', { user: signin.detected.username, source: signin.detected.source }) : tf('signedInToken', { user: $('#cr-user').value.trim() })),
      el('li', {}, `${$('#cr-ns').value.trim()}/${$('#cr-name').value.trim()}, ${t(vis === 'private' ? 'privateWord' : 'publicWord')}`),
      el('li', {}, t('pwSet')),
    );
  }
}
function updateMeter() {
  const pw = $('#cr-pw').value;
  const sc = pwScore(pw);
  $('#cr-meter').style.width = `${sc * 25}%`;
  $('#cr-meter').dataset.score = String(sc);
  const same = pw && pw === $('#cr-pw2').value;
  $('#cr-pw-hint').textContent = pw.length < 12 ? t('pwTooShort') : !same ? t('pwMismatch') : t(['pwWeak', 'pwWeak', 'pwFair', 'pwGood', 'pwStrong'][sc]);
}
$('#cr-pw').addEventListener('input', updateMeter);
$('#cr-pw2').addEventListener('input', updateMeter);
function validStep() {
  if (cr.step === 0 && !cr.useDetected && (!$('#cr-user').value.trim() || !$('#cr-token').value)) return t('needSignIn');
  if (cr.step === 1) {
    if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test($('#cr-ns').value.trim())) return t('badNamespace');
    const n = $('#cr-name').value.trim();
    if (n.length < 2 || !/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(n)) return t('badRepoName');
  }
  if (cr.step === 2) {
    if ($('#cr-pw').value.length < 12) return t('pwTooShort');
    if ($('#cr-pw').value !== $('#cr-pw2').value) return t('pwMismatch');
  }
  return '';
}
async function runCreate() {
  cr.busy = true;
  renderCreate();
  const started = Date.now();
  stageList($('#cr-stages'), [['repository', t('crRepoStage')], ['access', t('crAccessStage')], ['catalog', t('crCatalogStage')]]);
  const off = api.onCreateProgress((p) => markStage($('#cr-stages'), p.id, p.detail || (p.state === 'running' ? t('working') : ''), p.state === 'done' ? 1 : 0.4));
  try {
    const out = await call(api.createCatalog({
      useDetected: cr.useDetected, registry: $('#cr-registry').value.trim(), user: $('#cr-user').value.trim(), token: $('#cr-token').value,
      namespace: $('#cr-ns').value.trim(), name: $('#cr-name').value.trim(), isPrivate: $('input[name="cr-vis"]:checked').value === 'private',
      catalogName: $('#cr-title').value.trim(), password: $('#cr-pw').value, remember: $('#cr-remember').checked, rememberPassword: $('#cr-remember').checked,
    }));
    $$('#cr-stages li').forEach((li) => { li.className = 'done'; });
    await refreshSettings();
    $('#create-dlg').close();
    takeover(true, t('createdH'), [[t('repository'), out.repository], [t('catalogName'), out.catalog.name], [t('packages'), '0'], [t('took'), fmtMs(Date.now() - started)]], out.steps.filter((x) => x.state === 'done').map((x) => `${x.id}: ${x.detail}`), t('createdHelp'));
    state.catalog = out.catalog;
    onUnlocked();
  } catch (err) {
    const active = $('#cr-stages li.active');
    if (active) { active.className = 'failed'; $('.meta', active).textContent = err.message; }
    beep(false);
    toast(err.message, 'error');
  } finally {
    off();
    cr.busy = false;
    renderCreate();
  }
}
$('#cr-next').addEventListener('click', () => {
  if (cr.step === 3) { runCreate(); return; }
  const bad = validStep();
  if (bad) { toast(bad, 'error'); return; }
  cr.step += 1;
  renderCreate();
});
$('#cr-back').addEventListener('click', () => { cr.step = Math.max(0, cr.step - 1); renderCreate(); });
$('#cr-cancel').addEventListener('click', () => { if (!cr.busy) $('#create-dlg').close(); });
$('#cr-make-token').addEventListener('click', () => api.openExternal(TOKEN_URL));
$('#mgr-create').addEventListener('click', openCreate);
$('#mgr-signin').addEventListener('click', openSignIn);
$('#s-docker').addEventListener('click', openSignIn);
$('#s-create').addEventListener('click', openCreate);

// ---------- first-run wizard ----------
let wizStep = 0;
let wizRole = 'store';
function openWizard() {
  wizStep = 0;
  $('#w-registry').value = state.settings.registry;
  $('#w-repo').value = state.settings.repository;
  renderWizard();
  $('#wizard').showModal();
}
function renderWizard() {
  $$('.wiz-page').forEach((p) => { p.hidden = Number(p.dataset.page) !== wizStep; });
  $$('.wiz-steps li').forEach((li) => li.classList.toggle('on', Number(li.dataset.step) <= wizStep));
  $('#wiz-back').disabled = wizStep === 0;
  $('#wiz-next').textContent = wizStep === 2 ? t('close') : t('next');
}
$$('[data-role]').forEach((b) => b.addEventListener('click', async () => {
  if (b.dataset.role === 'create') { $('#wizard').close(); await setSetting({ onboarded: true }); show('builder'); openCreate(); return; }
  wizRole = b.dataset.role; wizStep = 1; renderWizard();
}));
$('#wiz-back').addEventListener('click', () => { wizStep = Math.max(0, wizStep - 1); renderWizard(); });
$('#wiz-skip').addEventListener('click', async () => { $('#wizard').close(); await setSetting({ onboarded: true }); });
$('#wiz-next').addEventListener('click', async () => {
  if (wizStep === 1) await setSetting({ registry: $('#w-registry').value.trim() || 'registry-1.docker.io', repository: $('#w-repo').value.trim() });
  if (wizStep === 2) {
    $('#wizard').close();
    await setSetting({ onboarded: true });
    $('#u-registry').value = state.settings.registry;
    $('#u-repo').value = state.settings.repository;
    show(wizRole);
    return;
  }
  wizStep += 1;
  renderWizard();
});

// ---------- documentation capture (demonstration data only) ----------
if (api.isCapture) {
  const DEMO = {
    format: 1, name: 'Demonstration catalog', updatedAt: '2026-12-06T14:05:00Z',
    packages: [
      { id: '7zip', name: '7-Zip', version: '24.09', publisher: 'Igor Pavlov', description: 'File archiver with a high compression ratio.', command: '7z2409-x64.exe', args: '/S', requiresAdmin: true, successCodes: [0], size: 1650000, payloadSize: 1640000, fileCount: 1, createdAt: '2026-12-05T10:00:00Z' },
      { id: 'vlc', name: 'VLC media player', version: '3.0.21', publisher: 'VideoLAN', description: 'Plays most multimedia files and streams.', command: 'vlc-3.0.21-win64.exe', args: '/S /L=1033', requiresAdmin: true, successCodes: [0], size: 44000000, payloadSize: 43900000, fileCount: 1, createdAt: '2026-12-04T09:00:00Z' },
      { id: 'notepad-plus-plus', name: 'Notepad++', version: '8.7.4', publisher: 'Don Ho', description: 'Source code editor.', command: 'npp.8.7.4.Installer.x64.exe', args: '/S', install: { args: '/S /noUpdater' }, requiresAdmin: true, successCodes: [0], size: 6100000, payloadSize: 6000000, fileCount: 1, createdAt: '2026-12-06T08:00:00Z', history: [{ version: '8.7.1', createdAt: '2026-11-20T09:00:00Z', layerDigest: 'sha256:demo', size: 1 }, { version: '8.6.9', createdAt: '2026-10-02T09:00:00Z', layerDigest: 'sha256:demo2', size: 1 }] },
      { id: 'office-tools', name: 'Office Tools', version: '2.4.0', publisher: 'Example Ltd', description: 'Internal tools installed from an MSI with a transform.', command: 'OfficeTools.msi', args: '/qn TRANSFORMS=site.mst', requiresAdmin: true, successCodes: [0, 3010], size: 120000000, payloadSize: 119000000, fileCount: 14, createdAt: '2026-12-01T12:00:00Z' },
      { id: 'putty', name: 'PuTTY', version: '0.82', publisher: 'Simon Tatham', description: 'SSH and telnet client.', command: 'putty-64bit-0.82-installer.msi', args: '/qn', requiresAdmin: false, successCodes: [0, 3010], size: 3700000, payloadSize: 3600000, fileCount: 1, createdAt: '2026-11-28T12:00:00Z' },
    ],
  };
  const banner = el('div', { class: 'demo-banner', role: 'note' }, 'Demonstration data: screenshots for documentation. Nothing was installed.');
  document.body.prepend(banner);
  window.__captureTheme = (theme) => { state.base = { ...(state.base || {}), theme, onboarded: true, motion: false }; state.settings.theme = theme; state.settings.onboarded = true; state.settings.motion = false; applySettings(); if ($('#wizard').open) $('#wizard').close(); };
  const DEMO_INSTALLED = {
    packages: {
      'notepad-plus-plus': { id: 'notepad-plus-plus', name: 'Notepad++', version: '8.7.1', at: '2026-11-21T09:14:00Z', ok: true, exitCode: 0, ms: 9000 },
      vlc: { id: 'vlc', name: 'VLC media player', version: '3.0.20', at: '2026-11-02T18:40:00Z', ok: true, exitCode: 0, ms: 21000 },
      '7zip': { id: '7zip', name: '7-Zip', version: '24.09', at: '2026-12-06T14:20:17Z', ok: true, exitCode: 0, ms: 6000 },
      'office-tools': { id: 'office-tools', name: 'Office Tools', version: '2.4.0', at: '2026-12-02T11:03:44Z', ok: true, exitCode: 3010, rebootRequired: true, ms: 41000 },
    },
    history: [
      { name: '7-Zip', version: '24.09', at: '2026-12-06T14:20:17Z', ok: true, exitCode: 0, ms: 6000 },
      { name: 'Office Tools', version: '2.4.0', at: '2026-12-02T11:03:44Z', ok: true, exitCode: 3010, rebootRequired: true, ms: 41000 },
      { name: 'Office Tools', version: '2.4.0', at: '2026-12-02T10:58:02Z', ok: false, exitCode: 1603, ms: 39000 },
    ],
  };
  window.__capture = (what) => {
    closeTakeover();
    const sq = $('#settings-search'); if (sq.value) { sq.value = ''; sq.dispatchEvent(new Event('input')); }
    $('#toasts').replaceChildren();
    const demoStore = () => { state.settings.repository = 'example/catalog'; state.catalog = DEMO; state.selected = null; onUnlocked(); show('store'); setStoreTab('all'); };
    if (what === 'clean-reminder') { demoStore(); showReminder(); return; }
    if (what === 'guide' || what === 'guide-name') {
      // An info button opened above a setting, with its worked example and sample playground.
      show('settings'); const id = what === 'guide' ? 'pw-pick' : 'dn-input';
      window.Guide.scan(); window.Guide.open(id);
      const p = document.getElementById('gi-panel-' + id); if (p) p.closest('.setting').scrollIntoView({ block: 'start' });
      if (what === 'guide-name') { const i = p.querySelector('.gi-play input'); i.value = 'A name that is far too long for the title bar of this little store'; i.dispatchEvent(new Event('input')); }
      return;
    }
    if (what === 'guide-store' || what === 'guide-changelog') {
      // Info buttons in the Store and the changelog: the sort guide and the date range guide, opened.
      if (what === 'guide-store') demoStore(); else { show('settings'); window.changelogView.open(); window.changelogView.setRange('', '', 'all'); }
      const id = what === 'guide-store' ? 'store-sort' : 'cl-preset';
      window.Guide.scan(); window.Guide.open(id);
      return;
    }
    if (what === 'folds') {
      // A folded search that still filters, beside the catalog statistics opened up.
      demoStore(); const q = $('#store-search'); q.value = 'zip'; q.dispatchEvent(new Event('input', { bubbles: true }));
      const fold = (k, want) => { const b = document.querySelector('[data-fold="' + k + '"]'); if (b && (b.getAttribute('aria-expanded') === 'true') !== want) b.click(); };
      fold('store-search', false); fold('store-stats', true);
      // The example words from the personal wording screens come off first.
      return (async () => { await api.vocabularyClear(); window.wording.setEntries(null); await window.personalWording.load(); $('#toasts').replaceChildren(); })();
    }
    if ($('#cl-dlg').open) $('#cl-dlg').close();
    if (what === 'personal-wording' || what === 'personal-wording-applied') {
      show('settings'); const q = $('#settings-search'); q.value = 'wording'; q.dispatchEvent(new Event('input'));
      // Example words only, applied through the real import in the capture's own data folder.
      const example = JSON.stringify({ schemaVersion: 1, entries: { 'private vocabulary': 'My own words', Store: 'Shop floor', Settings: 'Control room', Builder: 'Workshop', Alerts: 'Inbox' } });
      return (async () => {
        await window.personalWording.importText(example, 'capture');
        $('#toasts').replaceChildren();
        if (what === 'personal-wording') { $('#pw-celebrate').hidden = true; $('#pw-celebrate').classList.remove('in', 'out'); }
      })();
    }
    if (what === 'display-name') {
      show('settings'); const q = $('#settings-search'); q.value = 'app name'; q.dispatchEvent(new Event('input'));
      // Real renames, recorded in the capture's own throwaway data folder.
      return (async () => {
        if (window.i18n.displayName() !== 'Crate Shop') { await window.displayNameView.save('Pantry'); await window.displayNameView.save('Crate Shop'); }
        $('#dn-hist').open = true;
        $('#toasts').replaceChildren();
      })();
    }
    if (what === 'changelog' || what === 'changelog-calendar') {
      show('settings');
      const cv = window.changelogView; cv.open(); $('#cl-cal').hidden = true; $('#cl-cal-btn').setAttribute('aria-expanded', 'false');
      const q = $('#cl-search'); q.value = ''; q.dispatchEvent(new Event('input'));
      if (what === 'changelog-calendar') { q.value = 'menu'; q.dispatchEvent(new Event('input')); cv.setRange('2026-12-06', '2026-12-07'); $('#cl-cal-btn').click(); } else cv.setRange('', '', 'all');
      return;
    }
    window.ContextMenu?.close(false);
    if (what === 'context-menu' || what === 'context-menu-settings') {
      demoStore();
      if (what === 'context-menu-settings') show('settings');
      const target = what === 'context-menu' ? document.querySelector('#pkg-list li[data-pkg] .pkg') : document.querySelector('#s-motion').closest('.setting');
      const r = target.getBoundingClientRect();
      window.ContextMenu.open(target, r.left + r.width * 0.55, r.top + r.height * 0.6, target);
      return;
    }
    if (what === 'coming-soon' || what === 'coming-soon-failed') { show('settings'); window.__comingSoonDemo(what === 'coming-soon' ? 'running' : 'failed'); if (what === 'coming-soon-failed') $('#cs-jobs-sec').open = false; const q = $('#settings-search'); q.value = 'coming soon'; q.dispatchEvent(new Event('input')); return; }
    document.querySelectorAll('.supercf').forEach((n) => n.remove());
    if (!$('#nc-panel').hidden) closeNotes();
    if (['notifications', 'super-confirm', 'toasts'].includes(what)) {
      const now = Date.now();
      const demo = [
        ['success', 'Notepad++ installed', 'Exit code 0 after 6 s.', 4],
        ['error', 'VLC failed', 'The installer returned exit code 1603: a fatal error during installation.', 12],
        ['warning', 'Second destination is not set up', 'Packages are kept in the registry only.', 40],
        ['info', '', 'Catalog refreshed.', 65],
        ['success', '', 'Exported 12 packages to lockbox-catalog.csv in Documents.', 180],
        ['info', 'Did you clean the mess yet?', "Your brother's expectations are sky high. Even an atom growing wrong will start a war!", 200],
      ];
      notes.list = demo.map(([kind, title, body, min], i) => ({ id: `demo${i}`, time: now - min * 60000, kind, title, body, read: i > 2 }));
      notes.picked = new Set(['demo3', 'demo4']);
      renderNoteBadge();
      demoStore();
      if (what === 'toasts') {
        notes.picked.clear();
        notify({ title: 'Notepad++ installed', body: 'Exit code 0 after 6 s.', kind: 'success' });
        notify({ title: 'Second destination is not set up', body: 'Packages are kept in the registry only.', kind: 'warning' });
        notify({ title: 'VLC failed', body: 'The installer returned exit code 1603.', kind: 'error', actions: [['Show details', () => {}]] });
        return;
      }
      openNotes();
      if (what === 'super-confirm') window.superConfirm({ anchor: $('#nc-delete'), action: tf('ncDeleteAction', { n: 2 }), items: ['Catalog refreshed.', 'Exported 12 packages to lockbox-catalog.csv in Documents.'], verb: t('ncDeleteVerb') });
      if (what === 'super-confirm') setTimeout(() => { const k = document.querySelector('.sc-key'); if (k) k.click(); }, 50);
      return;
    }
    for (const d of ['#edit-dlg', '#signin-dlg', '#create-dlg', '#test-dlg', '#repo-dlg']) if ($(d).open) $(d).close();
    state.queue = null;
    state.picked.clear();
    state.catPicked.clear();
    state.installed = DEMO_INSTALLED;
    if (['catalog', 'edit', 'remove', 'installed', 'queue'].includes(what)) {
      state.settings.repository = 'example/catalog';
      state.catalog = DEMO;
      state.selected = 'notepad-plus-plus';
      onUnlocked();
      if (what === 'installed' || what === 'queue') { show('store'); setStoreTab(what === 'installed' ? 'installed' : 'all'); } else { show('builder'); setBuilderTab('catalog'); }
      if (what === 'catalog') { state.catPicked.add('putty'); state.catPicked.add('office-tools'); renderCatalog(); }
      if (what === 'edit') openEdit(DEMO.packages[2]);
      if (what === 'remove') { state.catPicked.add('putty'); renderCatalog(); openRemove([DEMO.packages[4]], [...document.querySelectorAll('#mgr-rows tr')].find((tr) => tr.textContent.includes('PuTTY'))?.querySelector('.danger-text')); }
      if (what === 'queue') {
        ['7zip', 'vlc', 'putty'].forEach((id) => state.picked.add(id));
        state.selected = null;
        renderList();
        state.queue = { started: '14:20:11', finished: false, items: [
          { entry: DEMO.packages[0], mode: 'install', state: 'done', badge: '✓', frac: 1, info: tf('doneInstall', { code: 0, time: '6 s' }) },
          { entry: DEMO.packages[1], mode: 'install', state: 'running', badge: '67%', frac: 0.67, info: tf('downloading', { done: '28.1 MB', total: '42 MB' }) },
          { entry: DEMO.packages[4], mode: 'save', state: 'waiting', destDir: ['D:', 'Installers', 'putty-0.82'].join(String.fromCharCode(92)) },
        ] };
        renderQueue();
      }
      return;
    }
    setStoreTab('all');
    setBuilderTab('publish');
    if (what === 'demo' || what === 'success' || what === 'failure') {
      state.settings.repository = 'example/catalog';
      state.catalog = DEMO;
      state.selected = 'notepad-plus-plus';
      show('store');
      onUnlocked();
    } else show({ 'builder-test': 'builder', signin: 'settings', create: 'builder', repos: 'store', 'accent-custom': 'settings', 'accent-rainbow': 'settings', 'accent-history': 'settings' }[what] || what);
    state.settings.appearance = what === 'accent-custom' ? { ...window.appearance.DEFAULT, mode: 'custom', color: '#c2187a' }
      : what === 'accent-rainbow' ? { ...window.appearance.DEFAULT, mode: 'rainbow', color: '#1b6b52', lap: 12, sat: 80, dir: 'alternate', range: 'custom', from: 300, to: 60 } : { ...window.appearance.DEFAULT };
    const D = window.appearance.DEFAULT;
    const ago = (m) => new Date(Date.UTC(2026, 11, 6, 14, 30) - m * 60000).toISOString();
    if (what === 'accent-history') state.settings.appearance = { ...D, mode: 'preset', color: '#006874' };
    const demoHistory = what !== 'accent-history' ? [] : [
      { at: ago(2), before: { ...D, mode: 'rainbow', range: 'warm', lap: 10 } },
      { at: ago(15), before: { ...D, mode: 'custom', color: '#c2187a' } },
      { at: ago(62), before: { ...D, mode: 'rainbow', range: 'cool', lap: 6 } },
      { at: ago(1440), before: { ...D, mode: 'preset', color: '#2f5fb3' } }];
    window.appearance.sync(state.settings.appearance, demoHistory);
    if (what === 'accent-history') { const d = $('#s-accent .ap-history'); d.open = true; d.scrollIntoView({ block: 'center' }); }
    else if (what.startsWith('accent-')) $('#s-accent').closest('.setting').scrollIntoView({ block: 'center' });
    if (what === 'builder' || what === 'builder-test') {
      $('#b-folder').value = ['D:', 'Installers', 'Notepad++'].join(String.fromCharCode(92));
      $('#b-scan').textContent = '3 files, 6.1 MB. 2 runnable file(s) found.';
      vb.folder = $('#b-folder').value;
      vb.files = [{ rel: 'npp.8.7.4.Installer.x64.exe', size: 6100000, best: true }, { rel: 'remove-old-version.cmd', size: 912 }];
      vb.detected.set('npp.8.7.4.Installer.x64.exe', { file: 'npp.8.7.4.Installer.x64.exe', kind: 'nsis', label: 'NSIS (Nullsoft)', args: '/S', alternatives: ['/S /D=C:' + String.fromCharCode(92) + 'Program Files' + String.fromCharCode(92) + 'Notepad++'], note: '', needsAdmin: true });
      vb.detected.set('remove-old-version.cmd', { file: 'remove-old-version.cmd', kind: 'script', label: 'Script', args: '', alternatives: [], note: '', needsAdmin: false });
      $('#b-command').value = 'npp.8.7.4.Installer.x64.exe'; setArgs('/S /noUpdater'); $('#b-name').value = 'Notepad++'; $('#b-id').value = 'notepad-plus-plus';
      $('#b-registry').value = 'registry-1.docker.io'; $('#b-repo').value = 'example/catalog'; $('#b-user').value = 'example'; $('#b-admin').checked = true;
      renderFiles(); renderDetect(vb.detected.get('npp.8.7.4.Installer.x64.exe'), true); updatePreview();
      $('#vb-result').hidden = true; $('#vb-console').hidden = true;
      if (what === 'builder-test') {
        $('#vb-result').hidden = false; $('#vb-result').className = 'vb-result ok';
        $('#vb-result').replaceChildren(el('span', { class: 'verdict-ico', 'aria-hidden': 'true' }, '✓'), el('strong', {}, t('vbPassed')), el('dl', {}, el('dt', {}, t('exitCode')), el('dd', {}, '0'), el('dt', {}, t('took')), el('dd', {}, '14 s'), el('dt', {}, t('countsAs')), el('dd', {}, t('success'))));
        $('#vb-console').hidden = false;
        $('#vb-console').textContent = ['14:20:52  # npp.8.7.4.Installer.x64.exe /S /noUpdater  (as administrator)', '14:21:06  exit code 0 · 14 s', ''].join(String.fromCharCode(10));
        $('#vb').scrollIntoView({ block: 'center' });
      }
    }
    if (what === 'path-drop') {
      // The drop helpers: the work folder refusing a file, and the Builder folder taking one.
      show('settings');
      const h = document.querySelector('.path-drop[data-for="s-work"]');
      h.showState('bad', tf('pdRefused', { reason: t('pdNeedFolder') }));
      h.closest('.setting').scrollIntoView({ block: 'center' });
      return;
    }
    if (what === 'path-drop-ok') {
      show('builder');
      const B = String.fromCharCode(92);
      $('#b-folder').value = ['D:', 'Installers', 'Notepad++'].join(B);
      const h = document.querySelector('.path-drop[data-for="b-folder"]');
      h.showState('ok', tf('pdSet', { path: $('#b-folder').value }));
      h.scrollIntoView({ block: 'center' });
      return;
    }
    if (what === 'wizard-done') { openWizard(); wizStep = 2; renderWizard(); return; }
    if (what === 'signin') {
      $('#signin-dlg').showModal();
      $('#si-quick-p').textContent = t('quickFoundP'); $('#si-av').textContent = 'E';
      $('#si-who').textContent = tf('signedInAs', { user: 'example', source: 'Docker Desktop' }); $('#si-src').textContent = t('quickStays');
      $('#si-access').textContent = tf('accessRW', { user: 'example', repo: 'example/catalog' });
      $('#si-found').hidden = false; $('#si-use').hidden = false; $('#si-user').value = 'example'; $('#si-repo').value = 'example/catalog';
    }
    if (what === 'repos') {
      rp.target = $('#u-repo'); rp.registry = 'registry-1.docker.io'; rp.chosen = 'example/catalog'; rp.tab = 'all';
      $('#rp-typed').value = 'example/catalog';
      rp.data = { signedIn: true, username: 'example', source: 'Docker Desktop', message: '', recent: [{ registry: 'registry-1.docker.io', repository: 'example/catalog', usedAt: '2026-12-06T09:12:00Z' }], repos: [
        { repository: 'example/catalog', isPrivate: true, lastUpdated: '2026-12-06T14:05:00Z' },
        { repository: 'example/work-apps', isPrivate: true, lastUpdated: '2026-11-30T10:00:00Z' },
        { repository: 'example/website', isPrivate: false, lastUpdated: '2026-11-12T08:00:00Z' },
        { repository: 'family/apps', isPrivate: true, lastUpdated: '2026-10-02T19:30:00Z' },
      ] };
      rp.access.set('registry-1.docker.io example/catalog', { read: true, write: true, catalogExists: true });
      rp.access.set('registry-1.docker.io example/website', { read: true, write: true, catalogExists: false });
      $('#rp-who').textContent = tf('rpSignedIn', { user: 'example', source: 'Docker Desktop', registry: 'registry-1.docker.io' });
      $('#repo-dlg').showModal(); renderRepos();
    }
    if (what === 'web' || what === 'web-host' || what === 'web-stores') {
      state.settings.repository = 'example/catalog';
      state.catalog = DEMO;
      onUnlocked();
      show('builder'); setBuilderTab('web');
      const pick = (tries) => {
        const sb = window.siteBuilder;
        if (!sb?.state.ready) { if (tries > 0) setTimeout(() => pick(tries - 1), 100); return; }
        const first = sb.state.design.siteDef.pages[0].blocks[0];
        if (what === 'web') sb.select(first.id, true);
        else {
          // Demonstration hosting state: one store answering in Docker, one stopped, one whose folder is gone.
          const shop = 'C:/Users/example/WebStores/shop';
          sb.state.design.options.outDir = shop; sb.state.design.options.port = 8080;
          sb.state.generated = { outDir: shop, files: new Array(26).fill(''), updated: true, passcode: 'amber-nova-tide-512', wroteSecrets: true };
          sb.state.running = { kind: 'docker', port: 8080, local: 'http://127.0.0.1:8080/', lan: ['http://office-pc.local:8080/'] };
          sb.state.storesLoaded = true;
          sb.state.stores = [
            { dir: shop, title: 'Demonstration store', port: 8080, state: 'running', healthy: true, local: 'http://127.0.0.1:8080/', lan: ['http://office-pc.local:8080/'] },
            { dir: 'C:/Users/example/WebStores/team', title: 'Team store', port: 8081, state: 'exited', healthy: false, lan: [] },
            { dir: 'D:/old-store', title: 'Old store', port: 8082, state: 'folder missing', missing: true, healthy: false, lan: [] },
          ];
          sb.state.log = ['store-web-1  | Lockbox web store "Demonstration store" listening on port 8080', 'store-web-1  | GET /healthz 200', ''].join(String.fromCharCode(10));
          sb.state.itab = 'host'; document.querySelector('#wsb-it-host').click();
          if (what === 'web-stores') setTimeout(() => document.querySelector('#wsb-stores')?.scrollIntoView({ block: 'end' }), 300);
        }
      };
      pick(50);
    }
    if (what === 'create') {
      Object.assign(cr, { step: 3, useDetected: true, busy: true });
      signin.detected = { found: true, username: 'example', source: 'Docker Desktop' };
      $('#cr-ns').value = 'example'; $('#cr-name').value = 'catalog'; $('#cr-title').value = 'Family apps';
      $('#create-dlg').showModal(); renderCreate();
      stageList($('#cr-stages'), [['repository', t('crRepoStage')], ['access', t('crAccessStage')], ['catalog', t('crCatalogStage')]]);
      markStage($('#cr-stages'), 'repository', 'Created example/catalog (private)', 1);
      markStage($('#cr-stages'), 'access', 'Read and write confirmed', 1);
      markStage($('#cr-stages'), 'catalog', t('working'), 0.5);
    }
    if (what === 'success') takeover(true, 'Notepad++ installed', [['Package', 'Notepad++ 8.7.4'], ['Command', 'npp.8.7.4.Installer.x64.exe /S'], ['Exit code', '0'], ['Time taken', '14 s'], ['Finished', '14:21:07']]);
    if (what === 'failure') takeover(false, 'Office Tools did not install', [['Package', 'Office Tools 2.4.0'], ['Command', 'msiexec /i "OfficeTools.msi" /qn TRANSFORMS=site.mst'], ['Exit code', '1603'], ['Time taken', '41 s'], ['Finished', '14:22:30']], ['MSI (s) (A4:2C) Product: Office Tools -- Installation failed.', 'Windows Installer installed the product. Error status: 1603.'], 'Exit code 1603 is a general MSI failure. Check that the transform file is in the package and that no older version is running.');
    clearTimeout($('#takeover').timer);
  };
}

// ---------- start ----------
(async () => {
  try {
    await refreshSettings();
    await refreshInstalled();
    renderCatalog();
    if (!state.settings.onboarded) openWizard();
    if (state.hasSaved.includes('catalogPassword') && state.settings.repository) {
      try { state.catalog = await call(api.loadCatalog({})); onUnlocked(); } catch (err) { $('#unlock-err').textContent = err.message; }
    }
  } catch (err) { toast(err.message, 'error'); }
})();
