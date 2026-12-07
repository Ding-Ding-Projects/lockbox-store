'use strict';
// "Update coming soon": watches the public release build on GitHub and turns it
// into a view the window can draw. It only reads. It never downloads, installs or
// restarts anything and never changes the automatic-update choice.
//
// Sources, all from the public build record of this repository:
//   runs of release.yml, the jobs and steps of one run, check-run annotations,
//   the commits between the installed build and the coming one, and (only when
//   the GitHub CLI is signed in on this computer) a finished job's log.
// The token, when there is one, stays in the main process.

const REPO = 'Ding-Ding-Projects/lockbox-store';
const API = 'https://api.github.com';
const WORKFLOW = 'release.yml';
const POLL_BUSY = 90 * 1000; // a build is on the way
const POLL_IDLE = 15 * 60 * 1000; // nothing on the way
const MAX_LOG_LINES = 2000;
const MAX_CONTENTS = 30;

const IN_FLIGHT = new Set(['queued', 'in_progress', 'waiting', 'requested', 'pending']);

// "0.2.19" -> 19. The release workflow numbers builds 0.2.<run number>.
function buildNumber(version) {
  const m = /^\d+\.\d+\.(\d+)$/.exec(String(version || '').trim());
  return m ? Number(m[1]) : 0;
}
function versionFor(currentVersion, runNumber) {
  const m = /^(\d+\.\d+)\./.exec(String(currentVersion || '0.2.0'));
  return `${m ? m[1] : '0.2'}.${runNumber}`;
}

const ms = (iso) => (iso ? Date.parse(iso) : NaN);
const duration = (a, b) => { const d = ms(b) - ms(a); return Number.isFinite(d) && d >= 0 ? d : null; };

function stepState(s) {
  if (s.status === 'completed') {
    if (s.conclusion === 'success') return 'done';
    if (s.conclusion === 'skipped') return 'skipped';
    if (s.conclusion === 'cancelled') return 'cancelled';
    return 'failed';
  }
  if (s.status === 'in_progress') return 'running';
  return 'waiting';
}

function median(nums) {
  const a = nums.filter((n) => Number.isFinite(n) && n > 0).sort((x, y) => x - y);
  if (!a.length) return null;
  const mid = a.length >> 1;
  return a.length % 2 ? a[mid] : Math.round((a[mid - 1] + a[mid]) / 2);
}

// Earlier successful builds give the estimate. Labelled as an estimate in the window.
function estimate(runs) {
  const done = runs.filter((r) => r.status === 'completed' && r.conclusion === 'success').slice(0, 5);
  const m = median(done.map((r) => duration(r.run_started_at, r.updated_at)));
  return m ? { ms: m, from: done.length } : null;
}

function counts(items) {
  const c = { done: 0, running: 0, waiting: 0, failed: 0, skipped: 0 };
  for (const it of items) {
    const k = it.state === 'cancelled' ? 'failed' : it.state;
    if (k in c) c[k] += 1;
  }
  return c;
}

function annotationLevel(a) {
  const l = String(a.annotation_level || '').toLowerCase();
  return l === 'failure' ? 'failure' : l === 'warning' ? 'warning' : 'notice';
}

