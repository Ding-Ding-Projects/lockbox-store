'use strict';
// Scheduled settings: rules that change the language, theme, motion, sounds, funny levels, dialog
// emoji, accent colour or shown app name for a window of time, without touching the saved settings.
//
// Schema (version 1), stored as settings.schedules:
//   { version: 1, refreshMinutes: 5, rules: [rule, ...] }
//   rule = { id, label, enabled, startDate, endDate, startTime, endTime, days, source, values }
//     startDate / endDate  'YYYY-MM-DD' or '' (no bound); both inclusive and compared with the day
//                          the window starts on.
//     startTime / endTime  'HH:MM' (24-hour). Equal times mean the whole day. An end before the
//                          start crosses midnight: the window starts on a listed day and ends the
//                          next morning.
//     days                 'all' (every day) or a sorted list of weekday numbers, 0 = Sunday.
//     source               { kind: 'local' } | { kind: 'api', url } | { kind: 'ha', baseUrl, entity }
//     values               the settings this rule sets; anything left out is not changed.
// Times are local wall-clock times in the computer's own time zone. On a daylight-saving change a
// window follows the clock: an hour that is skipped does not exist, and an hour that repeats
// matches twice.
// Precedence: rules are checked from the top of the list to the bottom and every matching rule
// applies its values, so for a setting that two rules both set, the lower rule wins.

