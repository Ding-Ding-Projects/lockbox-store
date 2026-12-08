'use strict';
// Visual layer behaviour: the sliding glow on the navigation rail, pointer tilt and spotlight on
// package cards, the Store hero with counted-up catalog figures, and stagger order for settings.
// Purely presentational: it reads app state and never changes it.
(() => {
  const root = document.documentElement;
  const still = () => root.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Rail glow follows the current view ----------
  const rail = document.querySelector('.rail');
  const glow = document.createElement('span');
  glow.className = 'rail-glow';
  glow.setAttribute('aria-hidden', 'true');
  rail.prepend(glow);
  rail.classList.add('has-glow');
  function placeGlow() {
    const cur = rail.querySelector('.rail-item[aria-current] .ico');
    if (!cur) { glow.classList.remove('on'); return; }
    const r = cur.getBoundingClientRect(); const rr = rail.getBoundingClientRect();
    // Works for the vertical rail and for the bottom bar on narrow windows.
    glow.style.top = '0px'; glow.style.left = '0px'; glow.style.marginLeft = '0px';
    glow.style.transform = `translate(${r.left - rr.left + r.width / 2 - 30}px, ${r.top - rr.top + r.height / 2 - 17}px)`;
    glow.classList.add('on');
  }
  new MutationObserver(placeGlow).observe(rail, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  addEventListener('resize', placeGlow);
  requestAnimationFrame(placeGlow);

  // ---------- Tilt and spotlight on package cards ----------
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest?.('.pkg');
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    card.style.setProperty('--mx', `${Math.round(x * 100)}%`);
    card.style.setProperty('--my', `${Math.round(y * 100)}%`);
    if (still()) return;
    card.style.setProperty('--rx', `${((0.5 - y) * 6).toFixed(2)}deg`);
    card.style.setProperty('--ry', `${((x - 0.5) * 8).toFixed(2)}deg`);
  });
  document.addEventListener('pointerout', (e) => {
    const card = e.target.closest?.('.pkg');
    if (card && !card.contains(e.relatedTarget)) { card.style.removeProperty('--rx'); card.style.removeProperty('--ry'); }
  });

  // ---------- Store hero ----------
  const svgNS = 'http://www.w3.org/2000/svg';
  function lockArt() {
    const s = document.createElementNS(svgNS, 'svg');
    s.setAttribute('viewBox', '0 0 132 140');
    s.setAttribute('aria-hidden', 'true');
    const add = (tag, attrs) => { const n = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); s.append(n); return n; };
    const defs = add('defs', {});
    const g = document.createElementNS(svgNS, 'linearGradient');
    g.id = 'vv-g'; g.setAttribute('x1', '0'); g.setAttribute('y1', '0'); g.setAttribute('x2', '1'); g.setAttribute('y2', '1');
    for (const [o, c] of [['0', 'hsl(var(--hue) 90% 62%)'], ['1', 'hsl(calc(var(--hue) + 110) 85% 58%)']]) { const st = document.createElementNS(svgNS, 'stop'); st.setAttribute('offset', o); st.style.stopColor = c; g.append(st); }
    defs.append(g);
    add('circle', { class: 'ring', cx: '66', cy: '74', r: '60', fill: 'none', stroke: 'url(#vv-g)', 'stroke-width': '2', 'stroke-dasharray': '6 10', opacity: '.7' });
    add('circle', { class: 'ring2', cx: '66', cy: '74', r: '48', fill: 'none', stroke: 'url(#vv-g)', 'stroke-width': '1.5', 'stroke-dasharray': '30 14', opacity: '.5' });
    add('path', { class: 'shackle', d: 'M48 64V50a18 18 0 0 1 36 0v14', fill: 'none', stroke: 'url(#vv-g)', 'stroke-width': '9', 'stroke-linecap': 'round' });
    add('rect', { x: '36', y: '62', width: '60', height: '46', rx: '12', fill: 'url(#vv-g)' });
    add('circle', { cx: '66', cy: '82', r: '6', fill: '#fff' });
    add('rect', { x: '63', y: '84', width: '6', height: '12', rx: '3', fill: '#fff' });
    [[18, 30], [112, 40], [104, 118], [22, 112]].forEach(([cx, cy], i) => { const p = add('circle', { class: 'spark', cx: String(cx), cy: String(cy), r: '3.5', fill: 'url(#vv-g)' }); p.style.setProperty('--i', String(i)); });
    return s;
  }
  const hero = document.createElement('section');
  hero.className = 'vv-hero';
  hero.setAttribute('aria-label', 'Catalog at a glance');
  const stats = document.createElement('div');
  stats.className = 'vv-stats';
  const art = document.createElement('div');
  art.className = 'vv-lock';
  art.append(lockArt());
  hero.append(stats, art);
  // The figures only describe the catalog, so they start folded away; the choice is remembered.
  window.Fold?.attach({ key: 'store-stats', anchor: hero, place: 'prepend', regions: () => [stats, art], what: 'foldStats', withText: true, startCollapsed: true });
  const STAT = [['apps', 'Apps'], ['installed', 'On this computer'], ['updates', 'Updates'], ['size', 'Catalog size']];
  const statEls = {};
  STAT.forEach(([key, label], i) => {
    const box = document.createElement('div');
    box.className = 'vv-stat';
    box.style.setProperty('--i', String(i));
    const b = document.createElement('b'); b.textContent = '0';
    const sp = document.createElement('span'); sp.textContent = label;
    box.append(b, sp);
    stats.append(box);
    statEls[key] = b;
  });
  const shown = {};
  function countTo(key, value, fmt = String) {
    const el = statEls[key];
    const from = shown[key] ?? 0;
    shown[key] = value;
    if (still() || from === value) { el.textContent = fmt(value); return; }
    const t0 = performance.now(); const dur = 900;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur); const e = 1 - (1 - k) ** 3;
      el.textContent = fmt(from + (value - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
  function refreshHero() {
    const body = document.getElementById('store-body');
    if (!body || body.hidden || typeof state === 'undefined' || !state.catalog) return;
    if (!hero.isConnected) body.prepend(hero);
    const pk = state.catalog.packages || [];
    const inst = state.installed?.packages || {};
    countTo('apps', pk.length, (v) => String(Math.round(v)));
    countTo('installed', pk.filter((p) => inst[p.id]).length, (v) => String(Math.round(v)));
    countTo('updates', Number(document.getElementById('upd-count')?.textContent || 0) || 0, (v) => String(Math.round(v)));
    countTo('size', pk.reduce((a, p) => a + (p.size || 0), 0), mb);
  }
  const list = document.getElementById('pkg-list');
  if (list) new MutationObserver(refreshHero).observe(list, { childList: true });
  new MutationObserver(refreshHero).observe(document.getElementById('store-body'), { attributes: true, attributeFilter: ['hidden'] });

  // ---------- Settings tiles: stagger order and an icon badge for each ----------
  const BADGE = { language: '文', funny: '☺', dialogEmoji: '✿', theme: '◐', apAccent: '✺', motion: '≋', sounds: '♪', autoUpdate: '⟳', csSetting: '⇡', remindSetting: '✧', keepFiles: '⧉', workFolder: '▤', foldersH: '⌂', dockerSignIn: '⇥', createH: '✚', lfsH: '⇄', savedSecrets: '⚿', reset: '↺', dnSetting: '✎', clSetting: 'ⓘ', pwSetting: '❝', scH: '◷', dsSetting: '❀' };
  document.querySelectorAll('.settings .setting').forEach((s, i) => {
    s.style.setProperty('--i', String(i));
    const key = s.querySelector('h3')?.dataset.i18n;
    const badge = document.createElement('span');
    badge.className = 'vv-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = BADGE[key] || s.dataset.badge || '•';
    badge.style.setProperty('--o', String((i * 37) % 160));
    s.prepend(badge);
  });

  window.vivid = { refreshHero, placeGlow };
})();
