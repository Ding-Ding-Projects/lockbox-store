'use strict';
// Settings: schedules. Each schedule changes some settings for a time window (dates, times and
// weekdays), optionally only while a Home Assistant switch is on, or takes its settings from a JSON
// address. The main process decides what applies and sends the result here; saved settings are
// never changed by a schedule.
/* global i18n, api, toast, notify */
(() => {
  const $ = (s) => document.querySelector(s) || window.__hiddenStore?.querySelector(s) || null;
  const t = (k) => i18n.t(k);
  const tf = (k, v) => i18n.tf(k, v);
  const S = api.schedules;
  const unwrap = async (p) => { const r = await p; if (!r.ok) { const e = new Error(r.error.message); e.code = r.error.code; throw e; } return r.value; };
  const fmtTime = (iso) => { try { return new Intl.DateTimeFormat(navigator.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)); } catch { return iso; } };
  const FIELD_INPUT = { label: '#sc-label', startTime: '#sc-start-time', endTime: '#sc-end-time', startDate: '#sc-start-date', endDate: '#sc-end-date', days: '#sc-some-days', values: '#sc-v-language', url: '#sc-api-url', baseUrl: '#sc-ha-url', entity: '#sc-ha-entity' };
  let view = null;
  let editing = null; // rule id being edited, or null for a new one

  function srcKind() { return document.querySelector('input[name="sc-src"]:checked')?.value || 'local'; }
  function dayMode() { return document.querySelector('input[name="sc-daymode"]:checked')?.value || 'all'; }

  function summary(rule) {
    const days = rule.days === 'all' ? t('scEveryDay') : rule.days.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => t(`day${d}`)).join(' ');
    const dates = rule.startDate || rule.endDate ? ` · ${rule.startDate || '…'} – ${rule.endDate || '…'}` : '';
    const src = rule.source.kind === 'ha' ? ` · ${t('scSrcHa')}: ${rule.source.entity}` : rule.source.kind === 'api' ? ` · ${t('scSrcApi')}` : '';
    const whole = rule.startTime === rule.endTime ? t('scWholeDay') : `${rule.startTime}–${rule.endTime}`;
    return `${whole} · ${days}${dates}${src}`;
  }

  function statusLine(rule, info) {
    const parts = [];
    const active = view.active.includes(rule.id);
    if (!rule.enabled) parts.push(t('scStateOff'));
    else if (active) parts.push(t('scStateActive'));
    else if (info.open && rule.source.kind === 'ha') parts.push(info.status?.ok ? t('scStateSwitchOff') : t('scStateWaiting'));
    else if (info.open) parts.push(t('scStateWaiting'));
    else parts.push(t('scStateIdle'));
    if (info.status && !info.status.ok) parts.push(tf('scStateFailed', { reason: info.status.error }));
    if (rule.enabled && info.next) parts.push(tf(info.next.opens ? 'scNextOpens' : 'scNextCloses', { when: fmtTime(info.next.at) }));
    return parts.join(' · ');
  }

  function render() {
    if (!view) return;
    $('#sc-tz').textContent = tf('scTimeZone', { tz: view.timeZone });
    $('#sc-every').value = String(view.schedules.refreshMinutes);
    const names = view.active.map((id) => view.schedules.rules.find((r) => r.id === id)?.label).filter(Boolean);
    $('#sc-active').textContent = names.length ? tf('scActiveNow', { names: names.join(', ') }) : t('scNoneActive');
    $('#sc-active').classList.toggle('on', names.length > 0);
    const list = $('#sc-list');
    list.replaceChildren();
    const rules = view.schedules.rules;
    if (!rules.length) {
      const li = document.createElement('li'); li.className = 'sc-empty'; li.textContent = t('scEmpty'); list.append(li);
    }
    rules.forEach((rule, i) => {
      const info = view.rules.find((x) => x.id === rule.id) || {};
      const li = document.createElement('li');
      li.className = `sc-item${view.active.includes(rule.id) ? ' active' : ''}${rule.enabled ? '' : ' off'}`;
      li.dataset.id = rule.id;
      const sw = document.createElement('input');
      sw.type = 'checkbox'; sw.className = 'switch'; sw.checked = rule.enabled;
      sw.setAttribute('aria-label', tf('scToggleLabel', { name: rule.label }));
      sw.addEventListener('change', () => act(S.toggle(rule.id, sw.checked)));
      const text = document.createElement('div'); text.className = 'sc-text';
      const b = document.createElement('b'); b.textContent = rule.label;
      const sm = document.createElement('small'); sm.textContent = summary(rule);
      const st = document.createElement('small'); st.className = 'sch-status'; st.textContent = statusLine(rule, info);
      text.append(b, sm, st);
      const btn = (cls, label, icon, fn, disabled) => { const x = document.createElement('button'); x.type = 'button'; x.className = `btn icon ${cls}`; x.setAttribute('aria-label', `${label}: ${rule.label}`); x.title = label; x.textContent = icon; x.disabled = !!disabled; x.addEventListener('click', fn); return x; };
      const tools = document.createElement('div'); tools.className = 'sc-tools-row';
      tools.append(
        btn('sc-edit', t('scEdit'), '✎', () => openEditor(rule)),
        btn('sc-up', t('scUp'), '↑', () => act(S.move(rule.id, -1)), i === 0),
        btn('sc-down', t('scDown'), '↓', () => act(S.move(rule.id, 1)), i === rules.length - 1),
        btn('sc-remove danger text', t('scRemove'), '✕', (ev) => removeRule(rule, ev.currentTarget)),
      );
      li.append(sw, text, tools);
      list.append(li);
    });
    $('#sc-add').disabled = rules.length >= 50;
  }

  async function act(p) {
    try { view = await unwrap(p); render(); } catch (err) { toast(err.message, 'error'); await load(); }
  }

  async function load() {
    try { view = await unwrap(S.get()); render(); if (window.lockboxScheduleOverlay) window.lockboxScheduleOverlay(view.overlay); } catch (err) { $('#sc-active').textContent = err.message; }
  }

  async function removeRule(rule, anchor) {
    if (!await window.superConfirm({ anchor, action: tf('scRemoveConfirm', { name: rule.label }), items: [rule.label, summary(rule)], details: t('scRemoveDetails'), verb: t('scRemove') })) return;
    await act(S.remove(rule.id));
    toast(tf('scRemoved', { name: rule.label }), 'success');
  }

  // ---------- editor ----------
  function showSourceBoxes() {
    const k = srcKind();
    $('#sc-ha-box').hidden = k !== 'ha';
    $('#sc-api-box').hidden = k !== 'api';
    $('#sc-values').disabled = k === 'api';
    $('#sc-values').classList.toggle('muted', k === 'api');
  }
  function showDays() {
    const some = dayMode() === 'some';
    $('#sc-daylist').querySelectorAll('input').forEach((c) => { c.disabled = !some; });
    $('#sc-daylist').classList.toggle('muted', !some);
  }
  function tokenState() {
    const info = editing && view.rules.find((x) => x.id === editing);
    const saved = info && info.tokenSaved;
    $('#sc-ha-token-state').textContent = saved ? t('scTokenSaved') : t('scTokenNone');
    $('#sc-ha-forget').disabled = !saved;
  }

  function openEditor(rule) {
    editing = rule ? rule.id : null;
    const r = rule || { label: '', enabled: true, startTime: '21:00', endTime: '07:00', startDate: '', endDate: '', days: 'all', source: { kind: 'local' }, values: {} };
    $('#sc-dlg-h').textContent = rule ? tf('scDlgEdit', { name: rule.label }) : t('scDlgNew');
    $('#sc-label').value = r.label;
    $('#sc-enabled').checked = r.enabled;
    $('#sc-start-time').value = r.startTime; $('#sc-end-time').value = r.endTime;
    $('#sc-start-date').value = r.startDate || ''; $('#sc-end-date').value = r.endDate || '';
    $(r.days === 'all' ? '#sc-every-day' : '#sc-some-days').checked = true;
    for (let d = 0; d < 7; d++) $(`#sc-day-${d}`).checked = r.days !== 'all' && r.days.includes(d);
    $(`#sc-src-${r.source.kind}`).checked = true;
    $('#sc-ha-url').value = r.source.kind === 'ha' ? r.source.baseUrl : '';
    $('#sc-ha-entity').value = r.source.kind === 'ha' ? r.source.entity : '';
    $('#sc-ha-token').value = '';
    $('#sc-api-url').value = r.source.kind === 'api' ? r.source.url : '';
    const v = r.values || {};
    $('#sc-v-language').value = v.language || '';
    $('#sc-v-theme').value = v.theme || '';
    for (const k of ['motion', 'sounds', 'dialogEmoji']) $(`#sc-v-${k}`).value = typeof v[k] === 'boolean' ? (v[k] ? 'on' : 'off') : '';
    for (const k of ['funnyEn', 'funnyYue']) $(`#sc-v-${k}`).value = v[k] ? String(v[k]) : '';
    $('#sc-v-accent-on').checked = !!v.accent;
    $('#sc-v-accent').value = v.accent || '#7c4dff';
    $('#sc-v-accent').disabled = !v.accent;
    $('#sc-v-name').value = v.displayName || '';
    $('#sc-err').textContent = '';
    document.querySelectorAll('#sc-dlg [aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    showSourceBoxes(); showDays(); tokenState();
    $('#sc-dlg').showModal();
    $('#sc-label').focus();
  }

  function collect() {
    const kind = srcKind();
    const values = {};
    if ($('#sc-v-language').value) values.language = $('#sc-v-language').value;
    if ($('#sc-v-theme').value) values.theme = $('#sc-v-theme').value;
    for (const k of ['motion', 'sounds', 'dialogEmoji']) { const x = $(`#sc-v-${k}`).value; if (x) values[k] = x === 'on'; }
    for (const k of ['funnyEn', 'funnyYue']) { const x = $(`#sc-v-${k}`).value; if (x) values[k] = Number(x); }
    if ($('#sc-v-accent-on').checked) values.accent = $('#sc-v-accent').value;
    if ($('#sc-v-name').value.trim()) values.displayName = $('#sc-v-name').value.trim();
    const days = dayMode() === 'all' ? 'all' : [0, 1, 2, 3, 4, 5, 6].filter((d) => $(`#sc-day-${d}`).checked);
    const source = kind === 'ha' ? { kind, baseUrl: $('#sc-ha-url').value.trim(), entity: $('#sc-ha-entity').value.trim() }
      : kind === 'api' ? { kind, url: $('#sc-api-url').value.trim() } : { kind: 'local' };
    return { id: editing || undefined, label: $('#sc-label').value.trim(), enabled: $('#sc-enabled').checked, startTime: $('#sc-start-time').value, endTime: $('#sc-end-time').value, startDate: $('#sc-start-date').value, endDate: $('#sc-end-date').value, days, source, values };
  }

  async function saveRule() {
    $('#sc-err').textContent = '';
    document.querySelectorAll('#sc-dlg [aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    const rule = collect();
    const token = srcKind() === 'ha' ? $('#sc-ha-token').value : '';
    $('#sc-save').disabled = true;
    try {
      view = await unwrap(S.saveRule({ rule, token }));
      $('#sc-ha-token').value = '';
      $('#sc-dlg').close();
      render();
      toast(tf('scSaved', { name: rule.label }), 'success');
    } catch (err) {
      $('#sc-err').textContent = err.message;
      const sel = FIELD_INPUT[err.code];
      if (sel) { $(sel).setAttribute('aria-invalid', 'true'); $(sel).focus(); }
    } finally { $('#sc-save').disabled = false; }
  }

  document.querySelectorAll('input[name="sc-src"]').forEach((x) => x.addEventListener('change', showSourceBoxes));
  document.querySelectorAll('input[name="sc-daymode"]').forEach((x) => x.addEventListener('change', showDays));
  $('#sc-v-accent-on').addEventListener('change', () => { $('#sc-v-accent').disabled = !$('#sc-v-accent-on').checked; });
  $('#sc-add').addEventListener('click', () => openEditor(null));
  $('#sc-cancel').addEventListener('click', () => $('#sc-dlg').close());
  $('#sc-save').addEventListener('click', saveRule);
  $('#sc-dlg').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'radio') { e.preventDefault(); saveRule(); } });
  $('#sc-ha-forget').addEventListener('click', async () => {
    const base = $('#sc-ha-url').value.trim();
    try { view = await unwrap(S.forgetToken(base)); render(); toast(t('scTokenForgotten'), 'success'); } catch (err) { toast(err.message, 'error'); }
    const info = view.rules.find((x) => x.id === editing);
    if (info) info.tokenSaved = false;
    tokenState();
  });
  $('#sc-refresh').addEventListener('click', async () => {
    $('#sc-refresh').disabled = true;
    try { view = await unwrap(S.refresh()); render(); toast(t('scChecked'), 'success'); } catch (err) { toast(err.message, 'error'); } finally { $('#sc-refresh').disabled = false; }
  });
  $('#sc-every').addEventListener('change', () => act(S.refreshMinutes(Number($('#sc-every').value))));

  S.onOverlay((o) => { if (window.lockboxScheduleOverlay) window.lockboxScheduleOverlay(o.overlay); load(); });
  S.onFailed((list) => {
    for (const f of list) notify({ title: tf('scFailedTitle', { name: f.label }), body: f.error, kind: 'error', actions: [[t('scOpen'), () => { window.lockboxOpenSchedules ? window.lockboxOpenSchedules() : document.querySelector('#sc-tile')?.scrollIntoView({ block: 'center' }); }]] });
    load();
  });
  // Status lines name the next change; keep them current.
  setInterval(() => { if (document.visibilityState === 'visible' && view) load(); }, 60000);
  document.addEventListener('lockbox:language', render);
  load();
  window.lockboxSchedules = { load, openEditor };
})();
