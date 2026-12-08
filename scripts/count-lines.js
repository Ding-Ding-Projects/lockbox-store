#!/usr/bin/env node
// Counts the lines of the committed tree at HEAD and prints the table every release carries.
//
//   node scripts/count-lines.js            Markdown table (what the release notes publish)
//   node scripts/count-lines.js --json     the same figures as JSON
//
// It reads the committed blobs (never the working tree), so a run on a clean checkout of a tag
// gives exactly that tag's figures. Surviving lines are attributed with `git blame`; the script
// fails when the blame total and the line total disagree, so a published table always agrees
// with itself.
'use strict';
const { execFileSync } = require('node:child_process');

const git = (args, opts = {}) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28, ...opts });

// Groups, in the order the table lists them. The first rule that matches a path wins.
const GROUPS = [
  // Not the project's own hand-written code: counted in the grand total, held out of the project total.
  { key: 'lockfile', label: 'Lockfile', project: false, test: (p) => /(^|\/)package-lock\.json$/.test(p) },
  { key: 'generated', label: 'Generated files', project: false, test: (p) =>
      p === 'src/changelog-data.js' ||                // written by scripts/build-changelog.js
      p === 'src/renderer/vivid.css' ||               // copied from design/system/vivid.css
      p === 'design/canvas.json' ||                   // written by the board builders
      /^design\/[^/]+\.dc\.html$/.test(p) ||          // written by the board builders
      p.startsWith('design/system/screens/') },       // DOM captured from the built app
  { key: 'records', label: 'Evidence records', project: false, test: (p) => p.startsWith('docs/evidence/') },
  // The project's own work.
  { key: 'tests', label: 'Tests', project: true, test: (p) => p.startsWith('test/') },
  { key: 'styles', label: 'Styles and markup', project: true, test: (p) => /\.(css|html|svg)$/.test(p) },
  { key: 'source', label: 'App and website source', project: true, test: (p) =>
      (p.startsWith('src/') || p.startsWith('docs/site/')) && /\.(js|json)$/.test(p) },
  { key: 'tooling', label: 'Build and design scripts', project: true, test: (p) =>
      p.startsWith('scripts/') || /\.(bat|ps1|sh)$/.test(p) || p === 'forge.config.js' },
  { key: 'config', label: 'Workflows and config', project: true, test: (p) =>
      p.startsWith('.github/') || /^(package\.json|\.gitignore|\.gitattributes)$/.test(p) },
  { key: 'docs', label: 'Documentation', project: true, test: (p) => /\.md$/.test(p) || p === 'LICENSE' },
];

// Hours per hand-written line, as a low and high rate, for the human time estimate. Finished,
// tested, documented work, not typing speed: lines per hour of a person's working time.
const RATES = { source: [15, 30], tests: [20, 40], styles: [25, 50], tooling: [20, 40], config: [30, 60], docs: [40, 80] };
const HOURS_PER_WEEK = 40;
// The order the table lists the groups in (matching order above is about which rule wins).
const ORDER = ['source', 'tests', 'styles', 'tooling', 'config', 'docs', 'lockfile', 'generated', 'records'];

const AGENT_NAME = /claude|codex|copilot|gpt|gemini|github-actions|\[bot\]/i;

// Every file at HEAD with its line count, from a diff against the empty tree. Binary files show
// "-" instead of a count. This is counted separately from `git blame`, so the two can check each other.
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
function readTree() {
  return git(['diff', '--numstat', '-z', '--no-renames', EMPTY_TREE, 'HEAD']).split('\0').filter(Boolean).map((row) => {
    const [added, , path] = row.split('\t');
    return { path, binary: added === '-', lines: added === '-' ? 0 : Number(added) };
  });
}

// Which commits count as agent-written: an automation author, or a Co-Authored-By trailer naming an agent.
function agentCommits() {
  const agent = new Set();
  for (const rec of git(['log', '--format=%H%x00%an%x00%ae%x00%B%x01']).split('\x01')) {
    const [sha, name, email, body] = rec.replace(/^\n/, '').split('\0');
    if (!sha) continue;
    const trailer = (body || '').split('\n').some((l) => /^co-authored-by:/i.test(l.trim()) && AGENT_NAME.test(l));
    if (AGENT_NAME.test(name) || /noreply@anthropic\.com/i.test(email) || trailer) agent.add(sha.trim());
  }
  return agent;
}

function blameFile(path, agent) {
  const out = git(['blame', '--line-porcelain', 'HEAD', '--', path]);
  let agentLines = 0, personLines = 0, nonBlank = 0, sha = null;
  for (const line of out.split('\n')) {
    if (/^[0-9a-f]{40} /.test(line)) sha = line.slice(0, 40);
    else if (line.startsWith('\t')) {
      if (agent.has(sha)) agentLines++; else personLines++;
      if (line.slice(1).trim() !== '') nonBlank++;
    }
  }
  return { agentLines, personLines, nonBlank };
}

