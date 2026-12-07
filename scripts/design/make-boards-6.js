'use strict';
// Seventh design pass: screenshots, and a catalog that behaves like a store
// (Add an app, Edit this app, New version from the Store).
const { ico, frame, board, place } = require('./board-kit');

const X = `
.st2 { display: grid; grid-template-columns: minmax(0, 1fr) 560px; gap: 20px; margin-top: 14px; }
.list2 { display: grid; gap: 10px; align-content: start; }
.p2 { display: grid; grid-template-columns: 44px 1fr auto; gap: 4px 14px; align-items: center; padding: 14px 16px; border-radius: var(--r-m); background: var(--surface-1); box-shadow: inset 0 0 0 1px var(--outline-variant); animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 60ms); }
.p2.sel { box-shadow: inset 0 0 0 2px var(--primary); background: color-mix(in oklab, var(--primary) 7%, var(--surface-1)); }
.p2 .av2 { width: 44px; height: 44px; border-radius: 14px; display: grid; place-items: center; font-weight: 800; color: #fff; }
.p2 b { font-size: 15px; } .p2 small { display: block; color: var(--on-surface-variant); }
.det { padding: 22px; border-radius: var(--r-xl); background: var(--surface-2); display: grid; gap: 14px; align-content: start; animation: rise var(--d-long) var(--e-emph) both; animation-delay: 120ms; }
.det h2 { margin: 0; font: 600 24px var(--font); }
.gal { display: grid; grid-auto-flow: column; grid-auto-columns: 74%; gap: 10px; overflow: hidden; }
.shotph { position: relative; aspect-ratio: 16 / 10; border-radius: var(--r-m); overflow: hidden; background: var(--surface-4); animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 90ms + 200ms); }
.shotph .win { position: absolute; inset: 10% 8% 0 8%; border-radius: 10px 10px 0 0; background: var(--surface); box-shadow: 0 10px 30px rgb(0 0 0 / .18); }
.shotph .win::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 14%; border-radius: 10px 10px 0 0; background: color-mix(in oklab, var(--primary) 30%, var(--surface-2)); }
.shotph .win::after { content: ""; position: absolute; left: 6%; right: 40%; top: 26%; height: 8%; border-radius: 6px; background: var(--surface-3); box-shadow: 0 18px 0 var(--surface-3), 0 36px 0 var(--surface-3); }
.shotph.b { background: linear-gradient(135deg, color-mix(in oklab, var(--tertiary) 40%, var(--surface-3)), var(--surface-4)); }
.shotph .cap { position: absolute; inset: auto 0 0 0; padding: 22px 12px 8px; color: #fff; font-size: 12px; background: linear-gradient(transparent, rgb(0 0 0 / .62)); }
.facts2 { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; margin: 0; font-size: 13px; } .facts2 dt { color: var(--on-surface-variant); } .facts2 dd { margin: 0; }
.acts2 { display: flex; flex-wrap: wrap; gap: 8px; }
.sample { display: inline-block; margin-left: 8px; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; background: var(--surface-4); color: var(--on-surface-variant); vertical-align: middle; }
.shots2 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 8px; }
.tile { display: grid; gap: 6px; padding: 8px; border-radius: var(--r-m); background: var(--surface-2); animation: pop var(--d-long) var(--e-spring) both; animation-delay: calc(var(--i,0) * 70ms); }
.tile .capin { min-height: 34px; display: flex; align-items: center; padding: 0 10px; border-radius: 4px; background: var(--surface); box-shadow: inset 0 0 0 1px var(--outline-variant); font-size: 13px; color: var(--on-surface-variant); }
.tile .capin.on { color: var(--on-surface); box-shadow: inset 0 0 0 2px var(--primary); }
.tile .tacts { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--on-surface-variant); }
.tile .tacts span.grow { flex: 1; text-align: center; }
.ib { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-3); font-weight: 700; }
.ib.x { color: var(--error, #b3261e); }
.drop2 { display: grid; place-items: center; align-content: center; gap: 4px; border-radius: var(--r-m); border: 2px dashed var(--primary); color: var(--primary); font-weight: 600; background: color-mix(in oklab, var(--primary) 8%, transparent); animation: breathe 2.4s var(--e-std) infinite; }
.drop2 .big { font-size: 34px; line-height: 1; }
@keyframes breathe { 50% { background: color-mix(in oklab, var(--primary) 16%, transparent); } }
.still .drop2 { animation: none; }
.form2 { margin-top: 14px; padding: 22px; border-radius: var(--r-l); background: var(--surface-1); display: grid; gap: 14px; }
.row2 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.lbx { position: absolute; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / .78); z-index: 5; animation: fade var(--d-med) var(--e-std) both; }
.lbx .panel { width: 1040px; padding: 16px; border-radius: var(--r-xl); background: var(--surface); display: grid; gap: 10px; animation: pop var(--d-long) var(--e-spring) both; }
.lbx .shotph { aspect-ratio: 16 / 9; }
.lbx .nav { display: flex; justify-content: center; align-items: center; gap: 14px; }
@keyframes fade { from { opacity: 0; } }
.emptyc { margin-top: 14px; padding: 40px; border-radius: var(--r-xl); background: var(--surface-1); text-align: center; display: grid; gap: 12px; justify-items: center; }
.emptyc .big { width: 72px; height: 72px; border-radius: 22px; display: grid; place-items: center; font-size: 34px; background: var(--primary-container, var(--surface-3)); color: var(--primary); animation: pop var(--d-long) var(--e-spring) both; }
`;

