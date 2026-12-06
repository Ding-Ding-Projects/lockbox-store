'use strict';
// Fifth design pass: the options builder for each installer type and the
// vendor switch builder.
const { ico, frame, board, place } = require('./board-kit');

const X = `
.lbs {
.ogrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
.opt { padding: 14px; border-radius: var(--r-m); background: var(--surface-2); display: flex; gap: 12px; align-items: flex-start; animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 50ms); }
.opt b { display: block; } .opt small { color: var(--on-surface-variant); display: block; } .opt code { font: 12px var(--mono); color: var(--on-surface-variant); }
.sw { flex: none; width: 52px; height: 32px; border-radius: 16px; background: var(--surface-4); position: relative; box-shadow: inset 0 0 0 2px var(--outline); }
.sw::after { content: ""; position: absolute; left: 8px; top: 8px; width: 16px; height: 16px; border-radius: 50%; background: var(--outline); transition: all var(--d-med) var(--e-spring); }
.sw.on { background: var(--primary); box-shadow: none; } .sw.on::after { left: 24px; top: 4px; width: 24px; height: 24px; background: var(--on-primary); }
.seg2 { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.seg2 span { padding: 6px 12px; border-radius: 999px; box-shadow: inset 0 0 0 1px var(--outline); font-size: 13px; }
.seg2 .sel { background: var(--primary); color: var(--on-primary); box-shadow: none; }
.vx { display: grid; grid-template-columns: 1.2fr 1fr 1fr auto; gap: 12px; align-items: end; }
.term { background: #0d1017; color: #d7e3ff; border-radius: var(--r-m); padding: 14px 16px; font: 13px/1.6 var(--mono); }
.term .p { color: #7fd3a0; } .term .hl { background: #2f5fb355; border-radius: 4px; padding: 0 3px; }
}
`;

board('OptionsBuilder.dc.html', 'Options builder: every documented switch for this installer type', frame('Builder', `
<div class="page-head"><h1>Inno Setup options<span class="zh">Inno Setup 選項</span></h1><div class="end"><span class="help">Changing one rewrites the arguments</span></div></div>
<div class="ogrid">
<div class="opt" style="--i:0;grid-column:span 2"><div><b>Window</b><div class="seg2"><span class="sel">Nothing shown</span><span>Progress only</span><span>Normal wizard</span></div></div></div>
<div class="opt" style="--i:1"><span class="sw on"></span><div><b>Never restart</b><code>/NORESTART</code></div></div>
<div class="opt" style="--i:2"><span class="sw on"></span><div><b>Suppress message boxes</b><code>/SUPPRESSMSGBOXES</code></div></div>
<div class="opt" style="--i:3"><span class="sw on"></span><div><b>Skip the "This will install" prompt</b><code>/SP-</code></div></div>
<div class="opt" style="--i:4"><span class="sw"></span><div><b>Close running copies first</b><code>/CLOSEAPPLICATIONS</code></div></div>
<div class="opt" style="--i:5;grid-column:span 2"><div style="flex:1"><b>Install for</b><div class="seg2"><span>Installer default</span><span class="sel">All users</span><span>Current user</span></div></div></div>
<div class="opt" style="--i:6"><div style="flex:1"><b>Tasks</b><small>!desktopicon skips the desktop shortcut</small><div class="field" style="margin:6px 0 0"><div class="control"><span class="val">!desktopicon</span></div></div></div></div>
<div class="opt" style="--i:7;grid-column:span 2"><div style="flex:1"><b>Install folder</b><div class="field" style="margin:6px 0 0"><div class="control focus"><span class="val">C:\Program Files\Notepad++</span></div></div></div></div>
<div class="opt" style="--i:8"><div style="flex:1"><b>Log file</b><div class="field" style="margin:6px 0 0"><div class="control"><span class="val ph">%TEMP%\app-setup.log</span></div></div></div></div>
</div>
<section class="card glass" style="margin-top:16px"><h2>Add a vendor switch<span class="zh">加入廠商開關</span></h2><p class="sub">For options the installer documents that are not listed, such as skipping prerequisites at the end. Check the exact name, then run Test.</p>
<div class="vx"><div class="field" style="margin:0"><label>Style</label><div class="control"><span class="val">/Name or /Name=value</span></div></div>
<div class="field" style="margin:0"><label>Name</label><div class="control focus"><span class="val">NoPrereqs</span></div></div>
<div class="field" style="margin:0"><label>Value (optional)</label><div class="control"><span class="val ph">none</span></div></div>
<button class="btn tonal">${ico('check')} Add switch</button></div>
<div class="selrow" style="margin-top:10px"><span class="help">Examples to adapt:</span><span class="chip">Skip prerequisites</span><span class="chip">Do not launch when done</span><span class="chip">Language</span><span class="chip">Prerequisite property (MSI)</span></div></section>
<div class="term" style="margin-top:14px"><span class="p">&gt; </span>setup.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- <span class="hl">/ALLUSERS</span> /DIR="C:\Program Files\Notepad++" /TASKS=!desktopicon <span class="hl">/NoPrereqs</span></div>`, 1100), 1440, 1100, X);

place({
  'OptionsBuilder.dc.html': [4000, 2800, 1440, 1100, 'Options builder: every documented switch for this installer type', 'builder', 'The detected installer type opens its own options: switches, choices and fields for the switches it documents (Inno Setup, NSIS, MSI, WiX Burn, InstallShield, Advanced Installer, Squirrel). Each change rewrites the argument chips; unknown arguments are kept. The vendor switch form adds anything else, like skipping prerequisites, in the style the vendor uses.\nTry: the motion Tweak stills the switch spring.'],
});
console.log('1 board written');
