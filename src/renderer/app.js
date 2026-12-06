'use strict';
/* global RegexBuilder, i18n */
const api = window.lockbox;
const { t } = i18n;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = { settings: {}, catalog: null, selected: null, installing: null, hasSaved: [] };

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
function toast(text, kind = 'info') {
  const n = el('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, text);
  $('#toasts').append(n);
  setTimeout(() => n.remove(), 6000);
}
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
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${view}`; });
  $$('.rail-item[data-view]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.view === view));
  if (view === 'builder') prefillBuilder();
  $('#main').focus({ preventScroll: true });
}
$$('.rail-item[data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));

// ---------- settings ----------
function applySettings() {
  const s = state.settings;
  i18n.applyLanguage(s.language);
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.motion = s.motion ? 'on' : 'off';
  $('#s-language').value = s.language;
  $('#s-theme').value = s.theme;
  $('#s-motion').checked = s.motion;
  $('#s-sounds').checked = s.sounds;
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
  state.settings = v.settings;
  state.hasSaved = v.hasSaved;
  applySettings();
}
async function setSetting(patch) {
  state.settings = await call(api.setSettings(patch));
  applySettings();
}
$('#s-language').addEventListener('change', (e) => setSetting({ language: e.target.value }));
$('#s-theme').addEventListener('change', (e) => setSetting({ theme: e.target.value }));
$('#s-motion').addEventListener('change', (e) => setSetting({ motion: e.target.checked }));
$('#s-sounds').addEventListener('change', (e) => setSetting({ sounds: e.target.checked }));
$('#s-keep').addEventListener('change', (e) => setSetting({ keepFiles: e.target.checked }));
$('#s-work').addEventListener('change', (e) => setSetting({ workFolder: e.target.value.trim() }));
$('#s-forget').addEventListener('click', async () => {
  for (const n of ['catalogPassword', 'pullToken', 'pushToken']) await call(api.setSecret(n, ''));
  await refreshSettings();
  toast('Saved secrets were removed from this computer.');
});
$('#s-reset').addEventListener('click', async () => { state.settings = await call(api.resetSettings()); applySettings(); toast('Settings were reset to their defaults.'); });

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
  $('#catalog-status').textContent = `${state.catalog.name} · ${state.settings.repository} · updated ${new Date(state.catalog.updatedAt).toLocaleString('en-GB', { hour12: false })}`;
  renderList();
}

$('#lock-btn').addEventListener('click', async () => {
  await call(api.lock());
  state.catalog = null;
  state.selected = null;
  $('#store-body').hidden = true;
  $('#unlock-form').hidden = false;
  $('#lock-btn').hidden = true;
  $('#catalog-status').textContent = t('locked');
});
$('#refresh-btn').addEventListener('click', async () => {
  try { state.catalog = await call(api.loadCatalog({})); onUnlocked(); toast('Catalog refreshed.'); } catch (err) { toast(err.message, 'error'); }
});

function visiblePackages() {
  if (!state.catalog) return [];
  const m = storeRx.matcher();
  const list = state.catalog.packages.filter((p) => m(`${p.name} ${p.id} ${p.publisher} ${p.description} ${p.version}`));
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
    const li = el('li', { style: `--i:${Math.min(i, 20)}` },
      el('button', {
        class: `pkg${state.selected === p.id ? ' sel' : ''}`,
        'aria-pressed': String(state.selected === p.id),
        onclick: () => { state.selected = p.id; renderList(); renderDetail(); },
        oncontextmenu: (e) => { e.preventDefault(); state.selected = p.id; renderList(); renderDetail(); doInstall(p); },
      },
      avatar(p.name),
      el('span', { class: 'pkg-text' }, el('strong', {}, p.name), el('small', {}, `${p.version} · ${p.publisher || p.id} · ${fmtBytes(p.size)}`)),
      p.requiresAdmin ? el('span', { class: 'chip small', title: 'Requires administrator' }, 'Admin') : null));
    ul.append(li);
  });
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
    el('dl', { class: 'facts' },
      el('dt', {}, 'Version'), el('dd', {}, p.version),
      el('dt', {}, 'Download'), el('dd', {}, fmtBytes(p.size)),
      el('dt', {}, 'Installed size'), el('dd', {}, `${fmtBytes(p.payloadSize)} in ${p.fileCount} files`),
      el('dt', {}, 'Command'), el('dd', { class: 'mono' }, `${p.command} ${p.args}`.trim()),
      el('dt', {}, 'Success codes'), el('dd', {}, p.successCodes.join(', ')),
      el('dt', {}, 'Published'), el('dd', {}, new Date(p.createdAt).toLocaleString('en-GB', { hour12: false })),
      p.history?.length ? [el('dt', {}, 'Earlier versions'), el('dd', {}, p.history.map((h) => h.version).join(', '))] : null),
    p.requiresAdmin ? el('p', { class: 'chip warnchip' }, 'Requires administrator: Windows will ask for your consent.') : null,
    el('div', { class: 'row' }, el('button', { class: 'btn filled', id: 'install-btn', onclick: () => doInstall(p), disabled: state.installing ? true : false }, t('install'))),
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
  }
}

// ---------- takeover ----------
let lastFocus = null;
function takeover(ok, title, facts, output, help) {
  beep(ok);
  lastFocus = document.activeElement;
  const box = $('#takeover');
  box.className = `takeover ${ok ? 'success' : 'failure'}`;
  $('#to-title').textContent = `${ok ? '✓' : '✕'} ${title}`;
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
function updatePreview() {
  $('#b-preview').textContent = `Will run: ${$('#b-command').value || 'setup.exe'} ${$('#b-args').value}`.trim() + ($('#b-admin').checked ? '   (as administrator)' : '');
}
['#b-command', '#b-args', '#b-admin'].forEach((s) => $(s).addEventListener('input', updatePreview));
$('#b-name').addEventListener('input', () => { if (!$('#b-id').dataset.touched) $('#b-id').value = slug($('#b-name').value); });
$('#b-id').addEventListener('input', () => { $('#b-id').dataset.touched = '1'; });
$$('.presets .chip').forEach((c) => c.addEventListener('click', () => { $('#b-args').value = c.dataset.args; updatePreview(); }));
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
    const guess = r.runnable.find((x) => /^setup\.exe$/i.test(x)) || r.runnable.find((x) => /\.msi$/i.test(x)) || r.runnable[0];
    if (guess && !$('#b-command').value) $('#b-command').value = guess;
    if (!$('#b-name').value) { $('#b-name').value = r.folder.split(/[\\/]/).filter(Boolean).pop(); $('#b-name').dispatchEvent(new Event('input')); }
    $('#b-tree').replaceChildren(...r.tree.map((f) => el('li', {}, el('span', { class: 'mono' }, f.rel), ' ', el('small', {}, fmtBytes(f.size)))), r.truncated ? el('li', {}, '...') : '');
    updatePreview();
  } catch (err) { $('#b-scan').textContent = err.message; }
}
$('#b-browse').addEventListener('click', async () => { const f = await call(api.pickFolder()); if (f) scanFolder(f); });
$('#b-folder').addEventListener('change', (e) => scanFolder(e.target.value.trim()));
const pathRow = $('.path-row');
pathRow.addEventListener('dragover', (e) => { e.preventDefault(); pathRow.classList.add('drop'); });
pathRow.addEventListener('dragleave', () => pathRow.classList.remove('drop'));
pathRow.addEventListener('drop', (e) => {
  e.preventDefault();
  pathRow.classList.remove('drop');
  const f = e.dataTransfer.files[0];
  const p = f && (window.webUtils?.getPathForFile?.(f) || f.path);
  if (p) scanFolder(p); else toast('Type or paste the folder path, or use Browse.');
});

const PUBLISH_STAGES = [['catalog-check', 'Check catalog password'], ['pack', 'Pack files'], ['encrypt', 'Encrypt'], ['upload', 'Upload'], ['catalog', 'Update catalog']];
$('#builder-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#b-err').textContent = '';
  const btn = $('#b-publish');
  btn.disabled = true;
  const stages = $('#b-stages');
  stageList(stages, PUBLISH_STAGES);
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
      requiresAdmin: $('#b-admin').checked, successCodes: $('#b-codes').value,
    },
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
      out.entry.commandInPackage ? null : ['Note', `"${out.entry.command}" is not a file in the folder, so it will run as a program on the target computer.`],
    ]);
    await refreshSettings();
  } catch (err) {
    $('#b-err').textContent = err.message;
    takeover(false, 'Publishing did not finish', [['Error', err.message], ['Finished', clock()]], null,
      err.code === 'LBX_WRONG_PASSWORD' ? 'This catalog already uses a different password. Enter the catalog password that was used before.' : 'Nothing was added to the catalog. Fix the problem above and publish again.');
  } finally { off(); btn.disabled = false; }
});

// ---------- command palette ----------
const COMMANDS = [
  ['Go to Store', () => show('store')],
  ['Go to Builder', () => show('builder')],
  ['Go to Settings', () => show('settings')],
  ['Lock catalog', () => $('#lock-btn').click()],
  ['Refresh catalog', () => $('#refresh-btn').click()],
  ['Toggle dark theme', () => setSetting({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })],
  ['Toggle motion', () => setSetting({ motion: !state.settings.motion })],
  ['Language: English', () => setSetting({ language: 'en' })],
  ['Language: 廣東話', () => setSetting({ language: 'yue' })],
  ['Language: both', () => setSetting({ language: 'both' })],
  ['Show first-run guide', () => openWizard()],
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
  $('#palette-list').replaceChildren(...COMMANDS.filter(([n]) => n.toLowerCase().includes(q)).map(([n, fn], i) =>
    el('li', { role: 'option', tabindex: '0', 'aria-selected': String(i === 0), onclick: () => { $('#palette').close(); fn(); }, onkeydown: (e) => { if (e.key === 'Enter') { $('#palette').close(); fn(); } } }, n)));
}
$('#palette-input').addEventListener('input', renderPalette);
$('#palette-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#palette-list li')?.click(); if (e.key === 'ArrowDown') $('#palette-list li')?.focus(); });
$('#palette-open').addEventListener('click', openPalette);
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); openPalette(); }
  if (e.key === 'Escape' && !$('#takeover').hidden) closeTakeover();
});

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
$$('[data-role]').forEach((b) => b.addEventListener('click', () => { wizRole = b.dataset.role; wizStep = 1; renderWizard(); }));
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
      { id: 'notepad-plus-plus', name: 'Notepad++', version: '8.7.4', publisher: 'Don Ho', description: 'Source code editor.', command: 'npp.8.7.4.Installer.x64.exe', args: '/S', requiresAdmin: true, successCodes: [0], size: 6100000, payloadSize: 6000000, fileCount: 1, createdAt: '2026-12-06T08:00:00Z', history: [{ version: '8.7.1' }] },
      { id: 'office-tools', name: 'Office Tools', version: '2.4.0', publisher: 'Example Ltd', description: 'Internal tools installed from an MSI with a transform.', command: 'OfficeTools.msi', args: '/qn TRANSFORMS=site.mst', requiresAdmin: true, successCodes: [0, 3010], size: 120000000, payloadSize: 119000000, fileCount: 14, createdAt: '2026-12-01T12:00:00Z' },
      { id: 'putty', name: 'PuTTY', version: '0.82', publisher: 'Simon Tatham', description: 'SSH and telnet client.', command: 'putty-64bit-0.82-installer.msi', args: '/qn', requiresAdmin: false, successCodes: [0, 3010], size: 3700000, payloadSize: 3600000, fileCount: 1, createdAt: '2026-11-28T12:00:00Z' },
    ],
  };
  const banner = el('div', { class: 'demo-banner', role: 'note' }, 'Demonstration data: screenshots for documentation. Nothing was installed.');
  document.body.prepend(banner);
  window.__captureTheme = (theme) => { state.settings.theme = theme; state.settings.onboarded = true; state.settings.motion = false; applySettings(); if ($('#wizard').open) $('#wizard').close(); };
  window.__capture = (what) => {
    closeTakeover();
    if (what === 'demo' || what === 'success' || what === 'failure') {
      state.settings.repository = 'example/catalog';
      state.catalog = DEMO;
      state.selected = 'notepad-plus-plus';
      show('store');
      onUnlocked();
    } else show(what);
    if (what === 'builder') {
      $('#b-folder').value = ['D:', 'Installers', 'Notepad++'].join('\\');
      $('#b-scan').textContent = '1 files, 5.8 MB. 1 runnable file(s) found.';
      $('#b-command').value = 'npp.8.7.4.Installer.x64.exe'; $('#b-args').value = '/S'; $('#b-name').value = 'Notepad++'; $('#b-id').value = 'notepad-plus-plus';
      $('#b-registry').value = 'registry-1.docker.io'; $('#b-repo').value = 'example/catalog'; $('#b-user').value = 'example'; $('#b-admin').checked = true; updatePreview();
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
    if (!state.settings.onboarded) openWizard();
    if (state.hasSaved.includes('catalogPassword') && state.settings.repository) {
      try { state.catalog = await call(api.loadCatalog({})); onUnlocked(); } catch (err) { $('#unlock-err').textContent = err.message; }
    }
  } catch (err) { toast(err.message, 'error'); }
})();
