'use strict';
// Personal wording in the window: once a valid file is in place, every word the app shows or
// announces passes through it, including text that appears later (toasts, dialogs, lists),
// tooltips, placeholders, screen-reader names and the window title. Code, commands, paths and
// anything marked data-literal keep their exact text. The original wording is remembered for
// each piece of text, so clearing the file puts every word back without a restart.
(function () {
  const ATTRS = ['title', 'placeholder', 'aria-label', 'aria-description', 'alt', 'aria-placeholder', 'aria-roledescription'];
  const SKIP = 'code, pre, kbd, samp, script, style, textarea, [contenteditable=""], [contenteditable="true"], [data-literal]';
  const textOrig = new WeakMap(); // Text node -> { orig, shown }
  const attrOrig = new WeakMap(); // Element -> Map(attr -> { orig, shown })
  let apply = null;
  let observer = null;

  const skipped = (el) => !el || (el.closest && el.closest(SKIP));
  const conv = (s) => (apply ? apply(s) : s);

  function doText(node) {
    const el = node.parentElement;
    if (skipped(el)) return;
    let rec = textOrig.get(node);
    if (!rec || node.data !== rec.shown) rec = { orig: node.data, shown: node.data };
    const next = conv(rec.orig);
    rec.shown = next;
    textOrig.set(node, rec);
    if (node.data !== next) node.data = next;
  }
  function doAttrs(el) {
    if (skipped(el)) return;
    let m = attrOrig.get(el);
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const cur = el.getAttribute(a);
      if (!m) { m = new Map(); attrOrig.set(el, m); }
      let rec = m.get(a);
      if (!rec || cur !== rec.shown) rec = { orig: cur, shown: cur };
      const next = conv(rec.orig);
      rec.shown = next;
      m.set(a, rec);
      if (cur !== next) el.setAttribute(a, next);
    }
    // Button-like inputs show their value as words.
    if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit' || el.type === 'reset')) {
      if (!m) { m = new Map(); attrOrig.set(el, m); }
      let rec = m.get('value');
      if (!rec || el.value !== rec.shown) rec = { orig: el.value, shown: el.value };
      rec.shown = conv(rec.orig);
      m.set('value', rec);
      if (el.value !== rec.shown) el.value = rec.shown;
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { doText(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
    if (root.nodeType === Node.ELEMENT_NODE) { if (skipped(root)) return; doAttrs(root); }
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = it.nextNode(); n; n = it.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) doText(n); else doAttrs(n);
    }
  }
  function watch() {
    if (observer) return;
    observer = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else m.addedNodes.forEach(walk);
      }
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'value'] });
  }

  // Switch the wording on (entries) or off (null). Off restores every remembered original.
  function setEntries(entries) {
    apply = entries && Object.keys(entries).length ? window.Vocabulary.compile(entries) : null;
    walk(document.documentElement);
    if (apply) watch();
  }

  // What was copied stays in the app's own words: personal wording never reaches the clipboard.
  const origOf = (n) => { const r = textOrig.get(n); return r && n.data === r.shown ? r.orig : n.data; };
  function originalText(el) {
    if (!el) return '';
    if (!apply) return el.textContent;
    if (el.nodeType === Node.TEXT_NODE) return origOf(el);
    let out = '';
    const it = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = it.nextNode(); n; n = it.nextNode()) out += origOf(n);
    return out;
  }
  function selectionText(sel) {
    if (!sel) return '';
    if (!apply) return String(sel);
    const parts = [];
    for (let k = 0; k < sel.rangeCount; k++) {
      const r = sel.getRangeAt(k);
      const rootNode = r.commonAncestorContainer;
      const nodes = [];
      if (rootNode.nodeType === Node.TEXT_NODE) nodes.push(rootNode);
      else { const it = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT); for (let n = it.nextNode(); n; n = it.nextNode()) if (r.intersectsNode(n)) nodes.push(n); }
      for (const n of nodes) {
        const o = origOf(n);
        if (o !== n.data) { parts.push(o); continue; }
        const a = n === r.startContainer ? r.startOffset : 0;
        const b = n === r.endContainer ? r.endOffset : n.data.length;
        parts.push(n.data.slice(a, b));
      }
    }
    return parts.join('');
  }
  document.addEventListener('copy', (e) => {
    if (!apply) return;
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
    const s = window.getSelection();
    if (!s || s.isCollapsed) return;
    e.clipboardData.setData('text/plain', selectionText(s));
    e.preventDefault();
  });

  window.wording = {
    originalText,
    selectionText,
    setEntries,
    apply: (s) => conv(s),
    active: () => !!apply,
    refresh: () => walk(document.documentElement),
  };
})();
