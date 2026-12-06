'use strict';
// Generates the catalog-management and download boards from the shared board
// stylesheet, so every board keeps the same tokens, Tweaks and motion rules.
const fs = require('node:fs');
const path = require('node:path');
const D = path.join(__dirname, '..', '..', 'design');
const src = fs.readFileSync(path.join(D, 'BuilderPublish.dc.html'), 'utf8');
const head = src.slice(0, src.indexOf('</style>'));

const EXTRA = `
.lbs {
.tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--outline-variant); margin: 0 0 16px; }
.tabs span { display: inline-flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 18px; font-weight: 600; color: var(--on-surface-variant); position: relative; }
.tabs span.sel { color: var(--primary); }
.tabs span.sel::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: -1px; height: 3px; border-radius: 3px 3px 0 0; background: var(--primary); animation: grow var(--d-med) var(--e-emph) both; }
.tabs .n { min-width: 20px; height: 20px; border-radius: 10px; padding: 0 6px; font-size: 11px; display: inline-grid; place-items: center; background: var(--err); color: var(--on-err); }
.box { width: 18px; height: 18px; border-radius: 4px; box-shadow: inset 0 0 0 2px var(--outline); display: inline-grid; place-items: center; vertical-align: middle; }
.box.on { background: var(--primary); box-shadow: none; color: var(--on-primary); }
.box.on::after { content: ""; width: 9px; height: 5px; border-left: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: rotate(-45deg) translate(1px, -1px); }
.bulk { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 16px; border-radius: var(--r-m); background: var(--secondary-container); color: var(--on-secondary-container); margin-bottom: 12px; animation: rise var(--d-med) var(--e-emph) both; }
.bulk b { margin-right: auto; }
tr.selrow td { background: color-mix(in oklab, var(--primary) 7%, transparent); }
tr.newrow td { animation: flash 1.6s var(--e-std) both; }
.acts { display: flex; gap: 2px; }
.scrim2 { position: absolute; inset: 40px 0 0 0; background: var(--scrim); display: grid; place-items: center; z-index: 5; animation: fade var(--d-med) var(--e-std) both; }
.dlg { width: 720px; border-radius: var(--r-xl); background: var(--surface); box-shadow: var(--shadow-3); padding: 24px 28px; animation: pop var(--d-long) var(--e-spring) both; }
.dlg.sm { width: 520px; }
.dlg h1 { margin: 0 0 4px; font-size: 22px; font-weight: 600; }
.dlg .foot { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.hist { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.hist li { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 4px 12px; padding: 10px 12px; border-radius: var(--r-s); background: var(--surface-2); font-size: 13px; }
.hist li small { color: var(--on-surface-variant); }
.queue { display: grid; gap: 10px; }
.qi { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; gap: 2px 12px; align-items: center; padding: 12px 14px; border-radius: var(--r-m); background: var(--surface-1); animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i, 0) * 70ms); }
.qi .av { width: 40px; height: 40px; font-size: 16px; border-radius: 12px; grid-row: span 2; }
.qi .nm { font-weight: 600; } .qi .info { font-size: 12px; color: var(--on-surface-variant); font-variant-numeric: tabular-nums; }
.qi .bar { grid-column: 2 / 4; }
.upd { background: var(--tertiary-container); color: var(--on-tertiary-container); }
.dest { display: flex; gap: 10px; align-items: center; padding: 12px 14px; border-radius: var(--r-s); background: var(--surface-2); font-size: 13px; }
@keyframes grow { from { transform: scaleX(0); } to { transform: none; } }
@keyframes flash { 0% { background: color-mix(in oklab, var(--ok) 30%, transparent); } 100% { background: transparent; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
&.still *, &.still *::before, &.still *::after { animation: none !important; transition: none !important; }
}
`;

const I = {
  store: '<path d="M4 7h16l-1.5 12a2 2 0 0 1-2 1.8h-9a2 2 0 0 1-2-1.8z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
  builder: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  down: '<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  spin: '<path d="M4 4v6h6"/><path d="M5.5 15A7.5 7.5 0 1 0 6 8.5L4 10"/>',
  dots: '<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  warn: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18v.5"/>',
  export: '<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',
};
const ico = (n, c = 'ico s') => `<svg viewBox="0 0 24 24" class="${c}" aria-hidden="true" focusable="false">${I[n]}</svg>`;
const av = (name, hue) => `<span class="av" style="background:hsl(${hue} 55% 42%)">${name[0]}</span>`;

