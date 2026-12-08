'use strict';
// Settings → Personal wording, and dropping a wording file anywhere on the window.
// The file is read here, checked in full by the main process and only then applied. A refused
// file changes nothing. Nothing of the file is shown except the headline it gives itself.
(function () {
  const pick = $('#pw-pick');
  const file = $('#pw-file');
  const clear = $('#pw-clear');
  const status = $('#pw-status');
  const live = $('#pw-live');
  const layer = $('#pw-celebrate');
  let current = { loaded: false };
  let lastMessage = null; // { key, vars } or { text } for a refusal

  const unwrap = (r) => (r && typeof r === 'object' && 'ok' in r ? (r.ok ? r.value : Promise.reject(new Error((r.error && r.error.message) || String(r.error || 'Failed')))) : r);

  function sync() {
    pick.textContent = current.loaded ? t('pwReplace') : t('pwPick');
    clear.textContent = t('pwClear');
    clear.disabled = !current.loaded;
    status.classList.toggle('bad', !!(lastMessage && lastMessage.bad));
    if (lastMessage && lastMessage.text) status.textContent = lastMessage.text;
    else if (lastMessage && lastMessage.key) status.textContent = tf(lastMessage.key, lastMessage.vars || {});
    else status.textContent = current.loaded ? tf('pwLoaded', { n: current.count }) : t('pwNone');
  }

  let audio;
  async function sound(name) {
    if (!state.settings || !state.settings.sounds) return;
    try {
      const b64 = await unwrap(await api.systemSound(name));
      if (!b64) { if (typeof beep === 'function') beep(name === 'applied'); return; }
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      audio = audio || new AudioContext();
      const buf = await audio.decodeAudioData(bytes.buffer);
      const src = audio.createBufferSource();
      src.buffer = buf;
      src.connect(audio.destination);
      src.start();
    } catch { /* a sound that cannot play never changes the result */ }
  }

  let hideTimer = 0;
  function celebrate(headline) {
    const text = headline || t('pwApplied');
    $('#pw-celebrate-head').textContent = text;
    live.textContent = text;
    clearTimeout(hideTimer);
    layer.hidden = false;
    layer.classList.remove('out');
    layer.classList.remove('in');
    void layer.offsetWidth;
    layer.classList.add('in');
    hideTimer = setTimeout(() => {
      layer.classList.add('out');
      hideTimer = setTimeout(() => { layer.hidden = true; layer.classList.remove('in', 'out'); }, 700);
    }, 3600);
  }

  async function importText(text, how) {
    try {
      const r = await unwrap(await api.vocabularyImport(text));
      current = r;
      lastMessage = null;
      window.wording.setEntries(r.entries);
      sync();
      toast(tf('pwLoaded', { n: r.count }), 'success');
      celebrate(r.headline);
      sound('applied');
      return true;
    } catch (err) {
      lastMessage = { text: tf('pwRefused', { reason: err.message }), bad: true };
      sync();
      toast(lastMessage.text, 'error');
      sound('refused');
      return false;
    } finally {
      if (how === 'picker') file.value = '';
    }
  }
  async function readFile(f) {
    if (f.size > window.Vocabulary.LIMITS.bytes) return importText('x'.repeat(window.Vocabulary.LIMITS.bytes + 1), 'drop');
    return importText(await f.text(), 'drop');
  }

  pick.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    if (f.size > window.Vocabulary.LIMITS.bytes) { await importText('x'.repeat(window.Vocabulary.LIMITS.bytes + 1), 'picker'); return; }
    await importText(await f.text(), 'picker');
  });
  clear.addEventListener('click', async () => {
    try {
      current = await unwrap(await api.vocabularyClear());
      window.wording.setEntries(null);
      lastMessage = { key: 'pwCleared' };
      sync();
      toast(t('pwCleared'), 'success');
    } catch (err) { toast(err.message, 'error'); }
  });

  // Drop a wording file anywhere on the window. Places with their own drop (a folder box, a
  // block list) handle their drops first; only drops nobody else took arrive here.
  const isJsonFile = (f) => f && (/\.json$/i.test(f.name) || f.type === 'application/json');
  window.addEventListener('dragover', (e) => {
    if (window.lockboxSchool?.on() || e.defaultPrevented || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('drop', async (e) => {
    // While School mode is on personal wording is not part of the app, so a dropped file is ignored.
    if (window.lockboxSchool?.on() || e.defaultPrevented || !e.dataTransfer) return;
    const files = [...(e.dataTransfer.files || [])];
    if (!files.length) return;
    e.preventDefault();
    if (files.length !== 1 || !isJsonFile(files[0])) {
      lastMessage = { text: tf('pwRefused', { reason: t('pwOnlyJson') }), bad: true };
      sync();
      toast(lastMessage.text, 'error');
      sound('refused');
      return;
    }
    await readFile(files[0]);
  });

  async function load() {
    try {
      current = await unwrap(await api.vocabularyGet());
      if (current.loaded && !window.lockboxSchool?.on()) window.wording.setEntries(current.entries);
      if (current.cleared) { lastMessage = { key: 'pwCorrupt', bad: true }; toast(t('pwCorrupt'), 'error'); }
    } catch { current = { loaded: false }; }
    sync();
  }

  window.personalWording = { sync, load, importText, state: () => current };
  load();
})();
