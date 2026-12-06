'use strict';
// Fourth design pass: the visual builder (file cards, detected installer,
// argument chips, command line, Test) and the repository picker.
const { ico, frame, board, place } = require('./board-kit');

const X = `
.lbs {
.files { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 10px 0 14px; }
.fcard { display: flex; gap: 12px; align-items: center; padding: 14px; border-radius: var(--r-l); background: var(--surface); box-shadow: inset 0 0 0 1px var(--outline-variant); animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 70ms); transition: transform var(--d-med) var(--e-spring); }
.fcard:hover { transform: translateY(-3px); box-shadow: var(--shadow-2), inset 0 0 0 1px var(--outline-variant); }
.fcard.on { background: var(--primary-container); color: var(--on-primary-container); box-shadow: inset 0 0 0 2px var(--primary), var(--shadow-1); }
.fcard .fi { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; font: 700 14px var(--mono); background: var(--surface-3); flex: none; }
.fcard .fi.msi { background: var(--ok-container); color: var(--on-ok-container); } .fcard .fi.cmd { background: var(--warn-container); color: var(--on-warn-container); }
.fcard b { font-family: var(--mono); word-break: break-all; display: block; } .fcard small { opacity: .8; }
.detect { display: flex; gap: 16px; align-items: center; padding: 18px; border-radius: var(--r-l); background: linear-gradient(120deg, var(--primary-container), color-mix(in oklab, var(--tertiary-container) 70%, var(--primary-container))); color: var(--on-primary-container); animation: pop var(--d-long) var(--e-spring) both; }
.detect .badge { width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; background: var(--primary); color: var(--on-primary); font-weight: 800; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px; border-radius: var(--r-m); background: var(--surface-2); min-height: 52px; align-items: center; }
.achip { display: inline-flex; align-items: center; gap: 4px; padding: 4px 6px 4px 10px; border-radius: 12px; background: var(--surface); box-shadow: inset 0 0 0 1px var(--outline-variant); font-family: var(--mono); animation: pop var(--d-med) var(--e-spring) both; animation-delay: calc(var(--i,0) * 60ms); }
.achip .x { width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; color: var(--on-surface-variant); }
.achip.new { box-shadow: inset 0 0 0 2px var(--primary); }
.term { background: #0d1017; color: #d7e3ff; border-radius: var(--r-m); padding: 14px 16px; font: 13px/1.6 var(--mono); box-shadow: var(--shadow-2); }
.term .p { color: #7fd3a0; } .term .ok { color: #8fe3a8; } .term .dim { color: #8a93a6; }
.term .cursor { display: inline-block; width: 8px; height: 15px; background: #d7e3ff; vertical-align: -2px; animation: blink 1s steps(1) infinite; }
@keyframes blink { 50% { opacity: 0; } }
.verdict { display: grid; grid-template-columns: 64px 1fr; gap: 16px; align-items: center; padding: 18px; border-radius: var(--r-l); background: var(--ok-container); color: var(--on-ok-container); animation: pop var(--d-long) var(--e-spring) both; position: relative; overflow: hidden; }
.verdict .big { width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; background: var(--ok); color: #fff; }
.verdict::after { content: ""; position: absolute; inset: 0; background: radial-gradient(circle at 15% 20%, #fff6 0 4px, transparent 5px), radial-gradient(circle at 70% 30%, #ffe06688 0 5px, transparent 6px), radial-gradient(circle at 45% 80%, #4fc3f788 0 4px, transparent 5px); animation: confetti 1.8s var(--e-emph) both; pointer-events: none; }
@keyframes confetti { from { transform: translateY(-30px); opacity: 0; } 50% { opacity: 1; } to { transform: translateY(10px); opacity: .7; } }
.facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 16px; } .facts dt { font-weight: 700; } .facts dd { margin: 0; }
.rplist { display: grid; gap: 8px; padding: 6px; border-radius: var(--r-l); background: var(--surface-2); }
.rp { display: flex; gap: 12px; align-items: center; padding: 12px 14px; border-radius: var(--r-m); background: var(--surface); animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 60ms); }
.rp.on { background: var(--primary-container); color: var(--on-primary-container); box-shadow: inset 0 0 0 2px var(--primary); }
.rp .av { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; font-weight: 800; background: hsl(var(--h) 70% 85%); color: hsl(var(--h) 60% 22%); }
.rp b { font-family: var(--mono); } .rp .meta { flex: 1; display: flex; flex-direction: column; } .rp small { opacity: .8; }
.dlg { max-width: 720px; margin: 24px auto 0; padding: 24px; border-radius: var(--r-xl); background: var(--surface-1); box-shadow: var(--shadow-3); animation: pop var(--d-long) var(--e-spring) both; }
}
`;