// Turns raw GitHub records into the view. Pure, so it is tested without a network.
function buildView({ currentVersion, runs = [], jobs = [], annotations = [], commits = null, log = null, logNote = '', now = Date.now(), error = null }) {
  const current = buildNumber(currentVersion);
  if (error) return { state: error.kind, message: error.message || '', retryAt: error.retryAt || 0, current: currentVersion };
  const newer = runs.filter((r) => Number(r.run_number) > current).sort((a, b) => b.run_number - a.run_number);
  if (!newer.length) return { state: 'none', current: currentVersion };
  const flying = newer.find((r) => IN_FLIGHT.has(r.status));
  const latest = newer[0];
  // A queued or running build that a newer push has overtaken is "replaced".
  const run = flying || latest;
  let state;
  if (IN_FLIGHT.has(run.status)) state = 'running';
  else if (run.conclusion === 'success') state = 'published';
  else if (run.conclusion === 'cancelled') state = 'replaced';
  else state = 'failed';
  const overtaken = newer.find((r) => r.run_number > run.run_number);
  if (overtaken && state !== 'published') state = 'replaced';

  const est = estimate(runs);
  const started = run.run_started_at || run.created_at;
  const elapsed = Math.max(0, (state === 'running' ? now : ms(run.updated_at)) - ms(started)) || 0;

  const jobRows = jobs.map((j) => {
    const steps = (j.steps || []).map((s) => ({
      number: s.number,
      name: s.name,
      state: stepState(s),
      startedAt: s.started_at || null,
      ms: s.status === 'completed' ? duration(s.started_at, s.completed_at) : s.started_at ? Math.max(0, now - ms(s.started_at)) : null,
    }));
    const done = steps.filter((s) => ['done', 'skipped', 'failed', 'cancelled'].includes(s.state)).length;
    return {
      id: j.id,
      name: j.name,
      state: stepState(j),
      runner: j.runner_name || j.labels?.join(', ') || '',
      startedAt: j.started_at || null,
      ms: j.status === 'completed' ? duration(j.started_at, j.completed_at) : j.started_at ? Math.max(0, now - ms(j.started_at)) : null,
      url: j.html_url || '',
      // Real progress: steps finished out of steps. No step list means no number.
      progress: steps.length ? done / steps.length : null,
      steps,
    };
  });
  const allSteps = jobRows.flatMap((j) => j.steps.map((s) => ({ ...s, job: j.name })));
  const runningStep = allSteps.find((s) => s.state === 'running') || null;

  // Stalled: running far longer than earlier builds took, or no step moved for 20 minutes.
  let stalled = false;
  if (state === 'running') {
    const lastMove = Math.max(...allSteps.map((s) => ms(s.startedAt)).filter(Number.isFinite), ms(started));
    if (est && elapsed > est.ms * 3) stalled = true;
    if (Number.isFinite(lastMove) && now - lastMove > 20 * 60 * 1000) stalled = true;
  }

  const problems = annotations
    .map((a) => ({
      level: annotationLevel(a),
      job: a.job || '',
      jobUrl: a.jobUrl || '',
      title: a.title || '',
      message: String(a.message || '').slice(0, 2000),
      details: String(a.raw_details || '').slice(0, 4000),
      path: a.path || '',
      line: a.start_line || null,
      at: a.at || null,
    }))
    .map((p, i) => ({ ...p, order: i }))
    .sort((x, y) => (ms(y.at) || 0) - (ms(x.at) || 0) || y.order - x.order);
  // A failed run leads with its first problem: the earliest failure.
  const fails = problems.filter((p) => p.level === 'failure');
  const lead = fails.length ? fails.reduce((a, b) => ((ms(b.at) || 0) < (ms(a.at) || 0) || ((ms(b.at) || 0) === (ms(a.at) || 0) && b.order < a.order) ? b : a)) : null;

  const left = state === 'running' && est ? Math.max(0, est.ms - elapsed) : null;
  return {
    state,
    stalled,
    current: currentVersion,
    coming: versionFor(currentVersion, run.run_number),
    runNumber: run.run_number,
    title: run.display_title || '',
    sha: String(run.head_sha || '').slice(0, 7),
    url: run.html_url || '',
    startedAt: started || null,
    elapsed,
    estimate: est ? { leftMs: left, totalMs: est.ms, from: est.from } : null,
    replacedBy: overtaken ? versionFor(currentVersion, overtaken.run_number) : '',
    jobs: jobRows,
    counts: { jobs: counts(jobRows), steps: counts(allSteps) },
    runningStep: runningStep ? { name: runningStep.name, job: runningStep.job } : null,
    problems,
    lead: state === 'failed' ? lead : null,
    contents: commits ? commits.slice(0, MAX_CONTENTS).map((c) => ({ sha: String(c.sha || '').slice(0, 7), subject: String(c.commit?.message || '').split('\n')[0].slice(0, 200) })) : null,
    log: log ? log.slice(-MAX_LOG_LINES) : null,
    logNote,
  };
}

// Public record lines for the console when the full log is not available:
// one line per step start and finish, stamped with the record's own times.
function timelineLog(jobs) {
  const lines = [];
  for (const j of jobs) {
    for (const s of j.steps || []) {
      if (s.started_at) lines.push({ at: s.started_at, text: `▶ ${j.name} › ${s.name}` });
      if (s.completed_at && s.status === 'completed') {
        const bad = !['success', 'skipped'].includes(s.conclusion);
        lines.push({ at: s.completed_at, text: `${bad ? '\u001b[31m✗' : s.conclusion === 'skipped' ? '\u001b[90m↷' : '\u001b[32m✓'} ${j.name} › ${s.name} (${s.conclusion})\u001b[0m`, problem: bad });
      }
    }
  }
  return lines.sort((a, b) => ms(a.at) - ms(b.at));
}

// A downloaded job log: "2026-12-07T08:40:27.1234567Z text". Lines marked
// "##[error]" are problems for the jump button.
function parseLog(text) {
  return String(text || '').split(/\r?\n/).filter(Boolean).slice(-MAX_LOG_LINES).map((raw) => {
    const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z)\s?(.*)$/.exec(raw);
    const body = m ? m[2] : raw;
    return { at: m ? m[1] : null, text: body, problem: /##\[error\]|\berror\b:/i.test(body) };
  });
}