function frame(active, inner, w = 1440, h = 1000) {
  const nav = [['store', 'Store'], ['builder', 'Builder'], ['gear', 'Settings']]
    .map(([k, l]) => `<a${l === active ? ' aria-current="page"' : ''}><span class="pill">${ico(k, 'ico')}</span>${l}</a>`).join('\n');
  return `<div class="lbs {{themeCls}} {{motionCls}}" style="--seed: {{accent}}; width: 100%; min-height: ${h}px; height: ${h}px">
<div class="app"><div class="titlebar"><span class="logo"></span>Lockbox Store<span class="wc"><span>&#9472;</span><span>&#9633;</span><span>&#10005;</span></span></div>
<nav class="rail" aria-label="Workspaces"><span class="fab" title="Catalog">${ico('lock', 'ico')}</span>
${nav}
<span class="spacer"></span><span class="lockstate" title="Catalog unlocked">${ico('lock')}</span></nav>
<main class="work">${inner}</main></div>
</div>`;
}

function board(file, title, body, w = 1440, h = 1000) {
  const html = `${head}${EXTRA}</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"accent":{"editor":"color","default":"#2f5fb3","options":["#2f5fb3","#1b6b52","#8a4b0f","#6b3fa0"],"section":"Look"},"motion":{"editor":"boolean","default":true,"section":"Look"},"dark":{"editor":"boolean","default":false,"section":"Look"},"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
  renderVals() {
    return {
      accent: this.props.accent ?? "#2f5fb3",
      motionCls: (this.props.motion ?? true) ? "" : "still",
      themeCls: (this.props.dark ?? false) ? "dark" : ""
    };
  }
}
</script>
</body>
</html>
`.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
  fs.writeFileSync(path.join(D, file), html);
}

const PKGS = [
  ['7-Zip', '7zip', '24.09', 'Igor Pavlov', '1.6 MB', true, '2026-12-05', 210, 1],
  ['Notepad++', 'notepad-plus-plus', '8.7.4', 'Don Ho', '5.8 MB', true, '2026-12-06', 20, 2],
  ['Office Tools', 'office-tools', '2.4.0', 'Example Ltd', '114 MB', true, '2026-12-01', 120, 0],
  ['PuTTY', 'putty', '0.82', 'Simon Tatham', '3.5 MB', false, '2026-11-28', 300, 0],
  ['VLC media player', 'vlc', '3.0.21', 'VideoLAN', '42 MB', true, '2026-12-04', 30, 3],
];

const tabs = (sel, items) => `<div class="tabs" role="tablist">${items.map(([l, n]) => `<span role="tab"${l === sel ? ' class="sel" aria-selected="true"' : ''}>${l}${n ? ` <i class="n">${n}</i>` : ''}</span>`).join('')}</div>`;
const search = (ph, count) => `<div class="searchbar" style="margin-bottom:12px"><div class="search">${ico('search')}<span class="val ph">${ph}</span><span class="count">${count}</span></div><button class="rxbtn"><code>.*</code> Regex</button></div>`;

