'use strict';
// The changelog viewer: every released version from the bundled changelog,
// with a search wired to its own regex builder, a date range (presets, typed
// dates and a calendar), copy and export. Each entry links to its commit.
/* global Changelog, CHANGELOG_DATA, RegexBuilder, i18n, api, toast */
(() => {
  const C = window.Changelog;
  const DATA = window.CHANGELOG_DATA || { versions: [], repository: '' };
  // School mode parks some nodes outside the page; they are still found there.
  const $ = (s, r = document) => r.querySelector(s) || (r === document && window.__hiddenStore ? window.__hiddenStore.querySelector(s) : null);
  const t = (k) => i18n.t(k);
  const tf = (k, v) => i18n.tf(k, v);
  const LOCALE = navigator.language || 'en-CA';
  const state = { from: '', to: '', bad: { from: '', to: '' }, view: { versions: [], count: 0 }, cal: { year: 0, month: 0, focus: '', anchor: '' } };
  const dlg = $('#cl-dlg');
  const list = $('#cl-list');
  const rx = new RegexBuilder($('#cl-regex'), $('#cl-regex-btn'), $('#cl-search'), () => render());

  const node = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
    return n;
  };
  const commitUrl = (sha) => `https://github.com/${DATA.repository}/commit/${sha}`;
  const lang = () => i18n.lang();

  function matcher() {
    const m = rx.matcher();
    m.filtered = $('#cl-search').value.trim() !== '';
    return m;
  }

  function entryLines(e) {
    const l = lang();
    if (l === 'yue') return [[e.yue || e.en, e.yue ? 'zh-Hant-HK' : 'en']];
    if (l === 'both' && e.yue) return [[e.en, 'en'], [e.yue, 'zh-Hant-HK']];
    return [[e.en, 'en']];
  }

  function versionHeader(v) {
    if (v.version === 'next') return node('div', { class: 'cl-ver-head' }, node('h3', {}, t('clNext')));
    const when = C.formatDay(C.dayOf(v.released), LOCALE);
    return node('div', { class: 'cl-ver-head' }, node('h3', {}, v.version),
      node('p', { class: 'cl-when' }, tf('clReleased', { d: when }), v.dateSource === 'commit' ? ` (${t('clCommitDate')})` : ''),
      v.codeName ? codeNameLine(v.codeName, 'cl-code') : '');
  }

  // A release's dim sum code name: the exact catalog names (never styled by the funny level), in the
  // order the language mode reads first, with a link to the dish's public photo.
  function dishName(c) { return lang() === 'yue' ? `${c.zh} · ${c.en}` : `${c.en} · ${c.zh}`; }
  function dishLink(c) {
    const a = node('a', { href: c.url, class: 'cl-dish', 'aria-label': tf('cnSeeAria', { name: dishName(c) }) }, t('cnSee'));
    a.addEventListener('click', (e) => { e.preventDefault(); api.openExternal(c.url).catch((err) => toast(err.message, 'error')); });
    return a;
  }
  function codeNameLine(c, cls) {
    return node('p', { class: cls }, tf('cnLabel', { name: dishName(c) }), ' ', dishLink(c));
  }

  function countText(n, v) {
    return tf('clCount', { n, v, changes: n === 1 ? 'change' : 'changes', versions: v === 1 ? 'version' : 'versions' });
  }

  function render() {
    // While School mode is on, changes that talk about what it hides, and dim sum code names, are left out of the list.
    const school = window.lockboxSchool;
    const data = school?.on() ? { ...DATA, versions: DATA.versions.map((v) => ({ ...v, codeName: null, entries: v.entries.filter((e) => !school.mentionsHidden(`${e.en} ${e.yue || ''}`)) })) } : DATA;
    state.view = C.filter(data, { from: state.from, to: state.to, match: matcher() });
    const { versions, count } = state.view;
    const sections = versions.map((v) => {
      const body = [];
      if (!v.entries.length) body.push(node('p', { class: 'cl-none' }, t('clNoChanges')));
      for (const group of C.CATEGORIES) {
        const items = v.entries.filter((e) => e.category === group);
        if (!items.length) continue;
        body.push(node('h4', { class: `cl-group group-${group}` }, t(`clCat_${group}`)));
        body.push(node('ul', { class: 'cl-entries' }, items.map((e) => node('li', { class: 'cl-entry' },
          node('div', { class: 'cl-text' }, entryLines(e).map(([s, lg]) => node('p', { lang: lg }, s))),
          node('button', { type: 'button', class: 'cl-sha mono', title: e.sha, 'aria-label': tf('clCommitLink', { sha: e.sha.slice(0, 7) }), onclick: () => api.openExternal(commitUrl(e.sha)) }, e.sha.slice(0, 7))))));
      }
      return node('section', { class: 'cl-ver', 'data-version': v.version }, versionHeader(v), body);
    });
    if (!versions.length) sections.push(node('p', { class: 'cl-empty' }, t('clNoMatch')));
    list.replaceChildren(...sections);
    $('#cl-count').textContent = versions.length ? countText(count, versions.length) : t('clNoMatch');
    if (!$('#cl-cal').hidden) renderCalendar();
  }

  // ---------- dates ----------
  function setMessage() {
    const msgs = [];
    for (const k of ['from', 'to']) if (state.bad[k]) msgs.push(`${t(k === 'from' ? 'clFrom' : 'clTo')}: ${t(state.bad[k] === 'partial' ? 'clPartial' : 'clInvalid')}`);
    if (state.from && state.to && state.from > state.to) msgs.push(t('clOrder'));
    const m = $('#cl-date-msg');
    m.textContent = msgs.length ? msgs.join(' ') : tf('clDateHint', { ex: C.formatDay('2026-12-07', LOCALE) });
    m.classList.toggle('bad', msgs.length > 0);
    for (const k of ['from', 'to']) $(`#cl-${k}`).setAttribute('aria-invalid', String(Boolean(state.bad[k])));
  }
  function setRange(from, to, presetName = 'custom') {
    state.from = from; state.to = to; state.bad = { from: '', to: '' };
    $('#cl-from').value = C.formatDay(from, LOCALE);
    $('#cl-to').value = C.formatDay(to, LOCALE);
    $('#cl-preset').value = presetName;
    setMessage();
    render();
  }
  function typed(k) {
    const r = C.parseDate($(`#cl-${k}`).value, LOCALE);
    if (r.ok) { state[k] = r.date; state.bad[k] = ''; } else if (r.reason === 'empty') { state[k] = ''; state.bad[k] = ''; } else { state[k] = ''; state.bad[k] = r.reason; }
    $('#cl-preset').value = state.from || state.to || state.bad.from || state.bad.to ? 'custom' : 'all';
    setMessage();
    render();
  }
  for (const k of ['from', 'to']) {
    $(`#cl-${k}`).addEventListener('input', () => typed(k));
    $(`#cl-${k}`).addEventListener('change', () => { if (state[k]) $(`#cl-${k}`).value = C.formatDay(state[k], LOCALE); });
  }
  $('#cl-preset').addEventListener('change', (e) => {
    if (e.target.value === 'custom') { $('#cl-from').focus(); return; }
    const r = C.preset(e.target.value);
    setRange(r.from, r.to, e.target.value);
  });
  $('#cl-clear').addEventListener('click', () => {
    $('#cl-search').value = '';
    $('#cl-search').dispatchEvent(new Event('input'));
    setRange('', '', 'all');
  });

  // ---------- calendar ----------
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const changeDays = new Set(DATA.versions.flatMap((v) => v.entries.map((e) => C.dayOf(e.date))));
  const years = () => {
    const ys = [...changeDays].map((d) => +d.slice(0, 4));
    const now = new Date().getFullYear();
    const lo = Math.min(now, ...ys) - 1;
    return Array.from({ length: now + 1 - lo + 1 }, (_, i) => lo + i);
  };
  function openCalendar(open = $('#cl-cal').hidden) {
    $('#cl-cal').hidden = !open;
    $('#cl-cal-btn').setAttribute('aria-expanded', String(open));
    if (!open) return;
    const start = state.from || state.to || C.dayOf(new Date().toISOString());
    state.cal.year = +start.slice(0, 4);
    state.cal.month = +start.slice(5, 7) - 1;
    state.cal.focus = start;
    renderCalendar();
    $('#cl-cal .cl-day[tabindex="0"]')?.focus();
  }
  function moveFocus(day) {
    state.cal.focus = day;
    state.cal.year = +day.slice(0, 4);
    state.cal.month = +day.slice(5, 7) - 1;
    renderCalendar();
    $('#cl-cal .cl-day[tabindex="0"]')?.focus();
  }
  function pick(day) {
    if (!state.cal.anchor) { state.cal.anchor = day; setRange(day, day); } else {
      const [a, b] = [state.cal.anchor, day].sort();
      state.cal.anchor = '';
      setRange(a, b);
    }
    state.cal.focus = day;
    renderCalendar();
    $('#cl-cal .cl-day[tabindex="0"]')?.focus();
  }
  function shift(day, n) {
    const d = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n);
    return iso(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function shiftMonth(day, n) {
    const y = +day.slice(0, 4); const m = +day.slice(5, 7) - 1 + n;
    const first = new Date(y, m, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return iso(first.getFullYear(), first.getMonth(), Math.min(+day.slice(8, 10), last));
  }
  function renderCalendar() {
    const { year, month } = state.cal;
    const cal = $('#cl-cal');
    const monthFmt = new Intl.DateTimeFormat(LOCALE, { month: 'long' });
    const dayFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' });
    const fullFmt = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'full' });
    const monthSel = node('select', { 'aria-label': t('clMonth'), onchange: (e) => moveFocus(iso(year, +e.target.value, 1)) },
      Array.from({ length: 12 }, (_, m) => node('option', { value: String(m), selected: m === month }, monthFmt.format(new Date(2001, m, 1)))));
    const yearSel = node('select', { 'aria-label': t('clYear'), onchange: (e) => moveFocus(iso(+e.target.value, month, 1)) },
      years().map((y) => node('option', { value: String(y), selected: y === year }, String(y))));
    const head = node('div', { class: 'cl-cal-head' },
      node('button', { type: 'button', class: 'icon-btn', 'aria-label': t('clPrevMonth'), onclick: () => moveFocus(shiftMonth(state.cal.focus || iso(year, month, 1), -1)) }, '‹'),
      monthSel, yearSel,
      node('button', { type: 'button', class: 'icon-btn', 'aria-label': t('clNextMonth'), onclick: () => moveFocus(shiftMonth(state.cal.focus || iso(year, month, 1), 1)) }, '›'));
    const firstDow = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    const today = C.dayOf(new Date().toISOString());
    const focus = state.cal.focus && state.cal.focus.slice(0, 7) === iso(year, month, 1).slice(0, 7) ? state.cal.focus : iso(year, month, 1);
    const rows = [];
    let cells = Array.from({ length: firstDow }, () => node('td', { role: 'gridcell' }));
    for (let d = 1; d <= days; d++) {
      const day = iso(year, month, d);
      const inRange = state.from && state.to && day >= state.from && day <= state.to;
      const cls = ['cl-day', inRange ? 'in-range' : '', day === state.from ? 'start' : '', day === state.to ? 'end' : '', day === today ? 'today' : '', changeDays.has(day) ? 'has-changes' : ''].filter(Boolean).join(' ');
      cells.push(node('td', { role: 'gridcell', 'aria-selected': String(Boolean(inRange)) },
        node('button', { type: 'button', class: cls, 'data-day': day, tabindex: day === focus ? '0' : '-1', 'aria-label': fullFmt.format(new Date(year, month, d)), 'aria-current': day === today ? 'date' : false, onclick: () => pick(day) }, String(d))));
      if (cells.length === 7) { rows.push(node('tr', {}, cells)); cells = []; }
    }
    if (cells.length) rows.push(node('tr', {}, cells));
    const grid = node('table', { class: 'cl-grid', role: 'grid', 'aria-label': `${monthFmt.format(new Date(year, month, 1))} ${year}` },
      node('thead', {}, node('tr', {}, Array.from({ length: 7 }, (_, i) => node('th', { scope: 'col', abbr: dayFmt.format(new Date(2001, 0, 7 + i)) }, dayFmt.format(new Date(2001, 0, 7 + i)))))),
      node('tbody', {}, rows));
    grid.addEventListener('keydown', (e) => {
      const b = e.target.closest('.cl-day');
      if (!b) return;
      const map = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(b.dataset.day); return; }
      if (map[e.key]) { e.preventDefault(); moveFocus(shift(b.dataset.day, map[e.key])); } else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); moveFocus(shiftMonth(b.dataset.day, e.key === 'PageUp' ? -1 : 1)); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); const d = new Date(+b.dataset.day.slice(0, 4), +b.dataset.day.slice(5, 7) - 1, 1); moveFocus(e.key === 'Home' ? iso(d.getFullYear(), d.getMonth(), 1) : iso(d.getFullYear(), d.getMonth(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
    });
    cal.replaceChildren(head, node('p', { class: 'hint' }, t('clCalHelp')), grid,
      node('div', { class: 'row end' }, node('button', { type: 'button', class: 'btn text small', onclick: () => { openCalendar(false); $('#cl-cal-btn').focus(); } }, t('clCalDone'))));
  }
  $('#cl-cal-btn').addEventListener('click', () => openCalendar());
  dlg.addEventListener('cancel', (e) => {
    if (!$('#cl-cal').hidden) { e.preventDefault(); openCalendar(false); $('#cl-cal-btn').focus(); }
  });

  // ---------- copy and export ----------
  const exportOpts = () => ({ from: state.from, to: state.to, query: $('#cl-search').value.trim(), mode: rx.state.mode, lang: lang(), repository: DATA.repository });
  $('#cl-copy').addEventListener('click', async () => {
    const sel = window.getSelection();
    const inList = sel && !sel.isCollapsed && list.contains(sel.anchorNode) && list.contains(sel.focusNode);
    const text = inList ? (window.wording ? window.wording.selectionText(sel) : sel.toString()) : C.toText(state.view, exportOpts());
    try {
      await api.copyText(text);
      toast(inList ? t('clCopiedSel') : tf('clCopiedView', { n: state.view.count }));
    } catch (err) { toast(err.message, 'error'); }
  });
  for (const [id, format] of [['#cl-export-md', 'md'], ['#cl-export-txt', 'txt']]) {
    $(id).addEventListener('click', async () => {
      const text = format === 'md' ? C.toMarkdown(state.view, exportOpts()) : C.toText(state.view, exportOpts());
      try {
        const r = await api.exportChangelog({ text, format, count: state.view.count });
        if (r && !r.cancelled) toast(tf('clExported', { n: r.count, path: r.path }), 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  // ---------- open, language ----------
  let version = '';
  let codeName = null;
  function syncCodeName() {
    const link = $('#cl-codename-link');
    if (!codeName) { $('#cl-codename-text').textContent = t('cnNone'); link.hidden = true; return; }
    $('#cl-codename-text').textContent = tf('cnLabel', { name: dishName(codeName) });
    link.hidden = false; link.href = codeName.url; link.textContent = t('cnSee');
    link.setAttribute('aria-label', tf('cnSeeAria', { name: dishName(codeName) }));
  }
  $('#cl-codename-link').addEventListener('click', (e) => { e.preventDefault(); if (codeName) api.openExternal(codeName.url).catch((err) => toast(err.message, 'error')); });
  function sync() {
    syncCodeName();
    $('#cl-tile-help').textContent = tf('clSettingHelp', { v: version || '' });
    $('#cl-copy').title = t('clCopyHelp');
    const ex = C.formatDay('2026-12-07', LOCALE);
    for (const k of ['from', 'to']) $(`#cl-${k}`).placeholder = tf('clDatePh', { ex });
    if (!$('#cl-date-msg').classList.contains('bad')) $('#cl-date-msg').textContent = tf('clDateHint', { ex });
    if (dlg.open) { setMessage(); render(); }
  }
  function open() {
    if (!dlg.open) dlg.showModal();
    render();
    $('#cl-search').focus();
  }
  $('#cl-open').addEventListener('click', open);
  $('#cl-close').addEventListener('click', () => dlg.close());
  function loadCodeName() {
    if (!api.appCodeName) return Promise.resolve(null);
    return api.appCodeName().then((r) => { const v = r && typeof r === 'object' && 'value' in r ? r.value : r; codeName = v && v.en ? v : null; sync(); return codeName; }).catch(() => null);
  }
  loadCodeName();
  api.appVersion().then((r) => { version = r && typeof r === 'object' ? String(r.value || '') : String(r || ''); sync(); }).catch(() => sync());
  sync();
  window.changelogView = { open, sync, setRange, render, state, loadCodeName };
})();
