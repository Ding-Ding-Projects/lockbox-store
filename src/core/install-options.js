'use strict';
(function (root) {
// Options builder: each installer technology's documented command-line
// options as switches, choices and fields, turned into an argument string and
// read back from one. Anything the schema does not recognise is kept as an
// extra argument, so nothing a publisher typed is lost.

const q = (v) => (/[\s"]/.test(v) ? `"${String(v).replace(/"/g, '')}"` : String(v));

// Option kinds:
//   toggle: arg when on            { on: '/NORESTART' }
//   choice: one of several args    { choices: [[value, arg, label]] }
//   value:  arg with a value       { fmt: (v) => `/DIR=${q(v)}`, match: /^\/DIR=(.+)$/i }
const SCHEMAS = {
  nsis: {
    title: 'NSIS options',
    options: [
      { id: 'silent', label: 'Silent install', help: 'No windows at all.', kind: 'toggle', on: '/S', def: true },
      { id: 'ncrc', label: 'Skip the integrity check', help: 'Starts faster; only for files you trust.', kind: 'toggle', on: '/NCRC' },
      { id: 'dir', label: 'Install folder', help: 'NSIS requires this last, without quotes; spaces are allowed.', kind: 'value', placeholder: 'C:\\Program Files\\App', fmt: (v) => `/D=${v}`, match: /^\/D=(.+)$/i, last: true },
    ],
  },
  'electron-nsis': null,
  inno: {
    title: 'Inno Setup options',
    options: [
      { id: 'ui', label: 'Window', kind: 'choice', def: 'verysilent', choices: [['verysilent', '/VERYSILENT', 'Nothing shown'], ['silent', '/SILENT', 'Progress only'], ['', '', 'Normal wizard']] },
      { id: 'msg', label: 'Suppress message boxes', kind: 'toggle', on: '/SUPPRESSMSGBOXES', def: true },
      { id: 'norestart', label: 'Never restart', kind: 'toggle', on: '/NORESTART', def: true },
      { id: 'sp', label: 'Skip the "This will install" prompt', kind: 'toggle', on: '/SP-', def: true },
      { id: 'close', label: 'Close running copies first', kind: 'toggle', on: '/CLOSEAPPLICATIONS' },
      { id: 'scope', label: 'Install for', kind: 'choice', def: '', choices: [['', '', 'Installer default'], ['all', '/ALLUSERS', 'All users'], ['me', '/CURRENTUSER', 'Current user']] },
      { id: 'dir', label: 'Install folder', kind: 'value', placeholder: 'C:\\Program Files\\App', fmt: (v) => `/DIR=${q(v)}`, match: /^\/DIR=(.+)$/i },
      { id: 'group', label: 'Start menu folder', kind: 'value', placeholder: 'App', fmt: (v) => `/GROUP=${q(v)}`, match: /^\/GROUP=(.+)$/i },
      { id: 'noicons', label: 'No Start menu folder', kind: 'toggle', on: '/NOICONS' },
      { id: 'tasks', label: 'Tasks (comma separated, ! turns one off)', help: 'For example !desktopicon skips the desktop shortcut.', kind: 'value', placeholder: '!desktopicon', fmt: (v) => `/TASKS=${q(v)}`, match: /^\/TASKS=(.+)$/i },
      { id: 'components', label: 'Components', kind: 'value', placeholder: 'main,help', fmt: (v) => `/COMPONENTS=${q(v)}`, match: /^\/COMPONENTS=(.+)$/i },
      { id: 'log', label: 'Log file', kind: 'value', placeholder: '%TEMP%\\app-setup.log', fmt: (v) => `/LOG=${q(v)}`, match: /^\/LOG=(.+)$/i },
    ],
  },
  msi: {
    title: 'Windows Installer (MSI) options',
    options: [
      { id: 'ui', label: 'Window', kind: 'choice', def: 'qn', choices: [['qn', '/qn', 'Nothing shown'], ['qb', '/qb', 'Basic progress'], ['passive', '/passive', 'Progress, no questions'], ['', '', 'Full wizard']] },
      { id: 'norestart', label: 'Never restart', kind: 'toggle', on: '/norestart', def: true },
      { id: 'reboot', label: 'Suppress restart requests from custom actions', kind: 'toggle', on: 'REBOOT=ReallySuppress' },
      { id: 'allusers', label: 'Install for', kind: 'choice', def: '', choices: [['', '', 'Package default'], ['1', 'ALLUSERS=1', 'All users'], ['2', 'ALLUSERS=2 MSIINSTALLPERUSER=1', 'Current user, if the package allows it']] },
      { id: 'dir', label: 'Install folder (INSTALLDIR)', help: 'Some packages use another property name, such as APPDIR or TARGETDIR.', kind: 'value', placeholder: 'C:\\Program Files\\App', fmt: (v) => `INSTALLDIR=${q(v)}`, match: /^INSTALLDIR=(.+)$/i },
      { id: 'addlocal', label: 'Features to install (ADDLOCAL)', kind: 'value', placeholder: 'ALL', fmt: (v) => `ADDLOCAL=${q(v)}`, match: /^ADDLOCAL=(.+)$/i },
      { id: 'transforms', label: 'Transform files (TRANSFORMS)', kind: 'value', placeholder: 'site.mst', fmt: (v) => `TRANSFORMS=${q(v)}`, match: /^TRANSFORMS=(.+)$/i },
      { id: 'log', label: 'Verbose log file', kind: 'value', placeholder: '%TEMP%\\app-msi.log', fmt: (v) => `/l*v ${q(v)}`, match: /^\/l\*v$/i, takesNext: true },
    ],
  },
  'wix-burn': {
    title: 'WiX Burn bundle options',
    options: [
      { id: 'ui', label: 'Window', kind: 'choice', def: 'quiet', choices: [['quiet', '/quiet', 'Nothing shown'], ['passive', '/passive', 'Progress only'], ['', '', 'Full wizard']] },
      { id: 'norestart', label: 'Never restart', kind: 'toggle', on: '/norestart', def: true },
      { id: 'log', label: 'Log file', kind: 'value', placeholder: '%TEMP%\\app-bundle.log', fmt: (v) => `/log ${q(v)}`, match: /^\/log$/i, takesNext: true },
    ],
  },
  installshield: {
    title: 'InstallShield options',
    options: [
      { id: 'silent', label: 'Silent setup', kind: 'toggle', on: '/s', def: true },
      { id: 'msiqn', label: 'Pass /qn to the inner MSI', kind: 'toggle', on: '/v"/qn"', def: true },
      { id: 'norestart', label: 'Never restart (inner MSI)', kind: 'toggle', on: '/v"/norestart"' },
      { id: 'log', label: 'Setup log file', kind: 'value', placeholder: '%TEMP%\\setup.log', fmt: (v) => `/f2${q(v)}`, match: /^\/f2(.+)$/i },
    ],
  },
  squirrel: {
    title: 'Squirrel.Windows options',
    options: [{ id: 'silent', label: 'Silent install', kind: 'toggle', on: '--silent', def: true }],
  },
  'advanced-installer': {
    title: 'Advanced Installer options',
    options: [
      { id: 'exenoui', label: 'No bootstrapper window', kind: 'toggle', on: '/exenoui', def: true },
      { id: 'ui', label: 'Inner MSI window', kind: 'choice', def: 'qn', choices: [['qn', '/qn', 'Nothing shown'], ['passive', '/passive', 'Progress only'], ['', '', 'Full wizard']] },
      { id: 'norestart', label: 'Never restart', kind: 'toggle', on: '/norestart', def: true },
    ],
  },
};
SCHEMAS['electron-nsis'] = SCHEMAS.nsis;

const STYLES = {
  slash: (n, v) => (v ? `/${n}=${q(v)}` : `/${n}`),
  slashspace: (n, v) => (v ? `/${n} ${q(v)}` : `/${n}`),
  dash: (n, v) => (v ? `-${n} ${q(v)}` : `-${n}`),
  dashdash: (n, v) => (v ? `--${n}=${q(v)}` : `--${n}`),
  property: (n, v) => `${n}=${q(v ?? '')}`,
};

function tokenize(str) {
  const out = [];
  let cur = '';
  let inq = false;
  for (const ch of String(str || '')) {
    if (ch === '"') inq = !inq;
    if (/\s/.test(ch) && !inq) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
const unq = (v) => String(v).replace(/^"(.*)"$/, '$1');

function schemaFor(kind) { return SCHEMAS[kind] || null; }

function defaults(kind) {
  const s = schemaFor(kind);
  const v = {};
  if (s) for (const o of s.options) if (o.def !== undefined) v[o.id] = o.def;
  return v;
}

// Arguments from option values plus extra arguments, in a stable order;
// an option that must come last (NSIS /D=) goes after the extras.
function buildArgs(kind, values = {}, extras = []) {
  const s = schemaFor(kind);
  const out = [];
  let last = null;
  if (s) {
    for (const o of s.options) {
      const v = values[o.id];
      let arg = '';
      if (o.kind === 'toggle' && v) arg = o.on;
      if (o.kind === 'choice') arg = (o.choices.find(([val]) => val === (v ?? o.def ?? '')) || [])[1] || '';
      if (o.kind === 'value' && v != null && String(v).trim()) arg = o.fmt(String(v).trim());
      if (!arg) continue;
      if (o.last) last = arg; else out.push(arg);
    }
  }
  out.push(...extras.filter(Boolean));
  if (last) out.push(last);
  return out.join(' ');
}

// Reads an argument string back into option values; unknown arguments become extras.
function parseArgs(kind, args) {
  const s = schemaFor(kind);
  const values = {};
  const extras = [];
  if (s) for (const o of s.options) if (o.kind === 'toggle') values[o.id] = false; else if (o.kind === 'choice') values[o.id] = '';
  const raw = String(args || '');
  // NSIS /D= runs to the end of the line and may contain spaces.
  let rest = raw;
  const dOpt = s?.options.find((o) => o.last);
  if (dOpt) { const m = raw.match(/(?:^|\s)\/D=(.+)$/i); if (m) { values[dOpt.id] = m[1].trim(); rest = raw.slice(0, m.index); } }
  const toks = tokenize(rest);
  for (let i = 0; i < toks.length; i += 1) {
    const t = toks[i];
    let used = false;
    if (s) {
      for (const o of s.options) {
        if (o.kind === 'toggle' && t.toLowerCase() === o.on.toLowerCase()) { values[o.id] = true; used = true; break; }
        if (o.kind === 'choice') {
          const c = o.choices.find(([, a]) => a && a.split(' ')[0].toLowerCase() === t.toLowerCase());
          if (c) {
            values[o.id] = c[0];
            const more = c[1].split(' ').length - 1;
            i += more;
            used = true; break;
          }
        }
        if (o.kind === 'value') {
          const m = t.match(o.match);
          if (m) {
            if (o.takesNext) { values[o.id] = unq(toks[i + 1] || ''); i += 1; } else values[o.id] = unq(m[1]);
            used = true; break;
          }
        }
      }
    }
    if (!used) extras.push(t);
  }
  return { values, extras };
}

function formatSwitch(style, name, value) {
  const f = STYLES[style];
  if (!f) throw new Error('Unknown switch style.');
  const n = String(name || '').trim();
  if (!/^[A-Za-z0-9_.:?-]{1,64}$/.test(n)) throw new Error('Switch names use letters, digits, dot, dash, colon or underscore.');
  return f(n, value == null || value === '' ? '' : String(value));
}

const api = { SCHEMAS, schemaFor, defaults, buildArgs, parseArgs, formatSwitch, tokenize, STYLES };
// Loaded by the main process and tests through require, and by the window as a script.
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.InstallOptions = api;
})(typeof window !== 'undefined' ? window : globalThis);
