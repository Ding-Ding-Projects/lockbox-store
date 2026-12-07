'use strict';
// One table of keyboard shortcuts. The key handler and every menu read this
// table, so a shortcut shown in a menu is always the one that works there.
//   register({ id, keys, when, run, native })
//   keys:   'Ctrl+Shift+F', 'F5', 'Shift+F10' (Windows notation)
//   when:   () => boolean, the context where the binding works
//   run:    the action; omitted for bindings the platform itself handles (native)
(() => {
const table = new Map();

function parse(keys) {
  const parts = keys.split('+');
  const key = parts.pop();
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  return { key: key.toLowerCase(), ctrl: mods.has('ctrl'), shift: mods.has('shift'), alt: mods.has('alt') };
}
function matches(spec, e) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase();
  const key = spec.key === ',' ? ',' : spec.key;
  return k === key && e.ctrlKey === spec.ctrl && e.shiftKey === spec.shift && e.altKey === spec.alt;
}

function register(def) {
  if (!def.id || !def.keys) throw new Error('A shortcut needs an id and keys.');
  table.set(def.id, { when: () => true, ...def, spec: parse(def.keys) });
}
// The keys to show for an action, or '' when it has no binding in this context.
function label(id, ctx) {
  const s = table.get(id);
  if (!s) return '';
  try { return s.when(ctx) ? s.keys : ''; } catch { return ''; }
}
function all() { return [...table.values()].map(({ id, keys, native }) => ({ id, keys, native: Boolean(native) })); }

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  for (const s of table.values()) {
    if (s.native || !s.run || !matches(s.spec, e)) continue;
    let ok = false;
    try { ok = s.when({ target: e.target, event: e }); } catch { ok = false; }
    if (!ok) continue;
    e.preventDefault();
    s.run({ target: e.target, event: e });
    return;
  }
});

window.Shortcuts = { register, label, all, parse, matches };
})();