function catalogTable(sel = []) {
  const rows = PKGS.map(([n, id, v, pub, sz, adm, dt, hue, hist], i) => `<tr style="--i:${i}"${sel.includes(id) ? ' class="selrow"' : ''}><td><span class="box${sel.includes(id) ? ' on' : ''}"></span></td><td><b>${n}</b><br><small class="mono">${id}</small></td><td class="mono">${v}</td><td>${pub}</td><td>${sz}</td><td>${adm ? '<span class="tag admin">Required</span>' : '<span class="tag neutral">No</span>'}</td><td>${dt}</td><td>${hist ? `${hist} earlier` : 'None'}</td><td><span class="acts"><button class="iconbtn" aria-label="Edit ${n}">${ico('edit')}</button><button class="iconbtn" aria-label="New version of ${n}">${ico('plus')}</button><button class="iconbtn" aria-label="Download ${n}">${ico('down')}</button><button class="iconbtn" aria-label="Remove ${n}">${ico('trash')}</button></span></td></tr>`).join('');
  return `<div class="tblwrap"><table class="pk"><colgroup><col style="width:44px"><col style="width:22%"><col style="width:9%"><col style="width:14%"><col style="width:9%"><col style="width:11%"><col style="width:11%"><col style="width:10%"><col style="width:176px"></colgroup>
<thead><tr><th><span class="box"></span></th><th>Name</th><th>Version</th><th>Publisher</th><th>Size</th><th>Administrator</th><th>Published</th><th>History</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

const builderHead = (sub) => `<div class="page-head"><h1>Builder<span class="zh">打包</span></h1><div class="end"><span class="help">${sub}</span><button class="btn tonal">${ico('export')} Export list</button><button class="btn filled">${ico('plus')} New package</button></div></div>`;

// 1. Catalog management
board('BuilderCatalog.dc.html', 'Builder catalog: every package, edit, new version, remove',
  frame('Builder', `${builderHead('example/catalog · 5 packages · 167 MB encrypted')}
${tabs('Catalog', [['Publish'], ['Catalog', '5'], ['Activity']])}
${search('Search the catalog by name, ID, publisher or command', '5 of 5')}
<div class="bulk">${ico('check')}<b>2 selected</b><button class="btn textbtn">${ico('down')} Download</button><button class="btn textbtn">${ico('export')} Export</button><button class="btn danger">${ico('trash')} Remove 2</button></div>
${catalogTable(['putty', 'office-tools'])}
<p class="help" style="margin-top:12px">Edit changes how a package shows and installs without uploading it again. New version opens Publish with these details filled in. Remove takes the entry out of the encrypted catalog list; the opaque data stays in the registry until you delete it there.</p>`));

// 2. Edit dialog
board('BuilderEdit.dc.html', 'Edit a package, change the install command, roll back',
  frame('Builder', `${builderHead('example/catalog · 5 packages')}
${tabs('Catalog', [['Publish'], ['Catalog', '5'], ['Activity']])}
${catalogTable()}
<div class="scrim2"><div class="dlg" role="dialog" aria-label="Edit Notepad++"><h1>Edit Notepad++ 8.7.4<span class="zh">修改</span></h1><p class="help" style="margin:0 0 16px">Saved into the encrypted catalog list. Nothing is uploaded again.</p>
<div class="row"><div class="field"><label>Name</label><div class="control"><span class="val">Notepad++</span></div></div><div class="field"><label>Publisher</label><div class="control"><span class="val">Don Ho</span></div></div></div>
<div class="field"><label>Description</label><div class="control"><span class="val">Source code editor.</span></div></div>
<div class="row"><div class="field"><label>Command</label><div class="control"><span class="val mono">npp.8.7.4.Installer.x64.exe</span></div></div><div class="field"><label>Arguments</label><div class="control focus"><span class="val mono">/S /noUpdater</span></div><span class="help">Changed from <code>/S</code></span></div></div>
<div class="row"><div class="field"><label>Success exit codes</label><div class="control"><span class="val">0 3010</span></div></div><div class="setrow" style="border:0"><div class="t"><b>Requires administrator</b><span>Windows asks for consent</span></div><span class="switch on"></span></div></div>
<p class="sectlabel">Earlier versions</p><ul class="hist"><li><span><b>8.7.1</b> <small>published 2026-11-20</small></span><button class="btn outlined">${ico('undo')} Roll back to 8.7.1</button></li><li><span><b>8.6.9</b> <small>published 2026-10-02</small></span><button class="btn outlined">${ico('undo')} Roll back to 8.6.9</button></li></ul>
<div class="foot"><button class="btn textbtn">Cancel</button><button class="btn filled">${ico('check')} Save changes</button></div></div></div>`));

// 3. Remove confirmation
board('BuilderRemove.dc.html', 'Remove a package, named confirmation',
  frame('Builder', `${builderHead('example/catalog · 5 packages')}
${tabs('Catalog', [['Publish'], ['Catalog', '5'], ['Activity']])}
${catalogTable(['putty'])}
<div class="scrim2"><div class="dlg sm" role="alertdialog" aria-label="Remove PuTTY"><div class="badge-ico" style="background:var(--err-container);color:var(--on-err-container);margin-bottom:12px">${ico('warn', 'ico')}</div><h1>Remove PuTTY 0.82?</h1>
<p>PuTTY and its 0 earlier versions leave the catalog. Stores stop showing it the next time they refresh.</p>
<div class="banner warn">${ico('warn')}<span>Computers that already installed PuTTY keep it. The encrypted data stays in <b>example/catalog</b> under an opaque tag until you delete that tag in the registry.</span></div>
<div class="foot"><button class="btn textbtn">Keep it</button><button class="btn danger">${ico('trash')} Remove PuTTY</button></div></div></div>`));

// 4. Store download queue
const queue = `<section class="card"><h2>Queue<span class="zh">排隊</span></h2><p class="sub">Runs one at a time · started 14:20:11</p><div class="queue">
<div class="qi" style="--i:0">${av('7-Zip', 210)}<div class="nm">7-Zip 24.09</div><div class="info">Installed · exit 0 · 6 s</div><span class="tag ok">${ico('check')} Done</span></div>
<div class="qi" style="--i:1">${av('VLC', 30)}<div class="nm">VLC media player 3.0.21</div><div class="info">Downloading 28.1 MB of 42 MB · 7.2 MB/s</div><span class="tag neutral">${ico('spin')} 67%</span><div class="bar live"><i style="width:67%"></i></div></div>
<div class="qi" style="--i:2">${av('PuTTY', 300)}<div class="nm">PuTTY 0.82</div><div class="info">Download only, to D:\\Installers\\PuTTY</div><span class="tag neutral">Waiting</span></div>
</div><div class="row" style="margin-top:14px"><button class="btn outlined">Cancel the rest</button><button class="btn tonal">Pause after this one</button></div></section>`;
board('StoreDownloads.dc.html', 'Store: choose several, install or download only, queue',
  frame('Store', `<div class="page-head"><h1>Store<span class="zh">商店</span></h1><div class="end"><span class="help">example/catalog · updated 14:05</span><button class="btn tonal">${ico('lock')} Lock</button></div></div>
${tabs('All', [['All', ''], ['Installed', ''], ['Updates', '2']])}
${search('Search packages', '5 of 5')}
<div class="store"><div><div class="bulk">${ico('check')}<b>3 selected</b><button class="btn textbtn">${ico('folder')} Download only</button><button class="btn filled">${ico('down')} Install 3</button></div>
<div class="grid" style="--gc:2">${PKGS.map(([n, id, v, pub, sz, adm, dt, hue], i) => `<div class="pkg${['7zip', 'vlc', 'putty'].includes(id) ? ' sel' : ''}" style="--i:${i}">${av(n, hue)}<div class="nm"><span>${n}</span> <span class="ver">${v}</span></div><div class="meta">${pub} · ${sz}</div><div class="tags">${['7zip', 'vlc', 'putty'].includes(id) ? '<span class="box on"></span>' : '<span class="box"></span>'}${adm ? '<span class="tag admin">Admin</span>' : ''}</div></div>`).join('')}</div></div>
${queue}</div>`));

// 5. Installed and updates
board('StoreInstalled.dc.html', 'Store: installed on this computer, updates, history',
  frame('Store', `<div class="page-head"><h1>Store<span class="zh">商店</span></h1><div class="end"><button class="btn filled">${ico('down')} Update all (2)</button></div></div>
${tabs('Installed', [['All', ''], ['Installed', ''], ['Updates', '2']])}
<div class="tblwrap"><table class="pk"><colgroup><col style="width:28%"><col style="width:14%"><col style="width:14%"><col style="width:20%"><col style="width:24%"></colgroup>
<thead><tr><th>Package</th><th>Installed</th><th>In catalog</th><th>Last install</th><th>Action</th></tr></thead><tbody>
<tr style="--i:0"><td><b>Notepad++</b></td><td class="mono">8.7.1</td><td class="mono">8.7.4</td><td>2026-11-21 09:14 · exit 0</td><td><span class="tag upd">Update available</span> <button class="btn tonal">Update</button></td></tr>
<tr style="--i:1"><td><b>VLC media player</b></td><td class="mono">3.0.20</td><td class="mono">3.0.21</td><td>2026-11-02 18:40 · exit 0</td><td><span class="tag upd">Update available</span> <button class="btn tonal">Update</button></td></tr>
<tr style="--i:2"><td><b>7-Zip</b></td><td class="mono">24.09</td><td class="mono">24.09</td><td>2026-12-06 14:20 · exit 0</td><td><span class="tag ok">Up to date</span> <button class="btn textbtn">Reinstall</button></td></tr>
<tr style="--i:3"><td><b>Office Tools</b></td><td class="mono">2.4.0</td><td class="mono">2.4.0</td><td>2026-12-02 11:03 · exit 3010</td><td><span class="tag ok">Up to date</span> <span class="tag admin">Restart needed</span></td></tr>
</tbody></table></div>
<section class="card" style="--i:1;margin-top:20px"><h2>Install history<span class="zh">安裝紀錄</span></h2><p class="sub">Kept on this computer only. Clear it in Settings.</p>
<ul class="hist"><li><span><b>7-Zip 24.09</b> <small>2026-12-06 14:20:17 · 6 s</small></span><span class="tag ok">exit 0</span></li><li><span><b>Office Tools 2.4.0</b> <small>2026-12-02 11:03:44 · 41 s</small></span><span class="tag admin">exit 3010, restart needed</span></li><li><span><b>Office Tools 2.4.0</b> <small>2026-12-02 10:58:02 · 39 s</small></span><span class="tag err">exit 1603</span></li></ul></section>`));

// 6. Phone catalog
board('PhoneCatalog.dc.html', 'Phone, Builder catalog as cards with overflow menu',
  `<div class="lbs {{themeCls}} {{motionCls}}" style="--seed: {{accent}}; width: 100%; min-height: 1400px; height: 1400px"><div class="phone">
<div class="ptop"><span class="title">Catalog · 5</span><button class="iconbtn">${ico('search', 'ico')}</button><button class="iconbtn">${ico('dots', 'ico')}</button></div>
<div class="menu"><div>${ico('edit')} Edit</div><div>${ico('plus')} New version</div><div>${ico('undo')} Roll back</div><div>${ico('down')} Download</div><div>${ico('trash')} Remove</div></div>
<div class="pmain">${PKGS.map(([n, id, v, pub, sz, adm, dt, hue, hist], i) => `<div class="pkg" style="--i:${i}">${av(n, hue)}<div class="nm"><span>${n}</span> <span class="ver">${v}</span></div><div class="meta">${pub} · ${sz} · ${dt}</div><div class="tags">${adm ? '<span class="tag admin">Admin</span>' : ''}<span class="tag neutral">${hist} earlier</span></div></div>`).join('')}</div>
<nav class="pnav"><a><span class="pill">${ico('store', 'ico')}</span>Store</a><a aria-current="page"><span class="pill">${ico('builder', 'ico')}</span>Builder</a><a><span class="pill">${ico('gear', 'ico')}</span>Settings</a></nav></div></div>`, 360, 1400);

// canvas.json: add boards and stickies on their category pages.
const canvas = JSON.parse(fs.readFileSync(path.join(D, 'canvas.json'), 'utf8'));
const add = {
  'BuilderCatalog.dc.html': [0, 1600, 1440, 1000, 'Builder catalog: every package, edit, new version, remove', 'builder', 'The Catalog tab lists every package with search and the adjacent regex builder, checkboxes and a bulk bar. Row actions: edit, new version, download, remove.\nTry: dark and motion Tweaks; rows rise in with a stagger.\nUnbuilt: Activity tab content.'],
  'BuilderEdit.dc.html': [2000, 1600, 1440, 1000, 'Edit a package, change the install command, roll back', 'builder', 'Edit saves name, description, command, arguments, administrator and success codes into the encrypted catalog list without uploading again. Earlier versions can be rolled back.\nTry: accent Tweak on the focused field.'],
  'BuilderRemove.dc.html': [4000, 1600, 1440, 1000, 'Remove a package, named confirmation', 'builder', 'Remove names the exact package and version, says how many earlier versions go with it, and that the registry data stays until deleted there.\nTry: motion Tweak; the dialog pops in.'],
  'StoreDownloads.dc.html': [0, 1600, 1440, 1000, 'Store: choose several, install or download only, queue', 'store', 'Select several packages, then Install or Download only. The queue runs one at a time with per-item progress.\nTry: motion Tweak stills the shimmer.'],
  'StoreInstalled.dc.html': [2000, 1600, 1440, 1000, 'Store: installed on this computer, updates, history', 'store', 'Installed and Updates tabs compare what this computer installed with the catalog. Update all runs the queue. History is local.\nTry: dark Tweak.'],
  'PhoneCatalog.dc.html': [1840, 0, 360, 1400, 'Phone, Builder catalog as cards with overflow menu', 'phone', 'At 360 px the catalog table becomes cards; every row action moves into the overflow menu, none is removed.'],
};
for (const [f, [x, y, w, h, title, page, note]] of Object.entries(add)) {
  canvas.boards[f] = { x, y, w, h, title, page };
  canvas.notes[`sticky-${f.replace('.dc.html', '').toLowerCase()}`] = { x: x + w + 80, y, w: 320, fill: 'yellow', page, text: note };
}
fs.writeFileSync(path.join(D, 'canvas.json'), `${JSON.stringify(canvas, null, 2)}\n`);
console.log('boards written');
