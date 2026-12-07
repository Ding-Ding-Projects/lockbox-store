'use strict';
/* global RegexBuilder, Shortcuts, i18n */
// Right-click menus for every element. Each menu is built for the element under
// the pointer (or the focused element, with Shift+F10 or the Menu key, or a long
// press on touch). Every menu opens with a filter field and its own regex
// builder. Rows that stand for a setting carry the live control for it and
// change the real setting without closing the menu. Shortcuts shown beside a
// row come from the shortcut table, so they are the ones that work here.
//
// Item shapes:
//   { label, run, shortcut, danger, disabled, reason }
//   { label, toggle: { get, set } }
//   { label, choice: { options: [[value, label]], get, set } }
//   { label, range: { min, max, step, get, set, format } }
//   { section: 'Heading' }
(() => {
const t = (k) => i18n.t(k);
const tf = (k, v) => i18n.tf(k, v);
const providers = [];
let menu = null;

function make(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

// Providers add rows for the element; later providers add more general rows.
function addProvider(fn) { providers.push(fn); }
function itemsFor(target) {
  const groups = [];
  for (const p of providers) {
    let rows = [];
    try { rows = p(target) || []; } catch (err) { rows = []; console.error(err); }
    if (rows.length) groups.push(rows);
  }
  return groups;
}

function close(restore = true) {
  if (!menu) return;
  const { root, opener, onDoc } = menu;
  document.removeEventListener('pointerdown', onDoc, true);
  window.removeEventListener('resize', menu.onResize);
  root.remove();
  menu = null;
  if (restore && opener && opener.isConnected && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
}

function controlFor(it, redraw) {
  if (it.toggle) {
    const on = Boolean(it.toggle.get());
    return make('button', { type: 'button', class: `cm-switch${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(on), 'aria-label': it.label, tabindex: '-1',
      onclick: async (e) => { e.stopPropagation(); await it.toggle.set(!it.toggle.get()); redraw(); } }, make('span'));
  }
  if (it.choice) {
    const cur = it.choice.get();
    return make('div', { class: 'cm-seg', role: 'radiogroup', 'aria-label': it.label },
      it.choice.options.map(([v, l]) => make('button', { type: 'button', role: 'radio', 'aria-checked': String(v === cur), class: v === cur ? 'on' : null, tabindex: '-1',
        onclick: async (e) => { e.stopPropagation(); await it.choice.set(v); redraw(); } }, l)));
  }
  if (it.range) {
    const r = it.range;
    const v = r.get();
    const input = make('input', { type: 'range', min: r.min, max: r.max, step: r.step || 1, value: v, 'aria-label': it.label, tabindex: '-1',
      oninput: (e) => { out.textContent = r.format ? r.format(Number(e.target.value)) : e.target.value; },
      onchange: async (e) => { await r.set(Number(e.target.value)); redraw(); } });
    const out = make('output', {}, r.format ? r.format(v) : String(v));
    return make('div', { class: 'cm-range' }, input, out);
  }
  return null;
}

function rowsOf() { return menu ? [...menu.list.querySelectorAll('.cm-row:not([hidden])')] : []; }
function focusRow(i) {
  const rows = rowsOf();
  if (!rows.length) return;
  const n = (i + rows.length) % rows.length;
  rows.forEach((r, k) => r.setAttribute('tabindex', k === n ? '0' : '-1'));
  rows[n].focus();
  menu.index = n;
}

function render() {
  const { list, groups, rx, status } = menu;
  const m = rx.matcher();
  list.replaceChildren();
  let shown = 0;
  const redraw = () => { if (menu) { menu.groups = itemsFor(menu.target); render(); } };
  groups.forEach((rows, gi) => {
    let groupShown = 0;
    const frag = [];
    for (const it of rows) {
      if (it.section) { frag.push(make('li', { class: 'cm-section', role: 'presentation' }, it.section)); continue; }
      const keys = it.shortcut ? Shortcuts.label(it.shortcut, { target: menu.target }) : '';
      const match = m(it.label);
      const ctl = controlFor(it, redraw);
      const kind = it.toggle ? 'switch' : it.choice ? 'choice' : it.range ? 'range' : 'cmd';
      const row = make('li', {
        class: `cm-row kind-${kind}${it.danger ? ' danger' : ''}${it.disabled ? ' disabled' : ''}`,
        role: kind === 'cmd' ? 'menuitem' : 'none', tabindex: '-1',
        'aria-disabled': it.disabled ? 'true' : null,
        'aria-keyshortcuts': keys || null,
        hidden: match ? null : true,
        onclick: (e) => {
          if (kind === 'switch' && !e.target.closest('.cm-switch')) { Promise.resolve(it.toggle.set(!it.toggle.get())).then(redraw); return; }
          if (kind === 'cmd' && !it.disabled) { const tg = menu ? menu.target : null; close(false); it.run(tg); }
        },
      },
      make('span', { class: 'cm-label' }, it.label, it.disabled && it.reason ? make('small', { class: 'cm-reason' }, it.reason) : null),
      ctl,
      keys ? make('kbd', { class: 'cm-keys', 'aria-hidden': 'true' }, keys) : null);
      row._item = it;
      if (match) { shown += 1; groupShown += 1; }
      frag.push(row);
    }
    if (groupShown) {
      if (list.children.length) list.append(make('li', { class: 'cm-sep', role: 'separator' }));
      list.append(...frag.filter((n) => !n.classList.contains('cm-section') || groupShown));
    }
  });
  if (!shown) list.append(make('li', { class: 'cm-empty', role: 'presentation' }, t('cmNoMatch')));
  status.textContent = tf('cmCount', { n: shown });
}

function place(root, x, y) {
  root.style.left = '0px'; root.style.top = '0px';
  const w = root.offsetWidth; const h = root.offsetHeight;
  const left = Math.max(8, Math.min(x, window.innerWidth - w - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - h - 8));
  root.style.left = `${Math.round(left)}px`;
  root.style.top = `${Math.round(top)}px`;
}

function open(target, x, y, opener) {
  close(false);
  const groups = itemsFor(target);
  if (!groups.length) return null;
  const input = make('input', { type: 'search', class: 'cm-filter', placeholder: t('cmFilter'), 'aria-label': t('cmFilter') });
  const rxBtn = make('button', { type: 'button', class: 'icon-btn cm-rx-btn', 'aria-expanded': 'false', title: t('cmRegex'), 'aria-label': t('cmRegex') }, '.*');
  const panel = make('div', { class: 'regex-panel cm-rx', id: `cm-rx-${Date.now().toString(36)}`, hidden: true });
  rxBtn.setAttribute('aria-controls', panel.id);
  const list = make('ul', { class: 'cm-list', role: 'menu', 'aria-label': t('cmMenu') });
  const status = make('p', { class: 'sr-only cm-status', role: 'status', 'aria-live': 'polite' });
  const root = make('div', { class: 'cmenu', role: 'dialog', 'aria-label': t('cmMenu') },
    make('div', { class: 'cm-head' }, make('div', { class: 'search-wrap' }, input, rxBtn)), panel, list, status);
  document.body.append(root);
  const rx = new RegexBuilder(panel, rxBtn, input, () => { render(); place(root, menu.x, menu.y); });
  const onDoc = (e) => { if (menu && !root.contains(e.target)) close(false); };
  const onResize = () => { if (menu) place(root, menu.x, menu.y); };
  menu = { root, list, groups, rx, status, input, target, opener: opener || target, x, y, onDoc, onResize, index: -1 };
  render();
  place(root, x, y);
  document.addEventListener('pointerdown', onDoc, true);
  window.addEventListener('resize', onResize);
  root.addEventListener('keydown', onKey);
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  input.focus();
  return root;
}

function onKey(e) {
  if (!menu) return;
  const inFilter = e.target === menu.input;
  const inRx = menu.root.querySelector('.cm-rx').contains(e.target);
  const row = e.target.closest && e.target.closest('.cm-row');
  if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation();
    if (menu.input.value) { menu.input.value = ''; menu.input.dispatchEvent(new Event('input')); menu.input.focus(); return; }
    close();
    return;
  }
  if (inRx) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(inFilter ? 0 : menu.index + 1); return; }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (!inFilter && menu.index <= 0) { menu.input.focus(); menu.index = -1; return; }
    focusRow(inFilter ? rowsOf().length - 1 : menu.index - 1); return;
  }
  if (e.key === 'Home' && row) { e.preventDefault(); focusRow(0); return; }
  if (e.key === 'End' && row) { e.preventDefault(); focusRow(rowsOf().length - 1); return; }
  if (e.key === 'Enter' && inFilter) { e.preventDefault(); const first = rowsOf()[0]; if (first) { menu.index = 0; activate(first, e); } return; }
  if (!row) return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(row, e); return; }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const it = row._item;
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    if (it.choice) {
      e.preventDefault();
      const opts = it.choice.options.map(([v]) => v);
      const i = opts.indexOf(it.choice.get());
      Promise.resolve(it.choice.set(opts[(i + dir + opts.length) % opts.length])).then(() => refocus(row));
    } else if (it.range) {
      e.preventDefault();
      const r = it.range;
      const v = Math.max(r.min, Math.min(r.max, Number(r.get()) + dir * (r.step || 1)));
      Promise.resolve(r.set(v)).then(() => refocus(row));
    }
  }
}
function refocus(row) {
  if (!menu) return;
  const label = row._item.label;
  menu.groups = itemsFor(menu.target);
  render();
  const again = rowsOf().find((r) => r._item.label === label);
  if (again) { menu.index = rowsOf().indexOf(again); focusRow(menu.index); }
}
function activate(row, e) {
  const it = row._item;
  if (it.toggle) { Promise.resolve(it.toggle.set(!it.toggle.get())).then(() => refocus(row)); return; }
  if (it.choice || it.range) return;
  if (it.disabled) return;
  if (e && e.key === ' ' && !it.run) return;
  const target = menu.target;
  close(false);
  it.run(target);
}

// Right click, the Menu key, Shift+F10 and a long press on touch all open the menu.
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('.cmenu')) return;
  e.preventDefault();
  open(e.target, e.clientX, e.clientY, document.activeElement && document.activeElement !== document.body ? document.activeElement : e.target);
});
function openForFocused(e) {
  const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.querySelector('main') || document.body;
  if (target.closest && target.closest('.cmenu')) return;
  e.preventDefault();
  const r = target.getBoundingClientRect();
  open(target, r.left + Math.min(24, r.width / 2), r.top + Math.min(r.height, 32), target);
}
Shortcuts.register({ id: 'context-menu', keys: 'Shift+F10', run: ({ event }) => openForFocused(event) });
document.addEventListener('keydown', (e) => { if (e.key === 'ContextMenu' && !e.defaultPrevented) openForFocused(e); });
let press = null;
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || e.target.closest('.cmenu')) return;
  const { clientX: x, clientY: y, target } = e;
  press = setTimeout(() => { press = null; open(target, x, y, target); }, 550);
});
['pointerup', 'pointercancel', 'pointermove'].forEach((n) => document.addEventListener(n, (e) => { if (press && (n !== 'pointermove' || Math.abs(e.movementX) + Math.abs(e.movementY) > 6)) { clearTimeout(press); press = null; } }));

window.ContextMenu = { addProvider, open, close, isOpen: () => Boolean(menu) };
})();