function count() {
  const agent = agentCommits();
  const rows = Object.fromEntries(GROUPS.map((g) => [g.key, { ...g, files: 0, lines: 0, nonBlank: 0, agentLines: 0, personLines: 0 }]));
  const skipped = [];
  for (const e of readTree()) {
    if (e.binary) { skipped.push(e.path); continue; }
    const g = GROUPS.find((x) => x.test(e.path));
    if (!g) throw new Error(`No group for ${e.path}; add it to GROUPS in scripts/count-lines.js.`);
    const b = e.lines ? blameFile(e.path, agent) : { agentLines: 0, personLines: 0, nonBlank: 0 };
    const s = { lines: e.lines, nonBlank: b.nonBlank };
    if (b.agentLines + b.personLines !== s.lines) {
      throw new Error(`${e.path}: blame found ${b.agentLines + b.personLines} lines but the file has ${s.lines}.`);
    }
    const r = rows[g.key];
    r.files++; r.lines += s.lines; r.nonBlank += s.nonBlank; r.agentLines += b.agentLines; r.personLines += b.personLines;
  }
  const sum = (list) => list.reduce((t, r) => ({
    files: t.files + r.files, lines: t.lines + r.lines, nonBlank: t.nonBlank + r.nonBlank,
    agentLines: t.agentLines + r.agentLines, personLines: t.personLines + r.personLines,
  }), { files: 0, lines: 0, nonBlank: 0, agentLines: 0, personLines: 0 });
  const list = ORDER.map((k) => rows[k]);
  const project = sum(list.filter((r) => r.project));
  const grand = sum(list);
  for (const [name, t] of [['project', project], ['grand', grand]]) {
    if (t.agentLines + t.personLines !== t.lines) throw new Error(`The ${name} attribution total does not match its line total.`);
  }
  // Human time: non-blank hand-written lines over a low and high hourly rate per group.
  let lowHours = 0, highHours = 0;
  for (const r of list.filter((x) => x.project)) {
    const [slow, fast] = RATES[r.key];
    lowHours += r.nonBlank / fast; highHours += r.nonBlank / slow;
  }
  const commit = git(['rev-parse', 'HEAD']).trim();
  return {
    commit, rows: list, project, grand, skippedBinary: skipped.length,
    estimate: { lowHours: Math.round(lowHours), highHours: Math.round(highHours),
      lowWeeks: Math.round(lowHours / HOURS_PER_WEEK), highWeeks: Math.round(highHours / HOURS_PER_WEEK) },
  };
}

const n = (x) => x.toLocaleString('en-US');
const pct = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%');

function markdown(c) {
  const row = (label, r) => `| ${label} | ${n(r.files)} | ${n(r.lines)} | ${n(r.nonBlank)} | ${n(r.agentLines)} (${pct(r.agentLines, r.lines)}) | ${n(r.personLines)} (${pct(r.personLines, r.lines)}) |`;
  const out = [
    `### Line count at ${c.commit.slice(0, 7)}`,
    '',
    '| Group | Files | Lines | Non-blank | Written by agents | Written by people |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...c.rows.filter((r) => r.project).map((r) => row(r.label, r)),
    row('**Project total**', c.project),
    ...c.rows.filter((r) => !r.project).map((r) => row(`${r.label} (not in project total)`, r)),
    row('**Grand total**', c.grand),
    '',
    'Counted by `node scripts/count-lines.js` over the committed tree. Lines end at a newline, the way `git blame` counts them.',
    `Not counted: ${n(c.skippedBinary)} binary files (screenshots and icons). Held out of the project total but shown above: the npm lockfile, and generated files (the changelog data written by scripts/build-changelog.js, the copied stylesheet, the design boards and canvas written by the board builders, and DOM captured from the built app), and the dated evidence records in docs/evidence. No third-party code is vendored in this repository.`,
    'Attribution is per surviving line with `git blame`. A line counts as written by an agent when its commit author is an automation identity or the commit carries a Co-Authored-By trailer naming an agent; every other line counts as written by a person.',
    '',
    `Human time estimate: roughly ${n(c.estimate.lowHours)} to ${n(c.estimate.highHours)} working hours (about ${n(c.estimate.lowWeeks)} to ${n(c.estimate.highWeeks)} weeks at ${HOURS_PER_WEEK} hours a week) for one person to write the project total by hand. This is an estimate, not a measurement: non-blank project lines divided by an assumed rate per group of finished, tested work (app source 15 to 30 lines an hour, tests and scripts 20 to 40, styles and markup 25 to 50, config 30 to 60, documentation 40 to 80).`,
  ];
  return out.join('\n');
}

module.exports = { GROUPS, count, markdown };

if (require.main === module) {
  const c = count();
  process.stdout.write(process.argv.includes('--json') ? JSON.stringify(c, null, 2) + '\n' : markdown(c) + '\n');
}