const shot = (cls, cap, i) => `<div class="shotph ${cls}" style="--i:${i}"><div class="win"></div>${cap ? `<span class="cap">${cap}</span>` : ''}</div>`;
const app = (name, sub, col, i, sel = '') => `<div class="p2 ${sel}" style="--i:${i}"><span class="av2" style="background:${col}">${name[0]}</span><div><b>${name}</b><small>${sub}</small></div><span class="tag">${i === 0 ? 'Update' : 'Installed'}</span></div>`;

board('StoreGallery.dc.html', 'Store: an app page with screenshots, Add an app and Edit this app', frame('Store', `
<div class="page-head"><h1>Team Tools<span class="zh">團隊工具</span></h1><div class="end"><span class="help">The catalog is the store: its name is the heading</span><button class="btn tonal">＋ Add an app</button></div></div>
<div class="st2">
<div class="list2">${app('Notepad++', 'Don Ho · 8.7.4', '#2f7d4f', 0, 'sel')}${app('7-Zip', 'Igor Pavlov · 24.09', '#2f5fb3', 1)}${app('VLC media player', 'VideoLAN · 3.0.21', '#c2570c', 2)}${app('PuTTY', 'Simon Tatham · 0.82', '#6b3fa0', 3)}</div>
<div class="det">
<div><h2>Notepad++ <span class="sample">Sample screenshots</span></h2><p class="help" style="margin:4px 0 0">Don Ho · notepad-plus-plus</p></div>
<div class="gal">${shot('', 'Editing with syntax colours', 0)}${shot('b', 'Plugins', 1)}</div>
<p style="margin:0">Source code editor with tabs, macros and plugins.</p>
<dl class="facts2"><dt>Version</dt><dd>8.7.4</dd><dt>Download</dt><dd>5.0 MB</dd><dt>Command</dt><dd class="mono">npp.8.7.4.Installer.x64.exe /S</dd><dt>Screenshots</dt><dd>2, encrypted like the package</dd></dl>
<div class="acts2"><button class="btn filled">Update</button><button class="btn tonal">Download only</button><button class="btn text">Edit this app</button><button class="btn text">New version</button></div>
</div></div>`), 1440, 1000, X);

