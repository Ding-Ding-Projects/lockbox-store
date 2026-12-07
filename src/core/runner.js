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

// "Install only": after the installer exits, close every program it started
// (its descendants, created after the run began). Runs in PowerShell so it can
// share the elevated process when the install needs administrator rights.
const STOP_LAUNCHED_PS = [
  'function Stop-Launched([int]$rootId, [datetime]$since) {',
  '  Start-Sleep -Seconds 2',
  '  try { $all = @(Get-CimInstance Win32_Process -OperationTimeoutSec 20 -ErrorAction Stop | Select-Object ProcessId, ParentProcessId, CreationDate, Name) } catch { [Console]::Out.WriteLine("LOCKBOX-CLOSE-FAILED"); return }',
  '  $set = @{}; $set[$rootId] = $true; $found = @()',
  '  do { $added = $false',
  '    foreach ($p in $all) { $id = [int]$p.ProcessId; if (-not $set.ContainsKey($id) -and $set.ContainsKey([int]$p.ParentProcessId) -and $p.CreationDate -ge $since) { $set[$id] = $true; $found += $p; $added = $true } }',
  '  } while ($added)',
  '  foreach ($p in $found) { try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop; [Console]::Out.WriteLine("LOCKBOX-CLOSED " + $p.Name) } catch { } }',
  '}',
].join('\n');
const psDate = (ms) => `([datetime]::FromFileTimeUtc(${BigInt(ms) * 10000n + 116444736000000000n}).ToLocalTime())`;

function runPowerShell(script, spawnImpl) {
  return spawnImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true });
}

function parseSuccessCodes(value) {
  const list = Array.isArray(value) ? value : String(value ?? '0').split(/[\s,]+/);
  const codes = list.map((x) => Number(x)).filter((n) => Number.isInteger(n));
  return codes.length ? codes : [0];
}

function runInstaller({ filesDir, command, args, requiresAdmin = false, successCodes = [0, 3010], noLaunch = false, timeoutMs = 60 * 60 * 1000, closeTimeoutMs = 45 * 1000, onOutput, signal, spawnImpl = spawn }) {
  const plan = resolveCommand(filesDir, command, args);
  const codes = parseSuccessCodes(successCodes);
  const started = Date.now();
  let child;
  if (requiresAdmin) {
    // The native elevation prompt is shown to the person at the computer; it is never answered for them.
    const argList = plan.args ? ` -ArgumentList ${psQuote(plan.args)}` : '';
    let script;
    if (noLaunch) {
      // One elevated PowerShell runs the installer and then closes what it started.
      const inner = [
        '$ProgressPreference = "SilentlyContinue"',
        STOP_LAUNCHED_PS,
        `$p = Start-Process -FilePath ${psQuote(plan.file)}${argList} -WorkingDirectory ${psQuote(filesDir)} -Wait -PassThru -WindowStyle Hidden`,
        `Stop-Launched $p.Id ${psDate(started)} *> $null`,
        'exit $p.ExitCode',
      ].join('\n');
      const innerArgs = `-NoProfile -NonInteractive -EncodedCommand ${Buffer.from(inner, 'utf16le').toString('base64')}`;
      script = [
        '$ErrorActionPreference = "Stop"',
        '$ProgressPreference = "SilentlyContinue"',
        'try {',
        `  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList ${psQuote(innerArgs)} -WorkingDirectory ${psQuote(filesDir)} -Verb RunAs -Wait -PassThru -WindowStyle Hidden`,
        '  exit $p.ExitCode',
        `} catch { [Console]::Error.WriteLine($_.Exception.Message); exit ${ERROR_CANCELLED} }`,
      ].join('\n');
    } else {
      script = [
        '$ErrorActionPreference = "Stop"',
        '$ProgressPreference = "SilentlyContinue"',
        'try {',
        `  $p = Start-Process -FilePath ${psQuote(plan.file)}${argList} -WorkingDirectory ${psQuote(filesDir)} -Verb RunAs -Wait -PassThru -WindowStyle Hidden`,
        '  exit $p.ExitCode',
        `} catch { [Console]::Error.WriteLine($_.Exception.Message); exit ${ERROR_CANCELLED} }`,
      ].join('\n');
    }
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
    const finish = async (exitCode, error) => {
      clearTimeout(timer);
      // Install only, not elevated: close what the installer started, from here.
      let closed = [];
      let closeFailed = false;
      if (noLaunch && !requiresAdmin && child.pid && !stopped && !timedOut) {
        // Windows answers the process list through WMI. If WMI stops answering,
        // give up after closeTimeoutMs instead of holding the install open forever.
        closed = await new Promise((res) => {
          const ps = runPowerShell(`${STOP_LAUNCHED_PS}\nStop-Launched ${child.pid} ${psDate(started)}`, spawnImpl);
          let out = '';
          let settled = false;
          let guard = null;
          const settle = (v) => { if (!settled) { settled = true; clearTimeout(guard); res(v); } };
          guard = setTimeout(() => { closeFailed = true; try { ps.kill(); } catch { /* already gone */ } settle([]); }, closeTimeoutMs);
          ps.stdout?.on('data', (c) => { out += c.toString('utf8'); });
          ps.on('error', () => { closeFailed = true; settle([]); });
          ps.on('close', () => {
            if (out.includes('LOCKBOX-CLOSE-FAILED')) closeFailed = true;
            settle(out.split(/\r?\n/).filter((l) => l.startsWith('LOCKBOX-CLOSED ')).map((l) => l.slice(15).trim()));
          });
        });
        if (closed.length && onOutput) onOutput(`Closed after install (install only): ${closed.join(', ')}\n`, 'stdout');
        if (closeFailed && onOutput) onOutput('Install only: Windows did not report which programs the installer started, so nothing was closed.\n', 'stderr');
      }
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
        noLaunch: Boolean(noLaunch),
        closedAfter: closed,
        closeFailed,
        error: error ? error.message : stopped ? 'The test was stopped before the installer finished.' : timedOut ? `The installer did not finish within ${Math.round(timeoutMs / 60000)} minutes and was stopped.` : null,
      });
    };
    // Finish when the installer itself exits. A program it leaves running can
    // hold the output pipes open for hours, so 'close' alone would hang; give
    // the last output a moment to arrive instead.
    let done = false;
    const once = (code, err) => { if (!done) { done = true; finish(code, err); } };
    child.on('error', (err) => once(-1, err));
    child.on('exit', (code) => setTimeout(() => once(code ?? -1, null), 750));
    child.on('close', (code) => once(code ?? -1, null));
  });
}

module.exports = { runInstaller, resolveCommand, parseSuccessCodes, ERROR_CANCELLED };
