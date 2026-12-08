'use strict';
// Captures the generated web store's setup form from the real host.ps1, run in a hidden console
// and driven with real keys by test/drive-console.ps1, and writes the screen the design board shows.
//   node scripts/design/capture-store-setup.js
// Output: design/system/screens/store-setup.dom.html (Windows only; needs Windows PowerShell).
// The store folder is a temporary sample with demonstration values; nothing real is read or written.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..', '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lbx-setup-capture-'));
const snaps = path.join(dir, 'snaps');
fs.mkdirSync(snaps);
for (const f of ['host.ps1', 'host.bat']) fs.copyFileSync(path.join(root, 'src', 'webstore', f), path.join(dir, f));
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ port: 8080 }));
fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify({ site: { title: 'Team Apps' } }));
fs.writeFileSync(path.join(dir, '.env'), 'REGISTRY=registry-1.docker.io\nREPOSITORY=Team/Apps\nSTORE_PASSCODE=1234\n');

// Rows: Registry, Catalog repository, Registry user, Catalog password, Visitor passcode, Make a new passcode, Save, Quit.
const keys = [
  'snap:checks',
  'Down', 'Enter', 'text:team/ap', 'snap:typing', 'text:ps', 'Enter',
  'j', 'j', 'Enter', 'text:demo words', 'Enter',
  'j', 'j', 'j', 'Enter', 'snap:refused',
  'k', 'Enter', 'j', 'Enter', 'snap:saved',
].join(',');
const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'test', 'drive-console.ps1'),
  '-Script', path.join(dir, 'host.ps1'), '-Arguments', '--setup', '-Keys', keys, '-Settle', '600'],
{ encoding: 'utf8', timeout: 180000, env: { ...process.env, DRIVE_OUT: path.join(dir, 'screens.txt'), DRIVE_HTML_DIR: snaps } });
if (r.status !== 0) { console.error(r.stdout, r.stderr); process.exit(1); }

const read = (name) => fs.readFileSync(path.join(snaps, `${name}.html`), 'utf8');
const panes = [
  ['checks', 'Every row is checked as the form opens'],
  ['typing', 'Editing a row: the check runs again on every key'],
  ['refused', 'Save waits until every check passes'],
  ['saved', 'Made a new passcode, then saved'],
];
// Console colours 0 to 15, in the order Windows numbers them.
const COLOURS = ['#0c0c0c', '#3b78ff', '#16c60c', '#3a96dd', '#e74856', '#b4009e', '#c19c00', '#cccccc',
  '#767676', '#3b78ff', '#16c60c', '#61d6d6', '#e74856', '#b4009e', '#f9f1a5', '#f2f2f2'];
const style = `<style>
.term-board { position: absolute; inset: 0; padding: 36px; display: grid; grid-template-columns: 1fr 1fr; gap: 28px; align-content: start; background: radial-gradient(1200px 600px at 20% 0%, color-mix(in oklab, var(--primary) 26%, transparent), transparent), var(--surface); }
.term-board h2 { grid-column: 1 / -1; margin: 0 0 4px; font: 600 22px/1.3 var(--font); color: var(--on-surface); }
.term-board h2 small { display: block; font: 400 13px/1.4 var(--font); color: var(--on-surface-variant); }
.term-win { border-radius: 14px; overflow: hidden; background: #0c0c0c; box-shadow: 0 18px 50px rgb(0 0 0 / .45), 0 0 0 1px color-mix(in oklab, var(--primary) 55%, transparent); animation: term-rise .6s cubic-bezier(.2,.8,.2,1) both; }
.term-win:nth-child(3) { animation-delay: .08s } .term-win:nth-child(4) { animation-delay: .16s } .term-win:nth-child(5) { animation-delay: .24s }
.term-bar { display: flex; align-items: center; gap: 8px; padding: 9px 14px; background: linear-gradient(90deg, color-mix(in oklab, var(--primary) 70%, #111), #1b1b1b); color: #f2f2f2; font: 600 12px/1.2 var(--font); }
.term-bar i { width: 10px; height: 10px; border-radius: 50%; background: #ffffff40; }
.term-bar span { margin-left: 6px; }
.term-win pre { margin: 0; padding: 12px 14px 16px; font: 9.6px/1.45 Consolas, 'Cascadia Mono', monospace; white-space: pre; color: #cccccc; }
.term-cursor { display: inline-block; width: .6em; height: 1.1em; vertical-align: -2px; background: #f2f2f2; animation: term-blink 1.1s steps(1) infinite; }
@keyframes term-blink { 50% { opacity: 0 } }
@keyframes term-rise { from { opacity: 0; transform: translateY(14px) scale(.98) } }
${COLOURS.map((c, i) => `.term-win .c${i} { color: ${c}; }`).join('\n')}
</style>`;
const win = ([name, label]) => {
  let html = read(name);
  if (name === 'typing') html = html.replace(/(Catalog repository: team\/ap<\/span>)/, '$1<span class="term-cursor"></span>');
  return `<section class="term-win"><div class="term-bar"><i></i><i></i><i></i><span>host.bat --setup · ${label}</span></div><pre>${html}</pre></section>`;
};
const dom = `${style}
<div class="term-board">
<h2>Web store setup in the console <small>Captured from the real host.ps1 in a hidden console with demonstration values. Up and Down (or j and k, Tab) choose a row, Enter edits it, Esc quits without writing anything.</small></h2>
${panes.map(win).join('\n')}
</div>
`;
fs.writeFileSync(path.join(root, 'design', 'system', 'screens', 'store-setup.dom.html'), dom);
fs.rmSync(dir, { recursive: true, force: true });
console.log('Wrote design/system/screens/store-setup.dom.html');