board('StoreViewer.dc.html', 'Store: full-size screenshot viewer', frame('Store', `
<div class="page-head"><h1>Team Tools</h1></div>
<div class="lbx"><div class="panel">${shot('', '', 0)}<p style="margin:0;text-align:center">Editing with syntax colours <span class="sample">Sample</span></p>
<div class="nav"><button class="btn tonal">‹</button><span class="help">1 / 2</span><button class="btn tonal">›</button><button class="btn text">Close</button></div>
<p class="help" style="text-align:center;margin:0">Arrow keys step through the screenshots. Escape or a click outside closes the viewer.</p></div></div>`), 1440, 1000, X);

board('BuilderShots.dc.html', 'Builder: screenshots in the publish form, and Add an app', frame('Builder', `
<div class="page-head"><h1>Builder<span class="zh">打包工具</span></h1><div class="end"><span class="help">Opened from Add an app: an empty form</span></div></div>
<div class="form2">
<h3 style="margin:0">3. Describe the package</h3>
<div class="row2"><div class="field" style="margin:0"><label>Name</label><div class="control focus"><span class="val">Notepad++</span></div></div><div class="field" style="margin:0"><label>Package ID</label><div class="control"><span class="val mono">notepad-plus-plus</span></div></div><div class="field" style="margin:0"><label>Version</label><div class="control"><span class="val">8.7.4</span></div></div><div class="field" style="margin:0"><label>Publisher</label><div class="control"><span class="val">Don Ho</span></div></div></div>
<div><b>Screenshots</b> <span class="help">Up to 8 PNG, JPEG or WebP images. They are encrypted like the package, and camera or location details are removed.</span></div>
<div class="shots2">
<div class="tile" style="--i:0">${shot('', '', 0)}<div class="capin on">Editing with syntax colours</div><div class="tacts"><span class="ib">‹</span><span class="grow">1920×1200</span><span class="ib">›</span><span class="ib x">✕</span></div></div>
<div class="tile" style="--i:1">${shot('b', '', 1)}<div class="capin">Plugins</div><div class="tacts"><span class="ib">‹</span><span class="grow">1600×1000</span><span class="ib">›</span><span class="ib x">✕</span></div></div>
<div class="tile" style="--i:2">${shot('', '', 2)}<div class="capin">Caption (optional)</div><div class="tacts"><span class="ib">‹</span><span class="grow">1280×800</span><span class="ib">›</span><span class="ib x">✕</span></div></div>
<div class="drop2"><span class="big">＋</span>Add screenshots<small class="help">or drop images here</small></div>
</div>
</div>
<div class="emptyc"><span class="big">＋</span><h2 style="margin:0">This catalog has no apps yet</h2><p class="help" style="margin:0">Package an installer folder and it appears in the Store as soon as it is published.</p><button class="btn filled">Add an app</button></div>`), 1440, 1000, X);

place({
  'StoreGallery.dc.html': [2000, 2800, 1440, 1000, 'Store: an app page with screenshots, Add an app and Edit this app', 'store', 'A catalog is a store, so its name is the heading. Add an app opens an empty publish form; Edit this app and New version work from the app page. Screenshots show as a gallery and are decrypted on demand.\nTry: the motion Tweak stills the gallery rise; the accent Tweak recolours the selection.\nNot built: copying screenshots to the second destination.'],
  'StoreViewer.dc.html': [0, 4000, 1440, 1000, 'Store: full-size screenshot viewer', 'store', 'Selecting a screenshot opens it full size with its caption. Arrow keys and buttons step through; Escape or a click outside closes.\nTry: the motion Tweak stills the pop-in.'],
  'BuilderShots.dc.html': [0, 4600, 1440, 1000, 'Builder: screenshots in the publish form, and Add an app', 'builder', 'Add screenshots or drop images onto the area. Each gets a caption, arrows to reorder and a remove button. Images are re-encoded (metadata removed), encrypted and padded before upload. The same editor is in the edit dialog. Below: the empty catalog offers Add an app.\nTry: the motion Tweak stops the drop area breathing.'],
});
console.log('3 boards written');
