'use strict';
// Appearance: an accent colour from presets, an infinite picker, or an animated rainbow.
// Every colour token is derived from one hue and saturation, so the whole app follows the accent.
(() => {
  const PRESETS = ['#2f5fb3', '#1b6b52', '#8a4b0f', '#6b3fa0', '#b3261e', '#006874', '#7d5260', '#4a6400'];
  const DEFAULT = { mode: 'preset', color: '#2f5fb3', lap: 8, dir: 'normal', sat: 70, light: 0, stepped: false };
  const root = document.documentElement;

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+n) ? +n : lo));
  function norm(a) {
    const v = { ...DEFAULT, ...(a && typeof a === 'object' ? a : {}) };
    return {
      mode: ['preset', 'custom', 'rainbow'].includes(v.mode) ? v.mode : 'preset',
      color: /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : DEFAULT.color,
      lap: clamp(v.lap, 2, 60), dir: v.dir === 'reverse' ? 'reverse' : 'normal',
      sat: clamp(v.sat, 20, 100), light: clamp(v.light, -15, 15), stepped: Boolean(v.stepped),
    };
  }
  function hexToHsl(hex) {
    const n = parseInt(hex.slice(1), 16); const r = (n >> 16) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
    const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2; const d = max - min;
    let h = 0; let s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    return { h, s: s * 100, l: l * 100 };
  }
  function hsvToHex(h, s, v) {
    const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
  }
  function hexToHsv(hex) {
    const n = parseInt(hex.slice(1), 16); const r = (n >> 16) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
    const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
    return { h: hexToHsl(hex).h, s: max ? d / max : 0, v: max };
  }

  // Applies the accent to the root element. The rainbow is a CSS animation of --hue, so motion settings still win.
  function apply(a) {
    const v = norm(a);
    const { h, s } = hexToHsl(v.color);
    root.dataset.accent = v.mode === 'rainbow' ? 'rainbow' : 'on';
    root.style.setProperty('--hue', String(Math.round(h)));
    root.style.setProperty('--h0', String(Math.round(h)));
    root.style.setProperty('--sat', String(Math.round(v.mode === 'rainbow' ? v.sat : Math.max(28, Math.min(s, 90)))));
    root.style.setProperty('--lo', String(v.mode === 'rainbow' ? v.light : 0));
    root.style.setProperty('--lap', String(v.lap));
    root.style.setProperty('--dir', v.dir);
    root.dataset.rainbowSteps = v.stepped ? 'on' : 'off';
    return v;
  }

  // ---------- the settings control ----------
  let cur = norm();
  let saveTimer;
  // Local edits win over settings replies that were sent before them.
  let inFlight = 0;
  const send = () => { inFlight += 1; return Promise.resolve(window.lockboxSetSetting?.({ appearance: cur })).finally(() => { inFlight -= 1; }); };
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

  function rainbowPanel() {
    return el('div', { class: 'ap-rainbow' },
      el('div', { class: 'ap-strip', 'aria-hidden': 'true' }),
      range(t('apLap'), 2, 60, 1, cur.lap, ' s', (v) => saveSoon({ lap: v })),
      el('div', { class: 'ap-row' }, el('span', {}, t('apDir')), seg([['normal', t('apForward')], ['reverse', t('apBackward')]], cur.dir, (v) => save({ dir: v }), t('apDir'))),
      range(t('apSat'), 20, 100, 1, cur.sat, '%', (v) => saveSoon({ sat: v })),
      range(t('apLight'), -15, 15, 1, cur.light, '', (v) => saveSoon({ light: v })),
      el('div', { class: 'ap-row' }, el('span', {}, t('apFlow')), seg([[false, t('apSmooth')], [true, t('apStepped')]], cur.stepped, (v) => save({ stepped: v }), t('apFlow'))),
      el('p', { class: 'hint' }, t('apRainbowNote')),
      el('button', { type: 'button', class: 'btn text', onclick: () => save({ lap: DEFAULT.lap, dir: DEFAULT.dir, sat: DEFAULT.sat, light: DEFAULT.light, stepped: DEFAULT.stepped }) }, t('apResetRainbow')));
  }

  function syncLive() { if (liveSwatch) liveSwatch.title = cur.mode === 'rainbow' ? t('apRainbow') : cur.color; }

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
      cur.mode === 'rainbow' ? rainbowPanel() : null].filter(Boolean));
    syncLive();
  }

  window.appearance = {
    apply, norm, PRESETS, DEFAULT, hexToHsl, hsvToHex,
    sync(a) { if (inFlight > 0) return; cur = norm(a); apply(cur); if (!document.getElementById('s-accent')?.contains(document.activeElement)) render(); },
  };
  apply(DEFAULT);
})();
