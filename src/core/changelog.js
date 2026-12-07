'use strict';
// Changelog logic shared by the window and the tests: categories, date parsing,
// filtering and export. Pure functions with no file or network access.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Changelog = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const CATEGORIES = ['security', 'added', 'changed', 'fixed', 'design', 'docs'];

  function categorize(subject) {
    const s = String(subject || '').trim();
    if (/^(Fix|Repair|Correct)\b/i.test(s)) return 'fixed';
    if (/^Design\b/i.test(s)) return 'design';
    if (/encrypt|password|super confirmation/i.test(s)) return 'security';
    if (/^(Note|Record|Tick|List|Document|Prove)\b|handoff|closeout/i.test(s)) return 'docs';
    if (/^(Add|Show|Give|Handle|Copy|Ship|Release)\b/i.test(s)) return 'added';
    return 'changed';
  }

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // Local calendar day of an ISO time, as YYYY-MM-DD.
  const dayOf = (iso) => (iso ? ymd(new Date(iso)) : '');

  function realDate(y, m, d) {
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? ymd(dt) : null;
  }

  // The order of day, month and year in the locale's short date format.
  function localeOrder(locale) {
    try {
      return new Intl.DateTimeFormat(locale || undefined, { year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date(2001, 10, 22)).map((p) => p.type).filter((t) => t === 'day' || t === 'month' || t === 'year');
    } catch { return ['year', 'month', 'day']; }
  }

  // Parses a typed date: a plain ISO date (2026-12-07) or the locale's numeric format.
  // Returns { ok: true, date } or { ok: false, reason: 'empty' | 'partial' | 'invalid' }.
  function parseDate(text, locale) {
    const s = String(text || '').trim();
    if (!s) return { ok: false, reason: 'empty' };
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) { const d = realDate(+m[1], +m[2], +m[3]); return d ? { ok: true, date: d } : { ok: false, reason: 'invalid' }; }
    if (/^\d{4}-\d{1,2}-?$|^\d{4}-?$/.test(s)) return { ok: false, reason: 'partial' };
    const parts = s.split(/[/.\-\s,]+/).filter(Boolean);
    if (!parts.every((p) => /^\d+$/.test(p))) return { ok: false, reason: 'invalid' };
    if (parts.length < 3) return { ok: false, reason: 'partial' };
    if (parts.length > 3) return { ok: false, reason: 'invalid' };
    const order = localeOrder(locale);
    const v = {};
    order.forEach((k, i) => { v[k] = +parts[i]; });
    if (parts[order.indexOf('year')].length <= 2) v.year += 2000;
    const d = realDate(v.year, v.month, v.day);
    return d ? { ok: true, date: d } : { ok: false, reason: 'invalid' };
  }

  function formatDay(day, locale) {
    if (!day) return '';
    const [y, mo, d] = day.split('-').map(Number);
    try { return new Intl.DateTimeFormat(locale || undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(y, mo - 1, d)); } catch { return day; }
  }

  // Preset ranges, relative to the given day.
  function preset(name, today = new Date()) {
    const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const back = (n) => { const d = new Date(t); d.setDate(d.getDate() - n); return ymd(d); };
    switch (name) {
      case 'today': return { from: ymd(t), to: ymd(t) };
      case '7d': return { from: back(6), to: ymd(t) };
      case '30d': return { from: back(29), to: ymd(t) };
      case 'month': return { from: ymd(new Date(t.getFullYear(), t.getMonth(), 1)), to: ymd(t) };
      case '90d': return { from: back(89), to: ymd(t) };
      case 'year': return { from: `${t.getFullYear()}-01-01`, to: ymd(t) };
      default: return { from: '', to: '' };
    }
  }

  // Each field is matched on its own, so a pattern such as ^Fix finds a note that starts with Fix.
  const fields = (v, e) => [e.en, e.yue, e.sha, v.version, e.category].filter(Boolean);

  // Applies the date range and the text match; both compose. Versions without a
  // matching entry drop out of a filtered view; an unfiltered view keeps them.
  function filter(data, { from = '', to = '', match = () => true } = {}) {
    const filtered = Boolean(from || to) || match.filtered === true;
    const versions = [];
    for (const v of data?.versions || []) {
      const entries = v.entries.filter((e) => {
        const d = dayOf(e.date);
        return (!from || d >= from) && (!to || d <= to) && fields(v, e).some((x) => match(x));
      });
      if (entries.length || (!filtered && !v.entries.length)) versions.push({ ...v, entries });
    }
    return { versions, count: versions.reduce((n, v) => n + v.entries.length, 0) };
  }

  const LABELS = { security: 'Security', added: 'Added', changed: 'Changed', fixed: 'Fixed', design: 'Design', docs: 'Documentation and proof' };
  const grouped = (v) => CATEGORIES.map((c) => [c, v.entries.filter((e) => e.category === c)]).filter(([, l]) => l.length);
  const lines = (e, lang) => (lang === 'yue' ? [e.yue || e.en] : lang === 'both' && e.yue ? [e.en, e.yue] : [e.en]);
  const versionTitle = (v) => (v.version === 'next' ? 'Next version (not released yet)' : `${v.version}, released ${dayOf(v.released)}`);

  function describeRange({ from, to, query, mode }) {
    const range = from || to ? `${from || 'the beginning'} to ${to || 'today'}` : 'every version';
    return `Range: ${range}${query ? `. Search (${mode === 'regex' ? 'regular expression' : 'plain text'}): ${query}` : ''}`;
  }

  function toMarkdown(view, opts = {}) {
    const repo = opts.repository || '';
    const out = ['# Lockbox Store changelog', '', describeRange(opts), ''];
    for (const v of view.versions) {
      out.push(`## ${versionTitle(v)}`, '');
      if (!v.entries.length) { out.push('No recorded changes in this version.', ''); continue; }
      for (const [c, list] of grouped(v)) {
        out.push(`### ${LABELS[c]}`, '');
        for (const e of list) {
          const [first, ...rest] = lines(e, opts.lang);
          out.push(`- ${first} ([${e.sha.slice(0, 7)}](https://github.com/${repo}/commit/${e.sha}), commit ${e.sha})`);
          for (const r of rest) out.push(`  ${r}`);
        }
        out.push('');
      }
    }
    return out.join('\n');
  }

  function toText(view, opts = {}) {
    const out = ['Lockbox Store changelog', describeRange(opts), ''];
    for (const v of view.versions) {
      out.push(versionTitle(v));
      if (!v.entries.length) { out.push('  No recorded changes in this version.', ''); continue; }
      for (const [c, list] of grouped(v)) {
        out.push(`  ${LABELS[c]}`);
        for (const e of list) {
          const [first, ...rest] = lines(e, opts.lang);
          out.push(`    - ${first} (commit ${e.sha})`);
          for (const r of rest) out.push(`      ${r}`);
        }
      }
      out.push('');
    }
    return out.join('\n');
  }

  return { CATEGORIES, LABELS, categorize, parseDate, localeOrder, formatDay, preset, filter, dayOf, toMarkdown, toText };
});