board('VisualBuilder.dc.html', 'Visual builder: choose what runs and build its arguments', frame('Builder', `
<div class="page-head"><h1>Choose what runs<span class="zh">揀要執行嘅檔案</span></h1><div class="end"><span class="help">D:\\Installers\\Notepad++ · 3 files · 6.1 MB</span></div></div>
<div class="files">
<div class="fcard on" style="--i:0"><span class="fi">EXE</span><div><b>npp.8.7.4.Installer.x64.exe</b><small>5.8 MB · NSIS (Nullsoft)</small><br><span class="tag ok">Recommended</span></div></div>
<div class="fcard" style="--i:1"><span class="fi cmd">&gt;_</span><div><b>remove-old-version.cmd</b><small>912 B · Script</small></div></div>
<div class="fcard" style="--i:2"><span class="fi msi">MSI</span><div><b>plugins/NppPlugins.msi</b><small>310 KB · Windows Installer</small></div></div>
</div>
<div class="detect"><span class="badge">NSIS</span><div style="flex:1"><b>Detected: NSIS (Nullsoft)</b><br><span>Suggested silent arguments: <code>/S</code>. This type usually installs for all users and needs administrator rights.</span></div><button class="btn filled">${ico('check')} Use suggested</button></div>
<section class="card glass" style="margin-top:16px"><div class="actions" style="margin:0"><h2 style="margin:0">Arguments</h2><span class="end"><button class="btn textbtn">Edit as text</button></span></div>
<div class="chips" style="margin-top:10px"><span class="achip" style="--i:0">/S<span class="x">&#10005;</span></span><span class="achip new" style="--i:1">/noUpdater<span class="x">&#10005;</span></span><span class="help">Use the arrows on a chip to move it.</span></div>
<div class="field" style="margin-top:12px"><div class="control focus"><span class="val ph">Add an argument and press Enter, for example /norestart</span></div></div>
<div class="selrow"><span class="chip">NSIS /S</span><span class="chip">Inno Setup</span><span class="chip">MSI /qn</span><span class="chip">InstallShield</span><span class="chip">WiX /quiet</span><span class="chip">--silent</span></div>
<div class="term" style="margin-top:14px"><span class="p"># </span>npp.8.7.4.Installer.x64.exe /S /noUpdater <span class="tag admin">as administrator</span><span class="cursor"></span></div></section>`), 1440, 1000, X);

board('BuilderTest.dc.html', 'Test before publishing: real run, live output, clear verdict', frame('Builder', `
<div class="page-head"><h1>Test before publishing<span class="zh">發佈前測試</span></h1><div class="end"><button class="btn filled lg">${ico('spin')} Test again</button></div></div>
<div class="banner warn"><span>The test runs the command from the folder exactly as the Store will after decrypting. It really installs the software on this computer.</span></div>
<div class="row" style="--cols:2;align-items:start;margin-top:16px"><div>
<div class="verdict"><span class="big">${ico('check', 'ico')}</span><div><b style="font-size:20px">Test passed</b><br><span>The installer finished with a success code.</span></div></div>
<section class="card glass" style="margin-top:16px"><dl class="facts"><dt>Exit code</dt><dd>0</dd><dt>Took</dt><dd>14 s</dd><dt>Counts as</dt><dd>success (0 and 3010 are success)</dd><dt>Finished</dt><dd>14:21:06</dd></dl>
<div class="actions"><span class="help">A failing code shakes the card red and suggests the other arguments.</span></div></section></div>
<div class="term"><span class="dim">14:20:52</span>  <span class="p">#</span> npp.8.7.4.Installer.x64.exe /S /noUpdater  <span class="dim">(as administrator)</span>
<br><span class="dim">14:20:53</span>  Windows asked for administrator consent: approved
<br><span class="dim">14:21:06</span>  <span class="ok">exit code 0 · 14 s</span><br><span class="cursor"></span></div></div>`), 1440, 1000, X);