function createBuildWatch({ currentVersion, fetchImpl = globalThis.fetch, token = async () => '', send = () => {}, now = () => Date.now(), repo = REPO, api = API }) {
  const etags = new Map();
  const bodies = new Map();
  const commitCache = new Map();
  const annCache = new Map();
  const logCache = new Map();
  let view = { state: 'none', current: currentVersion };
  let timer = null;
  let stopped = false;

  async function get(path, { accept = 'application/vnd.github+json', raw = false, auth = true } = {}) {
    const headers = { Accept: accept, 'User-Agent': 'lockbox-store', 'X-GitHub-Api-Version': '2022-11-28' };
    const tok = auth ? await token().catch(() => '') : '';
    if (tok) headers.Authorization = `Bearer ${tok}`;
    if (!raw && etags.has(path)) headers['If-None-Match'] = etags.get(path);
    const r = await fetchImpl(`${api}${path}`, { headers, redirect: 'follow' });
    if (r.status === 304) return bodies.get(path);
    if (r.status === 403 || r.status === 429) {
      const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000 || now() + 15 * 60 * 1000;
      const e = new Error('GitHub limits how often this check can run.');
      e.kind = 'limited'; e.retryAt = reset; e.status = r.status;
      throw e;
    }
    if (!r.ok) { const e = new Error(`GitHub answered ${r.status}.`); e.status = r.status; throw e; }
    if (raw) return r.text();
    const body = await r.json();
    const tag = r.headers.get('etag');
    if (tag) { etags.set(path, tag); bodies.set(path, body); }
    return body;
  }

  async function refresh() {
    let next;
    try {
      const runs = (await get(`/repos/${repo}/actions/workflows/${WORKFLOW}/runs?branch=main&per_page=10`)).workflow_runs || [];
      const current = buildNumber(currentVersion);
      const newer = runs.filter((r) => r.run_number > current).sort((a, b) => b.run_number - a.run_number);
      const run = newer.find((r) => IN_FLIGHT.has(r.status)) || newer[0];
      let jobs = []; let annotations = []; let commits = null; let log = null; let logNote = '';
      if (run) {
        jobs = (await get(`/repos/${repo}/actions/runs/${run.id}/jobs?per_page=30`)).jobs || [];
        for (const j of jobs) {
          const finished = j.status === 'completed';
          if (!finished && !(j.steps || []).some((s) => s.conclusion === 'failure')) continue;
          if (!annCache.has(j.id) || !finished) {
            const list = await get(`/repos/${repo}/check-runs/${j.id}/annotations?per_page=50`).catch(() => []);
            annCache.set(j.id, (Array.isArray(list) ? list : []).map((a) => ({ ...a, job: j.name, jobUrl: j.html_url, at: j.completed_at || j.started_at })));
          }
          annotations.push(...annCache.get(j.id));
        }
        if (!commitCache.has(run.head_sha)) {
          const base = `v${currentVersion}`;
          const cmp = await get(`/repos/${repo}/compare/${encodeURIComponent(base)}...${run.head_sha}`).catch(() => null);
          commitCache.set(run.head_sha, cmp && Array.isArray(cmp.commits) ? cmp.commits.slice().reverse() : null);
        }
        commits = commitCache.get(run.head_sha);
        // Full console log: only for a finished job, and only with a GitHub sign-in,
        // because GitHub publishes job logs to signed-in readers only.
        const tok = await token().catch(() => '');
        const doneJob = [...jobs].reverse().find((j) => j.status === 'completed');
        if (!tok) logNote = 'signin';
        else if (!doneJob) logNote = 'running';
        else {
          if (!logCache.has(doneJob.id)) {
            const text = await get(`/repos/${repo}/actions/jobs/${doneJob.id}/logs`, { raw: true }).catch(() => null);
            logCache.set(doneJob.id, text == null ? null : parseLog(text));
          }
          log = logCache.get(doneJob.id);
          if (!log) logNote = 'unavailable';
          else if (log.length >= MAX_LOG_LINES) logNote = 'truncated';
        }
        if (!log) log = timelineLog(jobs);
      }
      next = buildView({ currentVersion, runs, jobs, annotations, commits, log, logNote, now: now() });
    } catch (err) {
      const offline = /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|network/i.test(String(err && (err.cause?.code || err.message)));
      next = buildView({ currentVersion, error: { kind: err.kind || (offline ? 'offline' : 'unknown'), message: offline ? '' : String(err.message || err).slice(0, 200), retryAt: err.retryAt || 0 } });
    }
    view = next;
    send(view);
    return view;
  }

  function schedule() {
    clearTimeout(timer);
    if (stopped) return;
    const wait = view.state === 'running' ? POLL_BUSY
      : view.state === 'limited' && view.retryAt ? Math.max(60 * 1000, view.retryAt - now())
      : POLL_IDLE;
    timer = setTimeout(async () => { await refresh(); schedule(); }, wait);
    if (timer.unref) timer.unref();
  }

  return {
    get: () => view,
    async start() { stopped = false; await refresh(); schedule(); return view; },
    async refresh() { const v = await refresh(); schedule(); return v; },
    stop() { stopped = true; clearTimeout(timer); },
  };
}

module.exports = { createBuildWatch, buildView, buildNumber, versionFor, estimate, timelineLog, parseLog, median, POLL_BUSY, POLL_IDLE, REPO };
