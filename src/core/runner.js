'use strict';
// Runs a package's install command silently inside its extracted folder.

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ERROR_CANCELLED = 1223;

function psQuote(s) { return `'${String(s).replace(/'/g, "''")}'`; }

// Works out what to start. A command that names a file inside the package runs
// that file; anything else is treated as a program on the system PATH.
function resolveCommand(filesDir, command, args = '') {
  const cmd = String(command || '').trim();
  if (!cmd) throw new Error('The package has no install command.');
  const candidate = path.resolve(filesDir, cmd);
  const rel = path.relative(filesDir, candidate);
  const inside = !rel.startsWith('..') && !path.isAbsolute(rel) && fs.existsSync(candidate) && fs.statSync(candidate).isFile();
  const target = inside ? candidate : cmd;
  const ext = path.extname(target).toLowerCase();
  if (inside && ext === '.msi') return { file: 'msiexec.exe', args: `/i "${candidate}" ${args}`.trim(), display: `msiexec /i "${cmd}" ${args}`.trim() };
  if (inside && (ext === '.bat' || ext === '.cmd')) return { file: process.env.ComSpec || 'cmd.exe', args: `/d /s /c ""${candidate}" ${args}"`, display: `${cmd} ${args}`.trim() };
  if (inside && ext === '.ps1') return { file: 'powershell.exe', args: `-NoProfile -NonInteractive -File "${candidate}" ${args}`.trim(), display: `powershell -File ${cmd} ${args}`.trim() };
  return { file: target, args: String(args || ''), display: `${cmd} ${args}`.trim() };
}

function parseSuccessCodes(value) {
  const list = Array.isArray(value) ? value : String(value ?? '0').split(/[\s,]+/);
  const codes = list.map((x) => Number(x)).filter((n) => Number.isInteger(n));
  return codes.length ? codes : [0];
}

function runInstaller({ filesDir, command, args, requiresAdmin = false, successCodes = [0, 3010], timeoutMs = 60 * 60 * 1000, onOutput, signal, spawnImpl = spawn }) {
  const plan = resolveCommand(filesDir, command, args);
  const codes = parseSuccessCodes(successCodes);
  const started = Date.now();
  let child;
  if (requiresAdmin) {
    // The native elevation prompt is shown to the person at the computer; it is never answered for them.
    const argList = plan.args ? ` -ArgumentList ${psQuote(plan.args)}` : '';
    const script = [
      '$ErrorActionPreference = "Stop"',
      '$ProgressPreference = "SilentlyContinue"',
      'try {',
      `  $p = Start-Process -FilePath ${psQuote(plan.file)}${argList} -WorkingDirectory ${psQuote(filesDir)} -Verb RunAs -Wait -PassThru -WindowStyle Hidden`,
      '  exit $p.ExitCode',
      `} catch { [Console]::Error.WriteLine($_.Exception.Message); exit ${ERROR_CANCELLED} }`,
    ].join('\n');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    child = spawnImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { cwd: filesDir, windowsHide: true });
  } else {
    child = spawnImpl(plan.file, plan.args ? [plan.args] : [], {
      cwd: filesDir, windowsHide: true, windowsVerbatimArguments: true, argv0: `"${plan.file}"`, shell: false,
    });
  }
  const tail = [];
  const keep = (chunk, stream) => {
    const text = chunk.toString('utf8');
    for (const line of text.split(/\r?\n/)) if (line.trim()) { tail.push(line); if (tail.length > 40) tail.shift(); }
    if (onOutput) onOutput(text, stream);
  };
  child.stdout?.on('data', (c) => keep(c, 'stdout'));
  child.stderr?.on('data', (c) => keep(c, 'stderr'));
  return new Promise((resolve) => {
    let timedOut = false;
    let stopped = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    const onAbort = () => { stopped = true; child.kill(); };
    if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true }); }
    const finish = (exitCode, error) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      const ok = !error && !timedOut && !stopped && codes.includes(exitCode);
      resolve({
        ok,
        exitCode,
        cancelled: requiresAdmin && exitCode === ERROR_CANCELLED,
        timedOut,
        stopped,
        rebootRequired: exitCode === 3010 || exitCode === 1641,
        elapsedMs: Date.now() - started,
        command: plan.display,
        outputTail: tail.slice(),
        error: error ? error.message : stopped ? 'The test was stopped before the installer finished.' : timedOut ? `The installer did not finish within ${Math.round(timeoutMs / 60000)} minutes and was stopped.` : null,
      });
    };
    child.on('error', (err) => finish(-1, err));
    child.on('close', (code) => finish(code ?? -1, null));
  });
}

module.exports = { runInstaller, resolveCommand, parseSuccessCodes, ERROR_CANCELLED };
