'use strict';
// The dim sum surprise, window side. About one launch in ten, after a normal start (never the first
// run, an update start, an open dialog or School mode), a small card shows a dish from the public
// catalog for a few seconds. It never takes focus and never blocks anything. The Settings switch is a
// joke: turning it off slides it straight back on and says so; nothing is ever stored as off.
/* global i18n, api, state, toast */
(() => {
  const $ = (s) => document.querySelector(s);
  const t = (k) => i18n.t(k);
  const unwrap = (r) => (r && typeof r === 'object' && 'ok' in r ? (r.ok ? r.value : Promise.reject(new Error((r.error && r.error.message) || 'Failed'))) : r);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
  const SHOW_MS = 12000;
  let card = null; let timer = null;

  function close() {
    clearTimeout(timer);
    if (!card) return;
    const c = card; card = null;
    if (reduced()) c.remove(); else { c.classList.add('leaving'); setTimeout(() => c.remove(), 300); }
  }

  function show(r, { stay = false } = {}) {
    if (!r || !r.show || window.lockboxSchool?.on()) return;
    close();
    const lang = i18n.lang();
    const d = r.dish;
    const name = lang === 'yue' ? `${d.zh} · ${d.en}` : `${d.en} · ${d.zh}`;
    const alt = lang === 'yue' ? d.altYue : lang === 'both' ? `${d.altEn} · ${d.altYue}` : d.altEn;
    const eyebrow = window.voiceStyle ? window.voiceStyle(t('dsEyebrow'), 'info') : t('dsEyebrow');
    card = document.createElement('aside');
    card.className = 'dimsum';
    card.id = 'dimsum-card';
    card.setAttribute('role', 'status');
    card.setAttribute('aria-live', 'polite');
    if (r.image) { const img = new Image(); img.src = r.image; if (r.dish && r.dish.url) img.dataset.publicSrc = r.dish.url; img.alt = alt; img.className = 'dimsum-img'; img.width = 112; img.height = 112; card.append(img); }
    const body = document.createElement('div');
    body.className = 'dimsum-body';
    const e = document.createElement('p'); e.className = 'dimsum-eyebrow'; e.textContent = eyebrow;
    const n = document.createElement('p'); n.className = 'dimsum-name'; n.textContent = name;
    body.append(e, n);
    if (!r.image) { const m = document.createElement('p'); m.className = 'dimsum-note'; m.textContent = t('dsNoPhoto'); body.append(m); }
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'dimsum-x'; x.textContent = '×';
    x.setAttribute('aria-label', t('dismiss')); x.title = t('dismiss');
    x.addEventListener('click', close);
    card.append(body, x);
    // Hovering or focusing the card keeps it; leaving starts the timer again.
    card.addEventListener('mouseenter', () => clearTimeout(timer));
    card.addEventListener('focusin', () => clearTimeout(timer));
    card.addEventListener('mouseleave', () => { timer = setTimeout(close, 4000); });
    document.body.append(card);
    if (!stay) timer = setTimeout(close, SHOW_MS);
  }

  const busy = () => Boolean(document.querySelector('dialog[open]') || ($('#takeover') && !$('#takeover').hidden));
  async function launch() {
    // Wait until the settings and School mode are known, but never longer than ten seconds.
    const end = Date.now() + 10000;
    while (Date.now() < end && (!state.base || !Object.keys(state.base).length || window.lockboxSchool?.view().status === 'starting')) await new Promise((r) => setTimeout(r, 250));
    try {
      const r = await unwrap(await api.dimsum.launch({ onboarded: Boolean(state.settings.onboarded), school: Boolean(window.lockboxSchool?.on()), busy: busy() }));
      if (r.show && !busy()) show(r);
    } catch { /* the surprise is optional delight; a failure shows nothing */ }
  }

  // ---------- the switch that cannot be turned off ----------
  const sw = $('#s-dimsum');
  sw.checked = true;
  sw.addEventListener('change', () => {
    if (sw.checked) return;
    const back = () => { sw.checked = true; $('#ds-live').textContent = t('dsNiceTry'); };
    if (reduced()) back(); else setTimeout(back, 260); // let it slide off, then slide back on
    toast(t('dsNiceTry'), 'info');
  });
  document.addEventListener('lockbox:school', (e) => { if (e.detail.on) close(); });

  window.dimSum = { show, close, launch };
  setTimeout(launch, 1500);
})();
