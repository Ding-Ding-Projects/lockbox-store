'use strict';
// Appearance: an accent colour from presets, an infinite picker, or an animated rainbow.
// Every colour token is derived from one hue and saturation, so the whole app follows the accent.
(() => {
  const PRESETS = ['#2f5fb3', '#1b6b52', '#8a4b0f', '#6b3fa0', '#b3261e', '#006874', '#7d5260', '#4a6400'];
  const A = window.Accent;
  const { DEFAULT, hexToHsl, hsvToHex, hexToHsv } = A;
  const norm = A.clean;
  const root = document.documentElement;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+n) ? +n : lo));

  // Applies the accent to the root element. The rainbow is a CSS animation of --hue, so motion settings still win.
  function apply(a) {
    const v = norm(a);
    const { h, s } = hexToHsl(v.color);
    root.dataset.accent = v.mode === 'rainbow' ? 'rainbow' : 'on';
    root.style.setProperty('--hue', String(Math.round(h)));
    root.style.setProperty('--h0', String(Math.round(h)));
    root.style.setProperty('--sat', String(Math.round(v.mode === 'rainbow' ? v.sat : Math.max(28, Math.min(s, 90)))));
    root.style.setProperty('--lo', String(v.mode === 'rainbow' ? v.light : 0));
    const span = A.rainbowSpan(v);
    root.style.setProperty('--hfrom', String(span.from));
    root.style.setProperty('--hto', String(span.to));
    root.style.setProperty('--lap', String(v.lap));
    root.style.setProperty('--dir', v.dir);
    root.dataset.rainbowSteps = v.stepped ? 'on' : 'off';
    return v;
  }

  // ---------- the settings control ----------
  let cur = norm();
  let hist = [];
  let histOpen = false;
  let histBox;
  let saveTimer;
  // Local edits win over settings replies that were sent before them.
  let inFlight = 0;
  // Sends a change; when the last one in flight returns, History is refreshed from what was saved.
  const sendPatch = (patch) => {
    inFlight += 1;
    return Promise.resolve(window.lockboxSetSetting?.(patch)).then((saved) => {
      if (inFlight === 1 && saved) { hist = A.cleanHistory(saved.appearanceHistory); renderHistory(); }
    }).finally(() => { inFlight -= 1; });
  };
  const send = () => sendPatch({ appearance: cur });
  let timerPending = false;
  const cancelTimer = () => { clearTimeout(saveTimer); if (timerPending) { timerPending = false; inFlight -= 1; } };
  const save = (patch) => { cancelTimer(); cur = norm({ ...cur, ...patch }); apply(cur); render(); return send(); };
  const saveSoon = (patch) => { cur = norm({ ...cur, ...patch }); apply(cur); syncLive(); cancelTimer(); timerPending = true; inFlight += 1; saveTimer = setTimeout(() => { timerPending = false; inFlight -= 1; send(); }, 250); };

  function seg(opts, value, on, label) {
    return el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
      opts.map(([v, text]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'sel' : '', onclick: () => on(v) }, text)));
  }
  function range(label, min, max, step, value, unit, on) {
    const out = el('output', {}, `${value}${unit}`);
    const r = el('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
    r.value = String(value);
    r.addEventListener('input', () => { out.textContent = `${r.value}${unit}`; on(Number(r.value)); });
    return el('label', { class: 'ap-range' }, el('span', {}, label), r, out);
  }

  let field; let fieldDot; let hueIn; let hexIn; let liveSwatch;
  function picker() {
    const hsv = hexToHsv(cur.color);
    field = el('div', { class: 'ap-field', role: 'slider', tabindex: '0', 'aria-label': t('apField'), 'aria-valuetext': cur.color });
    fieldDot = el('span', { class: 'ap-dot', 'aria-hidden': 'true' });
    field.append(fieldDot);
    hueIn = el('input', { type: 'range', min: '0', max: '359', step: '1', class: 'ap-hue', 'aria-label': t('apHue') });
    hueIn.value = String(Math.round(hsv.h));
    hexIn = el('input', { class: 'ap-hex mono', maxlength: '7', spellcheck: 'false', 'aria-label': t('apHex') });
    hexIn.value = cur.color;
    let st = { ...hsv };
    const commitColor = () => { const hex = hsvToHex(st.h, st.s, st.v); hexIn.value = hex; saveSoon({ mode: 'custom', color: hex }); place(); };
    const place = () => {
      field.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${st.h} 100% 50%))`;
      fieldDot.style.left = `${st.s * 100}%`; fieldDot.style.top = `${(1 - st.v) * 100}%`;
      fieldDot.style.background = hsvToHex(st.h, st.s, st.v);
      field.setAttribute('aria-valuetext', hexIn.value);
    };
    const fromPointer = (e) => { const r = field.getBoundingClientRect(); st.s = clamp((e.clientX - r.left) / r.width, 0, 1); st.v = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); commitColor(); };
    field.addEventListener('pointerdown', (e) => { field.setPointerCapture(e.pointerId); fromPointer(e); });
    field.addEventListener('pointermove', (e) => { if (field.hasPointerCapture(e.pointerId)) fromPointer(e); });
    field.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.02;
      const moves = { ArrowLeft: ['s', -step], ArrowRight: ['s', step], ArrowUp: ['v', step], ArrowDown: ['v', -step] };
      if (!moves[e.key]) return;
      e.preventDefault(); const [k, d] = moves[e.key]; st[k] = clamp(st[k] + d, 0, 1); commitColor();
    });
    hueIn.addEventListener('input', () => { st.h = Number(hueIn.value); commitColor(); });
    hexIn.addEventListener('change', () => {
      const v = hexIn.value.trim().replace(/^([0-9a-f]{6})$/i, '#$1');
      if (!/^#[0-9a-f]{6}$/i.test(v)) { hexIn.value = cur.color; toast(t('apBadHex'), 'error'); return; }
      st = hexToHsv(v.toLowerCase()); hueIn.value = String(Math.round(st.h)); hexIn.value = v.toLowerCase(); saveSoon({ mode: 'custom', color: v.toLowerCase() }); place();
    });
    queueMicrotask(place);
    return el('div', { class: 'ap-picker' }, field, el('div', { class: 'ap-picker-side' }, hueIn,
      el('label', { class: 'ap-hexrow' }, el('span', {}, 'Hex'), hexIn)));
  }

  let strip;
  function paintStrip() { if (strip) strip.style.background = `linear-gradient(to right, ${A.stripStops(cur, 9).join(', ')})`; }
  function rainbowPanel() {
    strip = el('div', { class: 'ap-strip', 'aria-hidden': 'true' });
    queueMicrotask(paintStrip);
    return el('div', { class: 'ap-rainbow' },
      strip,
      range(t('apLap'), 2, 60, 1, cur.lap, ' s', (v) => saveSoon({ lap: v })),
      el('div', { class: 'ap-row' }, el('span', {}, t('apDir')), seg([['normal', t('apForward')], ['reverse', t('apBackward')], ['alternate', t('apBounce')]], cur.dir, (v) => save({ dir: v }), t('apDir'))),
      el('div', { class: 'ap-row' }, el('span', {}, t('apColours')), seg([['full', t('apFull')], ['warm', t('apWarm')], ['cool', t('apCool')], ['custom', t('apChoose')]], cur.range, (v) => save({ range: v }), t('apColours'))),
      cur.range === 'custom' ? range(t('apFrom'), 0, 360, 1, cur.from, '°', (v) => saveSoon({ from: v })) : null,
      cur.range === 'custom' ? range(t('apTo'), 0, 360, 1, cur.to, '°', (v) => saveSoon({ to: v })) : null,
      range(t('apSat'), 20, 100, 1, cur.sat, '%', (v) => saveSoon({ sat: v })),
      range(t('apLight'), -15, 15, 1, cur.light, '', (v) => saveSoon({ light: v })),
      el('div', { class: 'ap-row' }, el('span', {}, t('apFlow')), seg([[false, t('apSmooth')], [true, t('apStepped')]], cur.stepped, (v) => save({ stepped: v }), t('apFlow'))),
      el('p', { class: 'hint' }, t('apRainbowNote')),
      el('button', { type: 'button', class: 'btn text', onclick: () => { const { mode, color } = cur; save({ ...DEFAULT, mode, color }); } }, t('apResetRainbow')));
  }

  // History: every earlier look, newest first, each one restorable.
  const when = (iso) => new Date(iso).toLocaleString('en-GB', { hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  function describe(a) {
    if (a.mode === 'rainbow') {
      const colours = { full: t('apFull'), warm: t('apWarm'), cool: t('apCool'), custom: `${a.from}°–${a.to}°` }[a.range];
      return `${t('apRainbow')} · ${colours} · ${a.lap} s`;
    }
    return `${a.mode === 'custom' ? t('apCustom') : t('apPresets')} · ${a.color}`;
  }
  function restore(a) {
    cancelTimer(); cur = norm(a); apply(cur); render();
    return sendPatch({ appearance: cur, appearanceRestore: true });
  }
  function historyPanel() {
    const list = el('ol', { class: 'ap-hist' }, hist.map((e) => {
      const sw = el('span', { class: 'ap-hist-sw', 'aria-hidden': 'true' });
      sw.style.background = e.before.mode === 'rainbow' ? `linear-gradient(to right, ${A.stripStops(e.before, 5).join(', ')})` : e.before.color;
      const label = describe(e.before);
      return el('li', {}, sw, el('span', { class: 'ap-hist-text' }, el('span', {}, label), el('time', { datetime: e.at }, when(e.at))),
        el('button', { type: 'button', class: 'btn text', 'aria-label': `${t('apRestore')}: ${label}`, onclick: () => restore(e.before) }, t('apRestore')));
    }));
    const clear = el('button', { type: 'button', class: 'btn text', onclick: async (ev) => {
      if (!await window.superConfirm({ anchor: ev.currentTarget, action: t('apClearAction'), items: [i18n.tf('apClearItems', { n: hist.length })], verb: t('apClearVerb') })) return;
      hist = []; render(); sendPatch({ appearanceHistory: [] });
    } }, t('apClearHistory'));
    histBox = el('details', { class: 'ap-history', open: histOpen, ontoggle: (ev) => { histOpen = ev.currentTarget.open; } },
      el('summary', {}, `${t('apHistory')} (${hist.length})`),
      hist.length ? list : el('p', { class: 'hint' }, t('apNoHistory')),
      el('p', { class: 'hint' }, t('apHistoryHelp')),
      hist.length ? clear : null);
    return histBox;
  }
  // Refreshes only History, so a focused control elsewhere in the panel is left alone.
  function renderHistory() { if (histBox?.isConnected && !histBox.contains(document.activeElement)) histBox.replaceWith(historyPanel()); }

  function syncLive() { paintStrip(); if (liveSwatch) liveSwatch.title = cur.mode === 'rainbow' ? t('apRainbow') : cur.color; }

  function render() {
    const box = document.getElementById('s-accent');
    if (!box) return;
    const swatches = el('div', { class: 'ap-swatches', role: 'radiogroup', 'aria-label': t('apAccent') },
      PRESETS.map((hex) => {
        const on = cur.mode !== 'rainbow' && cur.color === hex;
        const b = el('button', { type: 'button', role: 'radio', class: `ap-sw${on ? ' sel' : ''}`, 'aria-checked': String(on), 'aria-label': hex, onclick: () => save({ mode: 'preset', color: hex }) });
        b.style.background = hex;
        return b;
      }),
      el('button', { type: 'button', role: 'radio', class: `ap-sw ap-sw-rainbow${cur.mode === 'rainbow' ? ' sel' : ''}`, 'aria-checked': String(cur.mode === 'rainbow'), 'aria-label': t('apRainbow'), title: t('apRainbow'), onclick: () => save({ mode: 'rainbow' }) }));
    liveSwatch = el('span', { class: 'ap-live', 'aria-hidden': 'true' });
    box.replaceChildren(...[
      el('div', { class: 'ap-head' }, swatches, liveSwatch),
      seg([['preset', t('apPresets')], ['custom', t('apCustom')], ['rainbow', t('apRainbow')]], cur.mode, (v) => save({ mode: v }), t('apAccent')),
      cur.mode === 'custom' ? picker() : null,
      cur.mode === 'rainbow' ? rainbowPanel() : null,
      historyPanel()].filter(Boolean));
    syncLive();
  }

  window.appearance = {
    apply, norm, PRESETS, DEFAULT,
    sync(a, h) { if (inFlight > 0) return; cur = norm(a); hist = A.cleanHistory(h); apply(cur); if (!document.getElementById('s-accent')?.contains(document.activeElement)) render(); else renderHistory(); },
  };
  apply(DEFAULT);
})();
