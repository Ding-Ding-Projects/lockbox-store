'use strict';
// Drives the GitHub CLI's own browser sign-in from inside the app. The CLI prints a one-time code
// and a sign-in page address, then waits while the person approves the code in their browser.
// The app shows that code and a clickable link; it never sees or stores the resulting token,
// which stays in the CLI's own credential store.
const { spawn } = require('node:child_process');

const CODE_RE = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/;
const URL_RE = /https:\/\/github\.com\/login\/device\S*/;

function startDeviceSignIn({ spawnImpl = spawn, gh = 'gh', env = process.env, onCode = () => {}, timeoutMs = 15 * 60 * 1000 } = {}) {
  let child;
  let settled = false;
  let resolveFn;
  const promise = new Promise((resolve) => { resolveFn = resolve; });
  const finish = (r) => { if (settled) return; settled = true; clearTimeout(timer); resolveFn(r); };
  let code = ''; let url = ''; let text = '';
  const read = (chunk) => {
    text += chunk.toString();
    if (text.length > 20000) text = text.slice(-20000);
    if (!code) { const m = CODE_RE.exec(text); if (m) code = m[1]; }
    if (!url) { const m = URL_RE.exec(text); if (m) url = m[0].replace(/[).,]+$/, ''); }
    if (code && url && !read.sent) { read.sent = true; onCode({ code, url }); }
  };
  try {
    child = spawnImpl(gh, ['auth', 'login', '--hostname', 'github.com', '--web', '--git-protocol', 'https', '--scopes', 'repo'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...env, GH_PROMPT_DISABLED: '1' } });
  } catch (err) {
    return { promise: Promise.resolve({ ok: false, code: 'START', reason: `The GitHub CLI could not start: ${err.message}` }), cancel: () => {} };
  }
  const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish({ ok: false, code: 'TIMEOUT', reason: 'The sign-in code expired before it was approved. Start again for a new code.' }); }, timeoutMs);
  child.stdout?.on('data', read);
  child.stderr?.on('data', read);
  // Answers the CLI's "press Enter" step when it asks for one; it continues on its own otherwise.
  try { child.stdin?.write('\n'); } catch { /* closed */ }
  child.on('error', (err) => finish({ ok: false, code: err.code === 'ENOENT' ? 'MISSING' : 'START', reason: err.code === 'ENOENT' ? 'The GitHub CLI (gh) is not installed. Install it from cli.github.com, then try again.' : `The GitHub CLI could not start: ${err.message}` }));
  child.on('close', (exit) => {
    if (exit === 0) finish({ ok: true });
    else finish({ ok: false, code: 'FAILED', reason: (text.trim().split('\n').filter(Boolean).pop() || `The GitHub CLI stopped with exit code ${exit}.`).slice(0, 300) });
  });
  return { promise, cancel: () => { try { child.kill(); } catch { /* gone */ } finish({ ok: false, code: 'CANCELLED', reason: 'Sign-in was cancelled.' }); } };
}

module.exports = { startDeviceSignIn, CODE_RE, URL_RE };
