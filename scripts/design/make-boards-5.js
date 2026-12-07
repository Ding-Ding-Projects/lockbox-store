'use strict';
// Sixth design pass: the second destination (Cheap LFS) setup.
const { ico, frame, board, place } = require('./board-kit');

const X = `
.lbs {
.steps3 { display: grid; gap: 14px; margin-top: 14px; }
.step { padding: 18px; border-radius: var(--r-l); background: var(--surface-2); animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 80ms); }
.step h3 { margin: 0 0 8px; font: 600 16px var(--font); }
.who { display: flex; gap: 12px; align-items: center; }
.av { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--primary); color: var(--on-primary); font-weight: 700; animation: pop var(--d-med) var(--e-spring) both; }
.facts3 { display: flex; gap: 18px; margin-top: 10px; flex-wrap: wrap; }
.facts3 span { display: inline-flex; gap: 6px; align-items: center; }
.facts3 b { color: #2e7d4f; }
.sw { flex: none; width: 52px; height: 32px; border-radius: 16px; background: var(--surface-4); position: relative; box-shadow: inset 0 0 0 2px var(--outline); }
.sw::after { content: ""; position: absolute; left: 8px; top: 8px; width: 16px; height: 16px; border-radius: 50%; background: var(--outline); }
.sw.on { background: var(--primary); box-shadow: none; } .sw.on::after { left: 24px; top: 4px; width: 24px; height: 24px; background: var(--on-primary); }
.inl { display: flex; gap: 12px; align-items: flex-start; padding: 6px 0; } .inl small { display: block; color: var(--on-surface-variant); }
.pbar { height: 8px; border-radius: 4px; background: var(--surface-4); overflow: hidden; margin-top: 12px; }
.pbar i { display: block; height: 100%; width: 100%; background: linear-gradient(90deg, var(--primary), var(--tertiary)); animation: grow var(--d-long) var(--e-emph) both; transform-origin: left; }
.res { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 4px; }
}
`;

board('SecondDestination.dc.html', 'Second destination: encrypted copies in a private GitHub repository', frame('Settings', `
<div class="page-head"><h1>Second destination<span class="zh">第二個目的地</span></h1><div class="end"><span class="help">Only ciphertext leaves this computer</span></div></div>
<div class="steps3">
<div class="step glass" style="--i:0"><h3>1. GitHub sign-in</h3><div class="who"><span class="av">A</span><div><b>Signed in to GitHub as alice</b><small style="display:block;color:var(--on-surface-variant)">Uses the GitHub CLI sign-in. The token stays in the background process and is never shown or saved by Lockbox.</small></div></div>
<div class="selrow" style="margin-top:10px"><button class="btn tonal">Sign in with GitHub</button><button class="btn text">Check sign-in</button></div></div>
<div class="step glass" style="--i:1"><h3>2. Private repository</h3><div class="vx" style="display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:end"><div class="field" style="margin:0"><label>GitHub repository (owner/name)</label><div class="control focus"><span class="val">alice/lockbox-vault</span></div></div><button class="btn tonal">${ico('check')} Check</button><button class="btn text">Create private repository</button></div>
<div class="facts3"><span><b>✓</b> Private</span><span><b>✓</b> You can upload to it</span><span><b>✓</b> Ready for releases (branch main)</span></div></div>
<div class="step glass" style="--i:2"><h3>3. Use it</h3>
<div class="inl"><span class="sw on"></span><div><b>Copy every new package here</b><small>Parts of up to 1.5 GB, 900 per release, each checked by size and SHA-256.</small></div></div>
<div class="inl"><span class="sw"></span><div><b>Download from here first</b><small>Otherwise only when the registry copy is missing or unreachable.</small></div></div>
<div class="selrow" style="margin-top:8px"><button class="btn filled">Save</button><button class="btn tonal">Copy everything now</button></div>
<div class="pbar"><i></i></div><p class="help" style="margin-top:6px">3 copied, 2 already there, 0 failed.</p>
<ul class="res"><li><b>Notepad++</b> copied and verified (2 parts)</li><li><b>7-Zip</b> already there</li><li><b>VLC</b> copied and verified (1 part)</li></ul></div>
</div>`, 1100), 1440, 1100, X);

place({
  'SecondDestination.dc.html': [2000, 1600, 1440, 1100, 'Second destination: encrypted copies in a private GitHub repository', 'settings', 'Sign in with the GitHub CLI, check or create a private repository (private, writable and with one commit is required), then turn it on. Publishing copies the same encrypted layer in parts; Copy everything now brings older packages over. Installs fall back to it when the registry copy is missing.\nTry: the motion Tweak stills the step rise and the progress grow.'],
});
console.log('1 board written');