board('RepoPicker.dc.html', 'Repository picker: your repositories, recent, access at a glance', frame('Store', `
<div class="dlg"><div class="actions" style="margin:0"><h2 style="margin:0">Choose a repository<span class="zh">揀儲存庫</span></h2><span class="end"><button class="btn textbtn">${ico('spin')} Refresh</button></span></div>
<p class="help">Signed in as example (Docker Desktop) on registry-1.docker.io</p>
<div class="searchbar"><div class="search"><span class="val ph">Search repositories</span></div><span class="rxbtn">.*</span></div>
<div class="tabs" style="margin:10px 0"><span class="sel">Your repositories</span><span>Recent</span></div>
<div class="rplist">
<div class="rp on" style="--i:0;--h:30"><span class="av">C</span><div class="meta"><b>example/catalog</b><small>private · updated 06/12/2026 14:05 · recent</small></div><span class="tag ok">Read and write</span><span class="tag ok">Catalog found</span></div>
<div class="rp" style="--i:1;--h:140"><span class="av">W</span><div class="meta"><b>example/work-apps</b><small>private · updated 30/11/2026 10:00</small></div><button class="btn textbtn">Check access</button></div>
<div class="rp" style="--i:2;--h:250"><span class="av">W</span><div class="meta"><b>example/website</b><small>public · updated 12/11/2026 08:00</small></div><span class="tag ok">Read and write</span><span class="tag neutral">No catalog yet</span></div>
<div class="rp" style="--i:3;--h:320"><span class="av">A</span><div class="meta"><b>family/apps</b><small>private · organization · updated 02/10/2026 19:30</small></div><button class="btn textbtn">Check access</button></div>
</div>
<div class="field" style="margin-top:12px"><label>Or type one</label><div class="control"><span class="val">example/catalog</span></div></div>
<div class="actions"><button class="btn textbtn">Create a catalog</button><span class="end"><button class="btn textbtn">Cancel</button><button class="btn filled">Use this repository</button></span></div></div>`), 1440, 1000, X);

place({
  'VisualBuilder.dc.html': [0, 2800, 1440, 1000, 'Visual builder: choose what runs and build its arguments', 'builder', 'Every runnable file is a card; Lockbox reads each one and names its installer technology with the silent arguments it documents. Arguments are chips you add, move and remove; the dark command line shows exactly what will run.\nTry: the motion Tweak stills the card rise and the chip pop.'],
  'BuilderTest.dc.html': [2000, 2800, 1440, 1000, 'Test before publishing: real run, live output, clear verdict', 'builder', 'Test really runs the command from the folder, after a confirmation that says so. Output streams into the console; the verdict card names the exit code, time and whether it counts as success. A failure shakes red and stays.\nTry: dark Tweak for the console contrast.'],
  'RepoPicker.dc.html': [0, 2800, 1440, 1000, 'Repository picker: your repositories, recent, access at a glance', 'store', 'Browse beside every repository field opens this picker. It lists the account and its organizations from Docker Hub (or the registry catalog), with search and the regex builder, a Recent tab, and Check access that shows read, write and whether a catalog is already there.\nStill unbuilt here: paging past 1000 repositories.'],
});
console.log('3 boards written');