const VERSION = 1;
const MAX_RULES = 50;
const MAX_LABEL = 60;
const LANGS = ['en', 'yue', 'both'];
const THEMES = ['system', 'light', 'dark'];
const FIELDS = ['language', 'theme', 'motion', 'sounds', 'funnyEn', 'funnyYue', 'dialogEmoji', 'accent', 'displayName'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ENTITY_RE = /^(binary_sensor|input_boolean)\.[a-z0-9_]{1,80}$/;

const empty = () => ({ version: VERSION, refreshMinutes: 5, rules: [] });

function validDate(s) {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

// Only known settings with valid values survive; everything else is dropped.
function cleanValues(v) {
  const src = v && typeof v === 'object' ? v : {};
  const out = {};
  if (LANGS.includes(src.language)) out.language = src.language;
  if (THEMES.includes(src.theme)) out.theme = src.theme;
  for (const k of ['motion', 'sounds', 'dialogEmoji']) if (typeof src[k] === 'boolean') out[k] = src[k];
  for (const k of ['funnyEn', 'funnyYue']) if (Number.isInteger(src[k]) && src[k] >= 1 && src[k] <= 5) out[k] = src[k];
  if (typeof src.accent === 'string' && /^#[0-9a-f]{6}$/i.test(src.accent)) out.accent = src.accent.toLowerCase();
  if (typeof src.displayName === 'string') {
    const n = src.displayName.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
    if (n) out.displayName = n;
  }
  return out;
}

function cleanSource(s) {
  const src = s && typeof s === 'object' ? s : {};
  if (src.kind === 'api') return { kind: 'api', url: String(src.url || '').trim().slice(0, 500) };
  if (src.kind === 'ha') return { kind: 'ha', baseUrl: String(src.baseUrl || '').trim().slice(0, 300), entity: String(src.entity || '').trim().slice(0, 100) };
  return { kind: 'local' };
}

// Returns a clean rule, or { error } naming the first problem.
function cleanRule(r, { id } = {}) {
  const src = r && typeof r === 'object' ? r : {};
  const rule = {
    id: /^[a-z0-9-]{4,40}$/.test(src.id || '') ? src.id : id || '',
    label: String(src.label || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_LABEL),
    enabled: src.enabled !== false,
    startDate: String(src.startDate || ''),
    endDate: String(src.endDate || ''),
    startTime: String(src.startTime || ''),
    endTime: String(src.endTime || ''),
    days: src.days === 'all' ? 'all' : [...new Set((Array.isArray(src.days) ? src.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
    source: cleanSource(src.source),
    values: cleanValues(src.values),
  };
  if (!rule.label) return { error: 'Give the schedule a name.', field: 'label' };
  if (rule.startDate && !validDate(rule.startDate)) return { error: 'The start date is not a real date.', field: 'startDate' };
  if (rule.endDate && !validDate(rule.endDate)) return { error: 'The end date is not a real date.', field: 'endDate' };
  if (rule.startDate && rule.endDate && rule.endDate < rule.startDate) return { error: 'The end date is before the start date.', field: 'endDate' };
  if (!TIME_RE.test(rule.startTime)) return { error: 'Choose a start time.', field: 'startTime' };
  if (!TIME_RE.test(rule.endTime)) return { error: 'Choose an end time.', field: 'endTime' };
  if (rule.days !== 'all' && rule.days.length === 0) return { error: 'Choose every day or at least one weekday.', field: 'days' };
  if (rule.days !== 'all' && rule.days.length === 7) rule.days = 'all';
  if (rule.source.kind === 'api') {
    const e = checkUrl(rule.source.url);
    if (e) return { error: e, field: 'url' };
  }
  if (rule.source.kind === 'ha') {
    const e = checkUrl(rule.source.baseUrl);
    if (e) return { error: e, field: 'baseUrl' };
    if (!ENTITY_RE.test(rule.source.entity)) return { error: 'Enter a binary_sensor or input_boolean entity, like input_boolean.night_mode.', field: 'entity' };
  }
  if (rule.source.kind !== 'api' && !Object.keys(rule.values).length) return { error: 'Choose at least one setting for this schedule to change.', field: 'values' };
  return { rule };
}

// HTTPS only, except plain HTTP to this computer for development; never a user name or password
// inside the address.
function checkUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return 'Enter a full address starting with https://.'; }
  if (u.username || u.password) return 'Remove the user name or password from the address; the token is kept separately.';
  const loop = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loop)) return 'Use an https:// address (plain http is allowed only for this computer).';
  if (u.hash) return 'Remove the # part from the address.';
  return '';
}

function clean(schedules) {
  const s = schedules && typeof schedules === 'object' ? schedules : {};
  const out = empty();
  out.refreshMinutes = Number.isInteger(s.refreshMinutes) ? Math.min(60, Math.max(1, s.refreshMinutes)) : 5;
  const seen = new Set();
  for (const r of (Array.isArray(s.rules) ? s.rules : []).slice(0, MAX_RULES)) {
    const c = cleanRule(r);
    if (c.error || !c.rule.id || seen.has(c.rule.id)) continue;
    seen.add(c.rule.id);
    out.rules.push(c.rule);
  }
  return out;
}

const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOk = (rule, d) => rule.days === 'all' || rule.days.includes(d.getDay());
const dateOk = (rule, d) => (!rule.startDate || ymd(d) >= rule.startDate) && (!rule.endDate || ymd(d) <= rule.endDate);

// Is the rule's time window open at `now` (a Date in local time)?
function inWindow(rule, now) {
  const s = minutes(rule.startTime);
  const e = minutes(rule.endTime);
  const m = now.getHours() * 60 + now.getMinutes();
  if (s === e) return dayOk(rule, now) && dateOk(rule, now);
  if (s < e) return m >= s && m < e && dayOk(rule, now) && dateOk(rule, now);
  // Crosses midnight: the evening part belongs to today, the morning part to yesterday's window.
  if (m >= s) return dayOk(rule, now) && dateOk(rule, now);
  if (m < e) { const y = new Date(now); y.setDate(y.getDate() - 1); return dayOk(rule, y) && dateOk(rule, y); }
  return false;
}

// The settings to lay over the saved ones right now. `external` maps rule id to what the rule's
// source last said: { on: boolean } for Home Assistant, { values } for an API. A rule whose source
// has no valid answer yet does nothing.
function resolve(schedules, now, external = {}) {
  const overlay = {};
  const active = [];
  for (const rule of schedules.rules) {
    if (!rule.enabled || !inWindow(rule, now)) continue;
    let values = rule.values;
    const ext = external[rule.id];
    if (rule.source.kind === 'ha') { if (!ext || ext.on !== true) continue; }
    if (rule.source.kind === 'api') { if (!ext || !ext.values) continue; values = ext.values; }
    Object.assign(overlay, values);
    active.push(rule.id);
  }
  return { overlay, active };
}

// When the rule's window next opens or closes, for the status line (searches minute by minute up
// to eight days ahead, which covers every weekly pattern).
function nextChange(rule, now) {
  const open = inWindow(rule, now);
  const t = new Date(now); t.setSeconds(0, 0);
  for (let i = 1; i <= 8 * 24 * 60; i++) {
    t.setMinutes(t.getMinutes() + 1);
    if (inWindow(rule, t) !== open) return { at: new Date(t), opens: !open };
  }
  return null;
}

// Validates a settings API answer: { version: 1, settings: { ... } }, known fields only.
function parseApi(text) {
  let body;
  try { body = JSON.parse(text); } catch { return { error: 'The answer is not JSON.' }; }
  if (!body || typeof body !== 'object' || body.version !== 1) return { error: 'The answer must say "version": 1.' };
  if (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) return { error: 'The answer has no "settings" object.' };
  const unknown = Object.keys(body.settings).filter((k) => !FIELDS.includes(k));
  if (unknown.length) return { error: `Unknown settings in the answer: ${unknown.slice(0, 5).join(', ')}.` };
  const values = cleanValues(body.settings);
  const bad = Object.keys(body.settings).filter((k) => !(k in values));
  if (bad.length) return { error: `Invalid values in the answer for: ${bad.join(', ')}.` };
  if (!Object.keys(values).length) return { error: 'The answer sets nothing.' };
  return { values };
}

function parseHa(text) {
  let body;
  try { body = JSON.parse(text); } catch { return { error: 'Home Assistant did not answer with JSON.' }; }
  if (body?.state === 'on') return { on: true };
  if (body?.state === 'off') return { on: false };
  return { error: `The entity is "${String(body?.state ?? 'missing').slice(0, 20)}", not on or off.` };
}

module.exports = { VERSION, MAX_RULES, FIELDS, LANGS, THEMES, empty, clean, cleanRule, cleanValues, checkUrl, inWindow, resolve, nextChange, parseApi, parseHa, ymd };
