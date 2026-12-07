'use strict';
/* global RegexBuilder, el, t, tf, $, api, call, fmtMs, notify, setSetting, state */
// Update coming soon. Draws the release build that is on its way, from the view
// the main process reads off the public build record. It only shows: nothing here
// downloads, installs or restarts, and nothing changes Automatic updates.
(() => {
const cs = { view: { state: 'off' }, following: true, open: new Set(), lastStep: '', toldPublished: '' };
const ICON = { done: '✓', running: '◐', waiting: '○', failed: '✕', skipped: '↷', cancelled: '⊘' };
const at24 = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour12: false }) : '');
const dur = (n) => (Number.isFinite(n) && n != null ? fmtMs(n) : '');

// SGR colours in a log line become classes; every other escape code is dropped.
function ansi(text) {
  const out = [];
  let cls = [];
  const re = /\u001b\[([\d;]*)m/g;
  let last = 0; let m;
  const clean = (s) => s.replace(/\u001b\[[\d;?]*[A-Za-z]/g, '');
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(el('span', { class: cls.join(' ') || null }, clean(text.slice(last, m.index))));
    for (const c of (m[1] || '0').split(';').map(Number)) {
      if (c === 0) cls = [];
      else if (c === 1) cls.push('ansi-b');
      else if ((c >= 30 && c <= 37) || (c >= 90 && c <= 97)) cls = cls.filter((x) => !/^ansi-\d/.test(x)).concat(`ansi-${c}`);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(el('span', { class: cls.join(' ') || null }, clean(text.slice(last))));
  return out;
}

function chip(st) { return el('span', { class: `cs-chip st-${st}` }, el('span', { 'aria-hidden': 'true' }, ICON[st] || '•'), ' ', t(`csSt_${st}`)); }
function bar(st, progress, label) {
  const determinate = Number.isFinite(progress);
  const pct = st === 'done' || st === 'skipped' ? 100 : determinate ? Math.round(progress * 100) : null;
  return el('div', { class: `cs-bar st-${st}${pct == null && st === 'running' ? ' wave' : ''}`, role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': pct == null ? null : String(pct) },
    el('span', { style: `width:${pct == null ? (st === 'running' ? 100 : 0) : pct}%` }));
}
function countRow(label, c) {
  return el('div', { class: 'cs-counts' }, el('span', { class: 'cs-count-label' }, label),
    ['done', 'running', 'waiting', 'failed', 'skipped'].map((k) => el('span', { class: `cs-count st-${k}` }, el('b', {}, String(c[k])), ' ', t(`csSt_${k}`))));
}
function link(url, text) { return el('button', { class: 'btn text cs-link', type: 'button', onclick: () => call(api.openExternal(url)).catch(() => {}) }, text, ' ↗'); }

function header(v) {
  const titles = { running: v.stalled ? 'csStalled' : 'csComing', failed: 'csFailed', replaced: 'csReplaced', published: 'csPublished' };
  return el('div', { class: 'cs-head' },
    el('span', { class: `cs-mark${v.state === 'failed' ? ' bad' : ''}`, 'aria-hidden': 'true' }, v.state === 'failed' ? '!' : v.state === 'published' ? '✓' : '⇡'),
    el('div', { class: 'cs-titles' },
      el('h4', {}, tf(titles[v.state] || 'csComing', { v: v.coming })),
      el('p', { class: 'cs-sub' }, v.title ? `${v.title} · ${v.sha}` : v.sha)),
    v.demo ? el('span', { class: 'tag' }, t('csDemo')) : null,
    v.state === 'running' ? chip(v.stalled ? 'stalled' : 'running') : chip(v.state === 'replaced' ? 'cancelled' : v.state === 'published' ? 'done' : 'failed'),
    v.url ? link(v.url, t('csOpenRun')) : null);
}

function meta(v) {
  const parts = [];
  if (v.startedAt) parts.push(tf('csStarted', { time: at24(v.startedAt) }));
  if (v.elapsed) parts.push(tf(v.state === 'running' ? 'csRunning' : 'csTook', { d: dur(v.elapsed) }));
  if (v.state === 'running' && v.estimate) parts.push(v.estimate.leftMs > 0 ? tf('csEstimate', { d: dur(v.estimate.leftMs), n: v.estimate.from }) : tf('csEstimateOver', { n: v.estimate.from }));
  if (v.state === 'running' && !v.estimate) parts.push(t('csNoEstimate'));
  if (v.runningStep) parts.push(tf('csNow', { step: v.runningStep.name }));
  return el('p', { class: 'cs-meta' }, parts.join(' · '));
}

// Whole run: one segment per step, in order.
function segments(v) {
  const steps = v.jobs.flatMap((j) => j.steps);
  if (!steps.length) return null;
  return el('div', { class: 'cs-seg', role: 'img', 'aria-label': tf('csSegLabel', { done: v.counts.steps.done, total: steps.length }) },
    steps.map((s) => el('span', { class: `st-${s.state}`, title: `${s.name}: ${t(`csSt_${s.state}`)}` })));
}

function jobCard(j) {
  const openKey = `job-${j.id}`;
  const det = el('details', { class: 'cs-job', open: cs.open.has(openKey) || j.state === 'running' || j.state === 'failed' ? true : null, ontoggle: (e) => { if (e.target.open) cs.open.add(openKey); else cs.open.delete(openKey); } },
    el('summary', {},
      el('span', { class: `cs-ico st-${j.state}`, 'aria-hidden': 'true' }, ICON[j.state]),
      el('span', { class: 'cs-job-name' }, j.name),
      chip(j.state),
      el('span', { class: 'cs-dim' }, [j.runner ? tf('csRunner', { r: j.runner }) : null, j.startedAt ? at24(j.startedAt) : null, dur(j.ms)].filter(Boolean).join(' · ')),
      bar(j.state, j.progress, tf('csJobBar', { name: j.name }))),
    el('ol', { class: 'cs-steps' }, j.steps.map((s) => el('li', { class: `st-${s.state}` },
      el('span', { class: `cs-ico st-${s.state}`, 'aria-hidden': 'true' }, ICON[s.state]),
      el('span', { class: 'cs-step-name' }, s.name),
      chip(s.state),
      el('span', { class: 'cs-dim' }, [s.startedAt ? at24(s.startedAt) : null, dur(s.ms)].filter(Boolean).join(' · ')),
      bar(s.state, s.state === 'running' ? null : undefined, tf('csJobBar', { name: s.name }))))),
    j.url ? link(j.url, t('csOpenJob')) : null);
  return det;
}

function problemList(v) {
  if (!v.problems.length) return el('p', { class: 'cs-dim' }, t('csNoProblems'));
  return el('ul', { class: 'cs-problems' }, v.problems.map((p) => el('li', { class: `lvl-${p.level}` },
    el('details', {},
      el('summary', {}, el('span', { class: `cs-lvl lvl-${p.level}` }, t(`csLvl_${p.level}`)), ' ',
        el('span', { class: 'cs-pmsg' }, p.title || p.message.split('\n')[0]),
        el('span', { class: 'cs-dim' }, [p.job, p.path ? `${p.path}${p.line ? `:${p.line}` : ''}` : p.line ? tf('csLine', { n: p.line }) : null].filter(Boolean).join(' · '))),
      el('pre', { class: 'cs-excerpt' }, ansi(p.details || p.message)),
      p.jobUrl ? link(p.jobUrl, t('csOpenLine')) : null))));
}

// Built once and reused, so the search, the regex builder and the scroll position survive each refresh.
function consoleBox(v) {
  if (!cs.consoleEl) {
    const input = el('input', { id: 'cs-search', type: 'search', placeholder: t('csSearchLog'), 'aria-label': t('csSearchLog') });
    const rxBtn = el('button', { class: 'icon-btn', id: 'cs-regex-btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'cs-regex', title: t('csRegex') }, '.*');
    const panel = el('div', { class: 'regex-panel', id: 'cs-regex', hidden: true });
    const tools = el('div', { class: 'cs-console-tools' },
      el('div', { class: 'search-wrap' }, input, rxBtn),
      el('button', { class: 'btn tonal', type: 'button', id: 'cs-jump', onclick: jumpToProblem }, t('csJump')),
      el('button', { class: 'btn tonal', type: 'button', id: 'cs-copy', onclick: copyLog }, t('csCopy')),
      el('button', { class: 'btn text', type: 'button', id: 'cs-follow', hidden: true, onclick: () => { cs.following = true; follow(); } }, t('csFollow')));
    const note = el('p', { class: 'cs-lognote', id: 'cs-lognote' });
    const box = el('div', { class: 'cs-console', id: 'cs-console', tabindex: '0', role: 'log', 'aria-label': t('csConsole'), onscroll: onScroll });
    cs.consoleEl = el('div', { class: 'cs-console-wrap' }, tools, panel, note, box);
    cs.rx = new RegexBuilder(panel, rxBtn, input, () => drawLines());
  }
  const note = cs.consoleEl.querySelector('#cs-lognote');
  note.hidden = !v.logNote;
  note.textContent = v.logNote ? t(`csLog_${v.logNote}`) : '';
  return cs.consoleEl;
}
function lines() { return cs.view.log || []; }
function drawLines() {
  const box = $('#cs-console');
  if (!box) return;
  const m = cs.rx ? cs.rx.matcher() : (() => true);
  const shown = lines().filter((l) => m(l.text.replace(/\u001b\[[\d;]*m/g, '')));
  box.replaceChildren(...shown.map((l, i) => el('div', { class: `cs-line${l.problem ? ' problem' : ''}`, 'data-i': String(i) },
    el('span', { class: 'cs-ts' }, l.at ? at24(l.at) : ''), el('span', { class: 'cs-txt' }, ansi(l.text)))));
  if (!shown.length) box.append(el('div', { class: 'cs-line cs-dim' }, t(lines().length ? 'csNoMatch' : 'csLogEmpty')));
  follow();
}
function follow() {
  const box = $('#cs-console');
  if (box && cs.following) { cs.auto = true; box.scrollTop = box.scrollHeight; }
  const btn = $('#cs-follow'); if (btn) btn.hidden = cs.following;
}
function onScroll(e) {
  if (cs.auto) { cs.auto = false; return; }
  const b = e.target;
  const atEnd = b.scrollHeight - b.scrollTop - b.clientHeight < 8;
  if (cs.following !== atEnd) { cs.following = atEnd; const btn = $('#cs-follow'); if (btn) btn.hidden = atEnd; }
}
function jumpToProblem() {
  const first = $('#cs-console .cs-line.problem');
  if (!first) { notify({ body: t('csNoProblemLine'), toastIt: true }); return; }
  cs.following = false; follow();
  first.scrollIntoView({ block: 'center' });
  first.classList.add('flash');
  first.setAttribute('tabindex', '-1'); first.focus();
}
async function copyLog() {
  const text = lines().map((l) => `${l.at || ''} ${l.text.replace(/\u001b\[[\d;]*m/g, '')}`.trim()).join('\n');
  try { await navigator.clipboard.writeText(text); notify({ body: tf('csCopied', { n: lines().length }), kind: 'success' }); } catch { notify({ body: t('csCopyFailed'), kind: 'warning' }); }
}

function render() {
  const v = cs.view;
  const block = $('#cs-block');
  if (!block) return;
  const visible = !['off', 'none'].includes(v.state) && state.settings.buildWatch !== false;
  block.hidden = !visible;
  if (!visible) { block.replaceChildren(); return; }
  if (['offline', 'unknown', 'limited'].includes(v.state)) {
    block.replaceChildren(el('div', { class: 'cs-head' }, el('span', { class: 'cs-mark dim', 'aria-hidden': 'true' }, '?'),
      el('div', { class: 'cs-titles' }, el('h4', {}, t(`csState_${v.state}`)),
        el('p', { class: 'cs-sub' }, v.state === 'limited' && v.retryAt ? tf('csRetryAt', { time: at24(new Date(v.retryAt).toISOString()) }) : v.message || t(`csStateHelp_${v.state}`))),
      el('button', { class: 'btn tonal', type: 'button', onclick: refresh }, t('csRetry'))));
    return;
  }
  const kids = [header(v), meta(v)];
  if (v.state === 'published') kids.push(el('div', { class: 'cs-published' }, el('p', {}, tf('csPublishedHelp', { v: v.coming })),
    el('button', { class: 'btn filled', type: 'button', onclick: () => $('#update-check').click() }, t('updateCheck'))));
  if (v.state === 'replaced' && v.replacedBy) kids.push(el('p', { class: 'cs-replaced' }, tf('csReplacedBy', { v: v.coming, by: v.replacedBy })));
  if (v.lead) kids.push(el('div', { class: 'cs-lead', role: 'alert' }, el('strong', {}, t('csFirstProblem')), ' ', v.lead.message.split('\n')[0], v.lead.jobUrl ? link(v.lead.jobUrl, t('csOpenLine')) : null));
  kids.push(segments(v), countRow(t('csJobs'), v.counts.jobs), countRow(t('csSteps'), v.counts.steps));
  kids.push(el('details', { class: 'cs-sec', id: 'cs-jobs-sec', open: cs.jobsOpen !== false ? true : null, ontoggle: (e) => { cs.jobsOpen = e.target.open; } }, el('summary', {}, tf('csJobsSteps', { n: v.jobs.length })), el('div', { class: 'cs-jobs' }, v.jobs.map(jobCard))));
  kids.push(el('details', { class: 'cs-sec', open: v.problems.length ? true : null }, el('summary', {}, tf('csProblems', { n: v.problems.length })), problemList(v)));
  kids.push(el('details', { class: 'cs-sec', id: 'cs-console-sec', open: cs.consoleOpen !== false ? true : null, ontoggle: (e) => { cs.consoleOpen = e.target.open; } }, el('summary', {}, t('csConsole')), consoleBox(v)));
  kids.push(el('details', { class: 'cs-sec' }, el('summary', {}, t('csContents')),
    v.contents ? (v.contents.length ? el('ul', { class: 'cs-contents' }, v.contents.map((c) => el('li', {}, el('code', {}, c.sha), ' ', c.subject))) : el('p', { class: 'cs-dim' }, t('csContentsNone'))) : el('p', { class: 'cs-dim' }, t('csContentsUnknown'))));
  const focused = document.activeElement;
  block.replaceChildren(...kids.filter(Boolean));
  if (focused && cs.consoleEl && cs.consoleEl.contains(focused)) focused.focus();
  drawLines();
}

function announce(v) {
  const live = $('#cs-live');
  if (!live) return;
  const step = v.runningStep ? `${v.runningStep.job} › ${v.runningStep.name}` : '';
  if (v.state === 'running' && step && step !== cs.lastStep) live.textContent = tf('csAnnounceStep', { step, v: v.coming });
  if (v.state !== 'running' && cs.lastState === 'running') live.textContent = tf(`csAnnounce_${v.state}`, { v: v.coming });
  cs.lastStep = step;
  cs.lastState = v.state;
}

function show(v) {
  if (!v) return;
  cs.view = v;
  announce(v);
  if (v.state === 'published' && cs.toldPublished !== v.coming && cs.lastSeenRunning === v.coming) {
    cs.toldPublished = v.coming;
    notify({ title: t('csNotifyTitle'), body: tf('csPublishedHelp', { v: v.coming }), kind: 'success' });
  }
  if (v.state === 'running') cs.lastSeenRunning = v.coming;
  render();
}
async function refresh() { if (api.build) show(await call(api.build.refresh()).catch(() => cs.view)); }

if (api.build) {
  api.build.onState(show);
  call(api.build.get()).then(show).catch(() => {});
}
$('#s-buildwatch').addEventListener('change', (e) => setSetting({ buildWatch: e.target.checked }));
window.comingSoon = { render, sync: () => {
  $('#s-buildwatch').checked = state.settings.buildWatch !== false;
  // A language change rebuilds the console labels; the search text is kept.
  if (cs.lang !== state.settings.language && cs.consoleEl) { const q = $('#cs-search')?.value || ''; cs.consoleEl = null; cs.lang = state.settings.language; render(); const i = $('#cs-search'); if (i) i.value = q; drawLines(); return; }
  cs.lang = state.settings.language;
  render();
} };
// Test and screenshot runs draw a demonstration view; they never reach GitHub.
if (api.isE2E || api.isCapture) {
  window.__comingSoon = (v) => show(v);
  // Demonstration views for screenshots and tests, marked as such in the block.
  window.__comingSoonDemo = (kind) => {
    const now = Date.now();
    const iso = (min) => new Date(now + min * 60000).toISOString();
    const failed = kind === 'failed';
    const names = ['Set up job', 'Check out the source', 'Set up Node.js', 'Install packages', 'Set build version', 'Build the installer', 'Publish release', 'Post set up Node.js', 'Post check out'];
    const steps = names.map((name, i) => {
      const st = failed ? (i < 5 ? 'done' : i === 5 ? 'failed' : 'skipped') : (i < 5 ? 'done' : i === 5 ? 'running' : 'waiting');
      return { number: i + 1, name, state: st, startedAt: i <= 5 ? iso(-6 + i * 0.4) : null, ms: st === 'done' ? (i === 3 ? 13000 : 2000 + i * 900) : st === 'running' ? 3 * 60000 + 8000 : st === 'failed' ? 2 * 60000 + 41000 : null };
    });
    const c = (list) => ({ done: list.filter((x) => x.state === 'done').length, running: list.filter((x) => x.state === 'running').length, waiting: list.filter((x) => x.state === 'waiting').length, failed: list.filter((x) => x.state === 'failed').length, skipped: list.filter((x) => x.state === 'skipped').length });
    const job = { id: 1, name: 'installer', state: failed ? 'failed' : 'running', runner: 'windows-latest (hosted)', startedAt: iso(-6), ms: 6 * 60000, url: '', progress: 5 / 9, steps };
    const log = [
      ...names.slice(0, 5).flatMap((n, i) => [{ at: iso(-6 + i * 0.4), text: `▶ installer › ${n}` }, { at: iso(-5.8 + i * 0.4), text: `[32m✓ installer › ${n} (success)[0m` }]),
      { at: iso(-4), text: '▶ installer › Build the installer' },
      { at: iso(-3.9), text: '[36m❯ Packaging application for platform win32 / x64[0m' },
      { at: iso(-3.2), text: '[36m❯ Making distributables: squirrel[0m' },
      ...(failed ? [{ at: iso(-1.3), text: '[31m##[error]Squirrel could not write LockboxStoreSetup.exe: the disk is full.[0m', problem: true }, { at: iso(-1.3), text: '[31m✗ installer › Build the installer (failure)[0m', problem: true }] : []),
    ];
    show({
      demo: true, state: failed ? 'failed' : 'running', stalled: false, current: '0.2.18', coming: '0.2.19', runNumber: 19,
      title: 'Put every destructive action behind the two-key super confirmation', sha: 'e38e1d2', url: '',
      startedAt: iso(-6), elapsed: 6 * 60000 + 12000, estimate: failed ? null : { leftMs: 2 * 60000 + 40000, totalMs: 8 * 60000 + 52000, from: 5 },
      replacedBy: '', jobs: [job], counts: { jobs: c([job]), steps: c(steps) }, runningStep: failed ? null : { name: 'Build the installer', job: 'installer' },
      problems: failed ? [{ level: 'failure', job: 'installer', jobUrl: '', title: 'Build the installer', message: 'Squirrel could not write LockboxStoreSetup.exe: the disk is full.', details: '##[error]Squirrel could not write LockboxStoreSetup.exe: the disk is full.\nat writeSetup (squirrel-maker.js:212)', path: '', line: 214, at: iso(-1.3) }, { level: 'warning', job: 'installer', jobUrl: '', title: '', message: 'Node.js 20 actions are deprecated.', details: '', path: '', line: null, at: iso(-5) }] : [],
      lead: failed ? { message: 'Squirrel could not write LockboxStoreSetup.exe: the disk is full.', jobUrl: '' } : null,
      contents: [{ sha: 'e38e1d2', subject: 'Put every destructive action behind the two-key super confirmation' }, { sha: 'db6e867', subject: 'Add corner toasts, a notification centre and a two-key delete confirmation' }],
      log, logNote: failed ? '' : 'running',
    });
  };
}
})();
