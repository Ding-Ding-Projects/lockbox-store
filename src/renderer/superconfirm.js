'use strict';
/* global i18n */
// Super confirmation for destructive actions: an anchored panel beside the control that names the exact
// action and the data it affects, two keys that must both be turned, then a slider dragged all the way.
// Emergency exit and Escape cancel; focus always returns to the control that opened it.
(() => {
const t = (k) => i18n.t(k);
let open = null;

function make(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

// Places the panel next to the control, inside the window; on a narrow window it sits at the bottom.
function place(panel, anchor) {
  const narrow = window.innerWidth < 560;
  panel.classList.toggle('narrow', narrow);
  if (narrow || !anchor) { panel.style.left = ''; panel.style.top = ''; return; }
  const r = anchor.getBoundingClientRect();
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), window.innerWidth - w - 12);
  const below = r.bottom + 10;
  const top = below + h < window.innerHeight - 12 ? below : Math.max(12, r.top - h - 10);
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
}

// superConfirm({ anchor, action, items, verb }) resolves true only after both keys and the full slider.
function superConfirm({ anchor, action, items = [], details = '', verb }) {
  if (open) open.cancel();
  return new Promise((resolve) => {
    const keys = [false, false];
    let done = false;
    const keyBtn = (i) => make('button', { type: 'button', class: 'sc-key', 'aria-pressed': 'false', onclick: (e) => {
      keys[i] = !keys[i];
      e.currentTarget.setAttribute('aria-pressed', String(keys[i]));
      e.currentTarget.classList.toggle('on', keys[i]);
      update();
    } }, make('span', { class: 'sc-key-ico', 'aria-hidden': 'true' }), i18n.tf('scKey', { n: i + 1 }));
    const k1 = keyBtn(0);
    const k2 = keyBtn(1);
    const slider = make('input', { type: 'range', class: 'sc-slider', min: '0', max: '100', value: '0', step: '1', disabled: true, 'aria-label': t('scSlide') });
    const status = make('p', { class: 'sc-status', role: 'status', 'aria-live': 'polite' }, t('scTurnKeys'));
    const fill = make('div', { class: 'sc-fill', 'aria-hidden': 'true' });
    const exit = make('button', { type: 'button', class: 'btn tonal sc-exit' }, t('scExit'));
    const panel = make('div', { class: 'supercf', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'sc-title' },
      make('h3', { id: 'sc-title' }, make('span', { class: 'sc-warn', 'aria-hidden': 'true' }, '⚠'), action),
      items.length ? make('ul', { class: 'sc-items' }, items.slice(0, 6).map((x) => make('li', {}, x)), items.length > 6 ? make('li', {}, i18n.tf('scMore', { n: items.length - 6 })) : null) : null,
      details ? make('p', { class: 'sc-details' }, details) : null,
      make('p', { class: 'sc-note' }, window.voiceStyle ? window.voiceStyle(t('scCannotUndo'), 'warning') : t('scCannotUndo')),
      make('div', { class: 'sc-keys' }, k1, k2),
      make('div', { class: 'sc-track' }, fill, slider),
      make('div', { class: 'sc-row' }, status, exit));
    function update() {
      const both = keys[0] && keys[1];
      slider.disabled = !both;
      if (!both) { slider.value = '0'; move(); }
      status.textContent = both ? i18n.tf('scSlideTo', { verb }) : t('scTurnKeys');
      panel.classList.toggle('armed', both);
    }
    function move() {
      const v = Number(slider.value);
      fill.style.width = `${v}%`;
      panel.classList.toggle('moving', v > 0 && v < 100);
      panel.style.setProperty('--sc-shake', `${(v / 100) * 3}px`);
    }
    function finish(ok) {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onResize);
      open = null;
      const close = () => { panel.remove(); if (anchor && anchor.isConnected) anchor.focus(); resolve(ok); };
      if (ok) {
        panel.classList.add('complete');
        status.textContent = t('scDone');
        const still = document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
        setTimeout(close, still ? 150 : 700);
      } else close();
    }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } }
    function onResize() { place(panel, anchor); }
    slider.addEventListener('input', move);
    // Reaching the end confirms; letting go of the pointer before the end slides it back.
    slider.addEventListener('change', () => { if (keys[0] && keys[1] && Number(slider.value) >= 100) finish(true); });
    slider.addEventListener('pointerup', () => { if (!done && Number(slider.value) < 100) { slider.value = '0'; move(); } });
    exit.addEventListener('click', () => finish(false));
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onResize);
    document.body.append(panel);
    place(panel, anchor);
    open = { cancel: () => finish(false) };
    k1.focus();
  });
}
window.superConfirm = superConfirm;
})();
