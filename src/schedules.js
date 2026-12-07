'use strict';
// Main-process side of scheduled settings: keeps the schedules in settings.json, asks each rule's
// API or Home Assistant source for its answer, works out the settings to lay over the saved ones,
// and tells the window. The saved settings are never changed by a schedule.

const schedule = require('./core/schedule');

const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 8000;
const tokenKey = (baseUrl) => { try { return `homeAssistantToken:${new URL(baseUrl).origin}`; } catch { return ''; } };

function createSchedules({ handle, send, loadSettings, saveSettings, loadSecrets, saveSecret, fetchImpl = globalThis.fetch, now = () => new Date(), onOverlay = () => {} }) {
  const external = {}; // rule id -> { on } | { values }
  const status = {}; // rule id -> { ok, error, at }
  let generation = 0;
  let current = { overlay: {}, active: [] };
  let tickTimer = null;
  let refreshTimer = null;

  const read = () => schedule.clean(loadSettings().schedules);

  // Reads at most MAX_BYTES of a response; a redirect, an error status or a larger body is refused.
  async function getText(url, headers) {
    const err = schedule.checkUrl(url);
    if (err) throw new Error(err);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, { headers: { Accept: 'application/json', 'User-Agent': 'lockbox-store', ...headers }, redirect: 'manual', signal: ctl.signal });
      if (res.status >= 300 && res.status < 400) throw new Error('The address answered with a redirect, which is not followed.');
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error('The token was not accepted.'), { code: 'AUTH' });
      if (res.status === 429) throw new Error('Too many requests; it will try again at the next refresh.');
      if (res.status !== 200) throw new Error(`The address answered with HTTP ${res.status}.`);
      const len = Number(res.headers.get('content-length') || 0);
      if (len > MAX_BYTES) throw new Error('The answer is larger than 64 KB.');
      const text = await res.text();
      if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('The answer is larger than 64 KB.');
      return text;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('No answer within 8 seconds.');
      if (e.code === 'AUTH' || /^(The |No answer|Too many)/.test(e.message)) throw e;
      throw new Error(`Could not reach the address (${e.message}).`);
    } finally { clearTimeout(timer); }
  }

  async function ask(rule) {
    if (rule.source.kind === 'api') {
      const r = schedule.parseApi(await getText(rule.source.url, {}));
      if (r.error) throw new Error(r.error);
      return { values: r.values };
    }
    const token = loadSecrets()[tokenKey(rule.source.baseUrl)];
    if (!token) throw Object.assign(new Error('No Home Assistant token is saved for this address. Add one in the schedule.'), { code: 'TOKEN' });
    const base = rule.source.baseUrl.replace(/\/+$/, '');
    const r = schedule.parseHa(await getText(`${base}/api/states/${encodeURIComponent(rule.source.entity)}`, { Authorization: `Bearer ${token}` }));
    if (r.error) throw new Error(r.error);
    return { on: r.on };
  }

  // Asks every enabled external rule. An answer from an older round never replaces a newer one.
  async function refresh({ all = false } = {}) {
    const gen = ++generation;
    // Only rules in their time window are asked: a closed window needs no answer, and a source
    // that is down outside the window is not worth an alert.
    const t = now();
    const rules = read().rules.filter((r) => r.enabled && r.source.kind !== 'local' && (all || schedule.inWindow(r, t)));
    const failures = [];
    await Promise.all(rules.map(async (rule) => {
      try {
        const ans = await ask(rule);
        if (gen !== generation) return;
        external[rule.id] = ans;
        status[rule.id] = { ok: true, error: '', at: Date.now(), on: ans.on };
      } catch (e) {
        if (gen !== generation) return;
        // Keep the last valid answer; a failure never turns a schedule on.
        if (e.code === 'TOKEN' || e.code === 'AUTH') delete external[rule.id];
        const before = status[rule.id];
        status[rule.id] = { ok: false, error: e.message, at: Date.now(), code: e.code || '' };
        // Alert once per failure; the same unchanged failure is shown in the list, not alerted again.
        if (!before || before.ok || before.error !== e.message) failures.push({ id: rule.id, label: rule.label, error: e.message });
      }
    }));
    if (gen !== generation) return { stale: true };
    for (const id of Object.keys(external)) if (!rules.some((r) => r.id === id)) delete external[id];
    for (const id of Object.keys(status)) if (!rules.some((r) => r.id === id)) delete status[id];
    apply();
    if (failures.length) send('schedules:failed', failures);
    return { failures };
  }

  let askedOpen = new Set();
  function apply() {
    const t = now();
    const s = read();
    // A source rule whose window has just opened is asked straight away instead of at the next refresh.
    const open = new Set(s.rules.filter((r) => r.enabled && r.source.kind !== 'local' && schedule.inWindow(r, t)).map((r) => r.id));
    const opened = [...open].some((id) => !askedOpen.has(id));
    const closed = [...askedOpen].some((id) => !open.has(id));
    askedOpen = open;
    if (opened || closed) setTimeout(() => { refresh().catch(() => {}); }, 0);
    const next = schedule.resolve(s, t, external);
    const changed = JSON.stringify(next) !== JSON.stringify(current);
    current = next;
    if (changed) { send('schedules:overlay', current); onOverlay(current); }
    return current;
  }

  function view() {
    const s = read();
    const t = now();
    return {
      schedules: s,
      overlay: current.overlay,
      active: current.active,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time',
      rules: s.rules.map((r) => {
        const nc = schedule.nextChange(r, t);
        return { id: r.id, open: schedule.inWindow(r, t), next: nc ? { at: nc.at.toISOString(), opens: nc.opens } : null, status: status[r.id] || null, tokenSaved: r.source.kind === 'ha' ? Boolean(loadSecrets()[tokenKey(r.source.baseUrl)]) : undefined };
      }),
    };
  }

  async function save(schedules) {
    const s = schedule.clean(schedules);
    await saveSettings({ schedules: s });
    restartRefresh();
    await refresh();
    return view();
  }

  function restartRefresh() {
    clearInterval(refreshTimer);
    refreshTimer = setInterval(() => { refresh().catch(() => {}); }, read().refreshMinutes * 60 * 1000);
    refreshTimer.unref?.();
  }

  function newId() { return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`; }

  function register() {
    handle('schedules:get', async () => view());
    handle('schedules:save-rule', async ({ rule, token }) => {
      const c = schedule.cleanRule(rule, { id: newId() });
      if (c.error) { const e = new Error(c.error); e.code = c.field; throw e; }
      if (c.rule.source.kind === 'ha' && typeof token === 'string' && token) await saveSecret(tokenKey(c.rule.source.baseUrl), token.slice(0, 1000));
      const s = read();
      const i = s.rules.findIndex((r) => r.id === c.rule.id);
      if (i >= 0) s.rules[i] = c.rule; else if (s.rules.length >= schedule.MAX_RULES) throw new Error(`At most ${schedule.MAX_RULES} schedules.`); else s.rules.push(c.rule);
      return save(s);
    });
    handle('schedules:remove', async ({ id }) => { const s = read(); s.rules = s.rules.filter((r) => r.id !== id); delete external[id]; delete status[id]; return save(s); });
    handle('schedules:move', async ({ id, by }) => {
      const s = read();
      const i = s.rules.findIndex((r) => r.id === id);
      const j = i + (by < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= s.rules.length) return view();
      [s.rules[i], s.rules[j]] = [s.rules[j], s.rules[i]];
      return save(s);
    });
    handle('schedules:toggle', async ({ id, enabled }) => { const s = read(); const r = s.rules.find((x) => x.id === id); if (r) r.enabled = enabled === true; return save(s); });
    handle('schedules:refresh-minutes', async ({ minutes }) => { const s = read(); s.refreshMinutes = Math.min(60, Math.max(1, Math.round(Number(minutes) || 5))); return save(s); });
    // Check sources now also asks sources whose window is closed, so a new token or address can be tested.
    handle('schedules:refresh', async () => { await refresh({ all: true }); return view(); });
    handle('schedules:forget-token', async ({ baseUrl }) => { const k = tokenKey(baseUrl); if (k) await saveSecret(k, ''); await refresh(); return view(); });
  }

  function start() {
    apply();
    restartRefresh();
    refresh().catch(() => {});
    // Windows open and close on the minute; check every 20 seconds.
    tickTimer = setInterval(apply, 20000);
    tickTimer.unref?.();
  }
  function stop() { clearInterval(tickTimer); clearInterval(refreshTimer); }

  return { register, start, stop, refresh, apply, view, overlay: () => current.overlay };
}

module.exports = { createSchedules, tokenKey };
