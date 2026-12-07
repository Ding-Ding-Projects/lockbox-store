'use strict';
// App name: the person can rename the app they see. The main process records every
// rename and reset as its own commit in the app's local history before saving it.
/* global i18n, api, toast */
(() => {
  const $ = (s) => document.querySelector(s);
  const t = (k) => i18n.t(k);
  const tf = (k, v) => i18n.tf(k, v);
  const input = $('#dn-input');
  const msg = $('#dn-msg');
  let current = '';
  let history = [];

  const unwrap = (r) => (r && typeof r === 'object' && 'ok' in r ? (r.ok ? r.value : Promise.reject(new Error((r.error && r.error.message) || String(r.error || 'Failed')))) : r);
  const fmt = (iso) => { try { return new Intl.DateTimeFormat(navigator.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch { return iso; } };

  function renderHistory() {
    const list = $('#dn-list');
    if (!history.length) { list.replaceChildren(Object.assign(document.createElement('li'), { className: 'dn-empty', textContent: t('dnHistoryEmpty') })); return; }
    list.replaceChildren(...history.map((h) => {
      const li = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = h.name || tf('dnShippedNote', {});
      const when = document.createElement('span');
      when.className = 'dn-when';
      when.textContent = fmt(h.time);
      const id = document.createElement('code');
      id.className = 'dn-sha';
      id.textContent = h.sha.slice(0, 7);
      id.title = `${h.message} (${h.sha})`;
      li.append(name, when, id);
      return li;
    }));
  }

  function sync() {
    $('#dn-help').textContent = tf('dnHelp', {});
    input.setAttribute('aria-label', t('dnLabel'));
    input.placeholder = i18n.SHIPPED_NAME;
    $('#dn-save').textContent = t('dnSave');
    $('#dn-reset').textContent = tf('dnReset', {});
    $('#dn-reset').disabled = !current;
    $('#dn-hist-h').textContent = t('dnHistory');
    $('#dn-hist-help').textContent = t('dnHistoryHelp');
    renderHistory();
  }

  async function loadHistory() {
    try { history = await unwrap(await api.displayNameHistory()) || []; } catch { history = []; }
    renderHistory();
  }

  async function save(name) {
    const clean = String(name).replace(/\s+/g, ' ').trim();
    if (clean.length > 60) { msg.textContent = t('dnTooLong'); msg.classList.add('bad'); return; }
    msg.classList.remove('bad');
    try {
      const r = await unwrap(await api.setDisplayName(clean));
      if (r.unchanged) { msg.textContent = t('dnSame'); return; }
      current = r.name;
      i18n.setDisplayName(current);
      if (typeof applySettings === 'function' && state?.settings) applySettings();
      input.value = current;
      const text = current ? tf('dnSaved', { name: current }) : tf('dnResetDone', {});
      msg.textContent = text;
      toast(text, 'success');
      window.lockboxNameChanged?.(current);
      sync();
      await loadHistory();
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.add('bad');
      toast(err.message, 'error');
    }
  }

  $('#dn-save').addEventListener('click', () => save(input.value));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(input.value); } });
  $('#dn-reset').addEventListener('click', () => save(''));
  $('#dn-hist').addEventListener('toggle', () => { if ($('#dn-hist').open) loadHistory(); });

  api.getSettings().then((r) => {
    const st = r && r.value ? r.value.settings || r.value : r?.settings || {};
    current = st.displayName || '';
    input.value = current;
    if (current) i18n.setDisplayName(current);
    sync();
    loadHistory();
  }).catch(() => sync());
  window.displayNameView = { sync, save, loadHistory };
})();
