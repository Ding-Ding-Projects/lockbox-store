'use strict';
// Info buttons: one compact info button directly above each control that can be explained. It opens
// an optional panel with what the control does, the steps to use it, a worked example and a small
// playground. The playground works on sample values only: it never reads or changes real settings,
// files or secrets, and closing the panel throws the sample away.
(function () {
  const GUIDES = window.GUIDES || {};
  const lang = () => (window.i18n ? window.i18n.lang() : 'en');
  // Pick the right language from an [English, Cantonese] pair.
  const L = (pair) => {
    if (!Array.isArray(pair)) return String(pair ?? '');
    const l = lang();
    if (l === 'yue') return pair[1];
    if (l === 'both') return `${pair[0]} · ${pair[1]}`;
    return pair[0];
  };
  const UI = {
    open: ['About {name}', '關於{name}'],
    steps: ['How to use it', '點樣用'],
    example: ['Worked example', '例子'],
    tryIt: ['Try', '試吓'],
    expect: ['You should see', '你應該見到'],
    play: ['Playground (sample only, nothing real changes)', '練習區（只係樣本，真嘢唔會變）'],
    reset: ['Reset sample', '重設樣本'],
    close: ['Close', '關閉'],
    result: ['Result', '結果'],
  };
  const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const mk = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.filter((k) => k != null));
    return n;
  };

  // Entry key -> { button, wrap, target, panel }. A guide marked each: true is shared by every
  // control it matches (repeated rows, inspector fields); its first control uses the guide id as
  // the key and later ones add __2, __3 and so on.
  const entries = new Map();
  const base = (key) => key.split('__')[0];
  let seq = 0;

  function buildPlayground(g, id) {
    const p = g.play;
    const out = mk('p', { class: 'gi-result', role: 'status', 'aria-live': 'polite' });
    const show = (r) => {
      const res = r && typeof r === 'object' && !Array.isArray(r) ? r : { ok: true, text: r };
      out.textContent = `${L(UI.result)}: ${L(res.text)}`;
      out.classList.toggle('bad', res.ok === false);
    };
    let control;
    const fieldId = `gi-play-${id}-${++seq}`;
    const label = mk('label', { for: fieldId, text: L(p.label || g.name) });
    if (p.kind === 'select') {
      control = mk('select', { id: fieldId });
      p.options.forEach(([v, text]) => control.append(mk('option', { value: v, text: L(text) })));
      control.value = p.sample;
      control.addEventListener('change', () => show(p.result(control.value)));
    } else if (p.kind === 'switch') {
      control = mk('input', { type: 'checkbox', id: fieldId, class: 'switch', role: 'switch' });
      control.checked = !!p.sample;
      control.addEventListener('change', () => show(p.result(control.checked)));
    } else if (p.kind === 'range') {
      control = mk('input', { type: 'range', id: fieldId, min: String(p.min), max: String(p.max), step: String(p.step || 1) });
      control.value = String(p.sample);
      control.addEventListener('input', () => show(p.result(Number(control.value))));
    } else if (p.kind === 'textarea') {
      control = mk('textarea', { id: fieldId, rows: String(p.rows || 5), spellcheck: 'false' });
      control.value = p.sample;
      control.addEventListener('input', () => show(p.result(control.value)));
    } else if (p.kind === 'button') {
      control = mk('button', { type: 'button', id: fieldId, class: 'btn tonal', text: L(p.buttonText) });
      let n = 0;
      control.addEventListener('click', () => show(p.result(++n)));
    } else {
      control = mk('input', { id: fieldId, autocomplete: 'off', spellcheck: 'false' });
      control.value = p.sample;
      control.addEventListener('input', () => show(p.result(control.value)));
    }
    const preview = p.preview ? mk('div', { class: 'gi-preview', 'aria-hidden': 'true' }) : null;
    const showAll = (r) => { show(r); if (preview) p.preview(preview, valueOf()); };
    const valueOf = () => (p.kind === 'switch' ? control.checked : p.kind === 'range' ? Number(control.value) : p.kind === 'button' ? 0 : control.value);
    control.addEventListener(p.kind === 'button' ? 'click' : 'input', () => { if (preview) p.preview(preview, valueOf()); });
    control.addEventListener('change', () => { if (preview) p.preview(preview, valueOf()); });
    const reset = mk('button', { type: 'button', class: 'btn text small gi-reset', text: L(UI.reset) });
    reset.addEventListener('click', () => {
      if (p.kind === 'switch') control.checked = !!p.sample; else if (p.kind !== 'button') control.value = String(p.sample);
      showAll(p.initial ? p.initial : p.result(p.kind === 'button' ? 0 : valueOf()));
      control.focus();
    });
    showAll(p.initial ? p.initial : p.result(valueOf()));
    return mk('div', { class: 'gi-play', role: 'group', 'aria-label': L(UI.play) },
      mk('h5', { text: L(UI.play) }), mk('div', { class: 'gi-play-row' }, label, control, reset), preview, out);
  }

  function close(id, returnFocus = true) {
    const e = entries.get(id);
    if (!e || !e.panel) return;
    e.panel.remove();
    e.panel = null;
    e.button.setAttribute('aria-expanded', 'false');
    if (returnFocus) e.button.focus();
  }

  function open(id) {
    const e = entries.get(id);
    const g = GUIDES[base(id)];
    if (!e || !g) return;
    // One panel at a time keeps the page calm; another open panel closes without stealing focus.
    for (const k of entries.keys()) if (k !== id) close(k, false);
    const name = L(g.name);
    const headId = `gi-h-${id}`;
    const panel = mk('section', { class: 'gi-panel', id: `gi-panel-${id}`, role: 'region', 'aria-labelledby': headId, 'data-guide': base(id) });
    const head = mk('h4', { id: headId, tabindex: '-1', text: name });
    const closeBtn = mk('button', { type: 'button', class: 'icon-btn gi-close', 'aria-label': `${L(UI.close)}: ${name}`, title: L(UI.close), text: '✕' });
    closeBtn.addEventListener('click', () => close(id));
    const steps = mk('ol', { class: 'gi-steps' }, ...g.steps.map((s) => mk('li', { text: L(s) })));
    const ex = mk('div', { class: 'gi-example' },
      mk('h5', { text: L(UI.example) }),
      mk('p', {}, mk('b', { text: `${L(UI.tryIt)}: ` }), document.createTextNode(L(g.example.try))),
      mk('p', {}, mk('b', { text: `${L(UI.expect)}: ` }), document.createTextNode(L(g.example.expect))));
    panel.append(
      mk('div', { class: 'gi-head' }, head, closeBtn),
      mk('p', { class: 'gi-what', text: L(g.what) }),
      mk('h5', { text: L(UI.steps) }), steps, ex,
      g.play ? buildPlayground(g, base(id)) : null);
    panel.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(id); } });
    const tile = e.wrap.closest('.setting, .gi-host');
    if (tile) tile.append(panel); else blockAfter(e.wrap).after(panel);
    e.panel = panel;
    e.button.setAttribute('aria-expanded', 'true');
    e.button.setAttribute('aria-controls', panel.id);
    head.focus();
  }

  function label(id) {
    const g = GUIDES[base(id)];
    const name = L(g.name);
    const e = entries.get(id);
    const text = fill(L(UI.open), { name });
    e.button.setAttribute('aria-label', text);
    e.button.title = text;
  }

  // Outside a settings tile the panel goes after the nearest element that sits in normal block
  // flow (or in a column), so it opens as a full-width section under the row instead of
  // squeezing into a toolbar, a label or a grid cell.
  function blockAfter(el) {
    let node = el;
    while (node.parentElement && node.parentElement !== document.body) {
      const cs = getComputedStyle(node.parentElement);
      const column = cs.display.includes('flex') && cs.flexDirection.startsWith('column');
      // Never inside a label: a click on the panel would reach the label's control.
      if (node.parentElement.tagName !== 'LABEL' && (['block', 'flow-root', 'list-item'].includes(cs.display) || column)) return node;
      node = node.parentElement;
    }
    return node;
  }

  // Put the info button directly above the target by wrapping both in a small column.
  function attach(id, target, key = id) {
    if (!target || target.dataset.guided || !GUIDES[id]) return;
    target.dataset.guided = id;
    const button = mk('button', { type: 'button', class: 'gi-btn', 'data-guide-for': id, 'aria-expanded': 'false' }, mk('span', { class: 'gi-ico', 'aria-hidden': 'true', text: 'i' }));
    const wrap = mk('span', { class: 'gi-wrap' });
    if (['SELECT', 'LABEL', 'TEXTAREA'].includes(target.tagName) || (target.tagName === 'INPUT' && !target.classList.contains('switch') && target.type !== 'file')) wrap.classList.add('gi-wide');
    // A block-level control in normal flow (a search bar, a tab list, a fieldset) stays a full row.
    if (target.parentElement) {
      const own = getComputedStyle(target).display;
      const pcs = getComputedStyle(target.parentElement);
      let parent = pcs.display;
      if (parent === 'none') parent = 'block'; // a hidden container (closed dialog or panel) lays out as a block or column once shown
      const column = parent.includes('flex') && pcs.flexDirection.startsWith('column');
      if (!own.startsWith('inline') && own !== 'none' && (['block', 'flow-root', 'list-item'].includes(parent) || column) && target.parentElement.tagName !== 'LABEL') wrap.classList.add('gi-block');
    }
    // Keep a pushed-to-the-end button at the end of its row.
    if (target.classList.contains('push-end')) wrap.classList.add('gi-end');
    target.before(wrap);
    wrap.append(button, target);
    const prev = entries.get(key);
    if (prev && prev.panel) prev.panel.remove();
    entries.set(key, { button, wrap, target, panel: null });
    label(key);
    button.addEventListener('click', () => (entries.get(key)?.panel ? close(key) : open(key)));
  }

  // A free key for another control of a shared guide: the guide id itself when that is unused or
  // its control has left the page, otherwise the next numbered one.
  function freeKey(id) {
    const live = (k) => entries.has(k) && document.contains(entries.get(k).button);
    if (!live(id)) return id;
    for (let n = 2; ; n++) if (!live(`${id}__${n}`)) return `${id}__${n}`;
  }

  function scan() {
    for (const [id, g] of Object.entries(GUIDES)) {
      if (g.each) {
        for (const target of document.querySelectorAll(g.target)) if (!target.dataset.guided && !target.closest('.gi-panel')) attach(id, target, freeKey(id));
        continue;
      }
      const target = document.querySelector(g.target);
      if (target && !target.dataset.guided) attach(id, target);
    }
  }

  function refresh() {
    for (const id of entries.keys()) {
      if (!document.contains(entries.get(id).button)) { entries.delete(id); continue; }
      label(id);
      const e = entries.get(id);
      if (e.panel) { close(id, false); open(id); }
    }
  }

  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; setTimeout(() => { queued = false; scan(); }, 16); }) // a timer, not a frame: a background window paints no frames
    .observe(document.body, { childList: true, subtree: true });
  scan();
  window.Guide = { scan, refresh, open, close, ids: () => [...entries.keys()], L };
})();
