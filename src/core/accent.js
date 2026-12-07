'use strict';
(function (root) {
// Accent colour maths shared by the main process (which cleans saved settings),
// the window (which applies them) and the tests. Pure functions only.

const DEFAULT = Object.freeze({
  mode: 'preset', color: '#2f5fb3',
  lap: 8, dir: 'normal', range: 'full', from: 0, to: 360, sat: 70, light: 0, stepped: false,
});
const MODES = ['preset', 'custom', 'rainbow'];
const DIRS = ['normal', 'reverse', 'alternate'];
const RANGES = { full: [0, 360], warm: [-40, 60], cool: [160, 280] };

const num = (x, lo, hi, def) => (x !== null && x !== '' && Number.isFinite(+x) ? Math.min(hi, Math.max(lo, +x)) : def);

// Fills in and clamps an appearance object, whatever it came from (an old settings file, a message).
function clean(a) {
  const v = a && typeof a === 'object' ? a : {};
  return {
    mode: MODES.includes(v.mode) ? v.mode : DEFAULT.mode,
    color: /^#[0-9a-f]{6}$/i.test(v.color) ? String(v.color).toLowerCase() : DEFAULT.color,
    lap: num(v.lap, 2, 60, DEFAULT.lap),
    dir: DIRS.includes(v.dir) ? v.dir : DEFAULT.dir,
    range: Object.hasOwn(RANGES, v.range) || v.range === 'custom' ? v.range : DEFAULT.range,
    from: Math.round(num(v.from, 0, 360, DEFAULT.from)),
    to: Math.round(num(v.to, 0, 360, DEFAULT.to)),
    sat: num(v.sat, 20, 100, DEFAULT.sat),
    light: num(v.light, -15, 15, DEFAULT.light),
    stepped: Boolean(v.stepped),
  };
}

function hexToHsl(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  const r = (n >> 16) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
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
  const f = (k0) => { const k = (k0 + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
}
function hexToHsv(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  const r = (n >> 16) / 255; const g = ((n >> 8) & 255) / 255; const b = (n & 255) / 255;
  const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
  return { h: hexToHsl(hex).h, s: max ? d / max : 0, v: max };
}

// The hues one rainbow lap travels: the start and end, in degrees (the end may pass 360).
function rainbowSpan(a) {
  const v = clean(a);
  if (v.range === 'custom') {
    const to = v.to <= v.from ? v.to + 360 : v.to;
    return { from: v.from, to: to === v.from ? v.from + 360 : to };
  }
  const [from, to] = RANGES[v.range];
  return { from, to };
}
// The hue at a point of the lap (t from 0 to 1), following direction and stepping.
function rainbowHue(a, t) {
  const v = clean(a);
  const { from, to } = rainbowSpan(v);
  let p = ((Number(t) % 1) + 1) % 1;
  if (v.dir === 'reverse') p = 1 - p;
  if (v.dir === 'alternate') p = p < 0.5 ? p * 2 : 2 - p * 2;
  if (v.stepped) p = Math.round(p * 11) / 11;
  return (((from + (to - from) * p) % 360) + 360) % 360;
}
// The colours a live strip shows for these settings.
function stripStops(a, n = 7) {
  const v = clean(a);
  const { from, to } = rainbowSpan(v);
  const l = Math.round(55 + v.light);
  return Array.from({ length: n }, (_, i) => `hsl(${Math.round(from + ((to - from) * i) / (n - 1))} ${Math.round(v.sat)}% ${l}%)`);
}

const same = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
const HISTORY_MAX = 20;
const HISTORY_MERGE_MS = 10000;

// Cleans a saved history list: newest first, each entry the look as it was before a change.
function cleanHistory(list) {
  return (Array.isArray(list) ? list : [])
    .filter((e) => e && typeof e === 'object' && !Number.isNaN(Date.parse(e.at)))
    .slice(0, HISTORY_MAX)
    .map((e) => ({ at: new Date(e.at).toISOString(), last: new Date(Date.parse(e.last) || Date.parse(e.at)).toISOString(), before: clean(e.before) }));
}

// Records a change from `before` to `after`. Changes made within a few seconds of each other
// (dragging a slider) become one entry that keeps the look from before the first of them.
// A restore never merges, so the look it replaced can always be brought back.
function recordHistory(list, before, after, now = Date.now(), { merge = true } = {}) {
  const h = cleanHistory(list);
  if (same(before, after)) return h;
  const top = h[0];
  if (merge && top && now - Date.parse(top.last) < HISTORY_MERGE_MS) {
    if (same(top.before, after)) return h.slice(1);
    return [{ ...top, last: new Date(now).toISOString() }, ...h.slice(1)];
  }
  const iso = new Date(now).toISOString();
  return [{ at: iso, last: iso, before: clean(before) }, ...h].slice(0, HISTORY_MAX);
}

const api = { DEFAULT, MODES, DIRS, RANGES, HISTORY_MAX, clean, same, cleanHistory, recordHistory, hexToHsl, hsvToHex, hexToHsv, rainbowSpan, rainbowHue, stripStops };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Accent = api;
})(typeof window !== 'undefined' ? window : globalThis);
