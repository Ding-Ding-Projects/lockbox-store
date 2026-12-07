'use strict';
// Eighth design pass: the web store builder (a page builder for the catalog website) and its host panel.
const { frame, board, place } = require('./board-kit');

const X = `
.wb-bar { display: flex; align-items: center; gap: 8px; margin: 12px 0; flex-wrap: wrap; }
.wb-bar .grow { flex: 1; }
.chip2 { padding: 6px 14px; border-radius: 8px; box-shadow: inset 0 0 0 1px var(--outline-variant); font-size: 13px; }
.chip2.sel { background: var(--primary); color: var(--on-primary); box-shadow: none; }
.wb { display: grid; grid-template-columns: 300px minmax(0, 1fr) 340px; gap: 14px; }
.wb-col { padding: 14px; border-radius: var(--r-l); background: var(--surface-1); display: grid; gap: 8px; align-content: start; animation: rise var(--d-long) var(--e-emph) both; }
.wb-col h4 { margin: 6px 0 2px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--on-surface-variant); }
.pg { display: flex; justify-content: space-between; padding: 8px 12px; border-radius: 10px; font-size: 14px; }
.pg.sel { background: var(--primary-container, var(--surface-3)); font-weight: 600; }
.ly { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--surface-2); font-size: 14px; animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 50ms); }
.ly.sel { box-shadow: inset 0 0 0 2px var(--primary); background: color-mix(in oklab, var(--primary) 10%, var(--surface-2)); }
.ly .g { color: var(--on-surface-variant); letter-spacing: -2px; } .ly .n { flex: 1; } .ly .a { color: var(--on-surface-variant); font-size: 12px; }
.ly.drag { transform: rotate(-1.5deg) translateX(8px); box-shadow: 0 8px 22px rgb(0 0 0 / .18), inset 0 0 0 2px var(--primary); }
.drop { height: 3px; border-radius: 2px; background: var(--primary); }
.pal { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.pal span { padding: 8px; border-radius: 10px; border: 1px dashed var(--outline-variant); font-size: 13px; font-weight: 600; animation: pop var(--d-long) var(--e-spring) both; animation-delay: calc(var(--i,0) * 40ms); }
.pal small { display: block; font-weight: 400; color: var(--on-surface-variant); font-size: 11px; }
.pv { border-radius: var(--r-l); overflow: hidden; background: var(--surface); box-shadow: 0 10px 30px rgb(0 0 0 / .12); animation: rise var(--d-long) var(--e-emph) both; animation-delay: 80ms; }
.pv-nav { display: flex; align-items: center; gap: 10px; padding: 14px 18px; border-bottom: 1px solid var(--outline-variant); }
.pv-nav .lg { width: 28px; height: 28px; border-radius: 8px; background: linear-gradient(135deg, var(--primary), var(--tertiary)); }
.pv-nav .grow { flex: 1; } .pv-nav .on { padding: 4px 12px; border-radius: 16px; background: var(--surface-3); font-weight: 600; }
.hero2 { margin: 18px; padding: 54px 30px; border-radius: 22px; text-align: center; color: #fff; background: linear-gradient(135deg, color-mix(in oklab, var(--primary) 80%, #000), color-mix(in oklab, var(--tertiary) 80%, #000)); outline: 2px solid var(--primary); outline-offset: 5px; animation: glow 2.6s var(--e-std) infinite; }
.hero2 h2 { margin: 0 0 8px; font: 800 34px var(--font); } .hero2 p { margin: 0 0 16px; opacity: .9; }
.hero2 .cta { display: inline-block; padding: 10px 20px; border-radius: 22px; background: #fff; color: #222; font-weight: 600; }
@keyframes glow { 50% { outline-offset: 9px; } }
.grid3b { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 0 18px 18px; }
.ac { padding: 14px; border-radius: 14px; background: var(--surface-2); display: grid; gap: 4px; animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 70ms + 200ms); }
.ac .ic { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; color: #fff; font-weight: 800; }
.ac small { color: var(--on-surface-variant); }
.cap2 { text-align: center; font-size: 12px; color: var(--on-surface-variant); margin-top: 8px; }
.it { display: flex; gap: 18px; border-bottom: 1px solid var(--outline-variant); padding-bottom: 8px; font-size: 14px; }
.it .on { color: var(--primary); font-weight: 600; box-shadow: 0 10px 0 -8px var(--primary); }
.fl { display: grid; gap: 4px; font-size: 13px; } .fl label { color: var(--on-surface-variant); }
.inp { padding: 9px 12px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--outline-variant); background: var(--surface); font-size: 14px; }
.segs { display: inline-flex; border-radius: 18px; box-shadow: inset 0 0 0 1px var(--outline-variant); overflow: hidden; font-size: 13px; }
.segs span { padding: 7px 13px; } .segs .sel { background: var(--primary); color: var(--on-primary); }
.sw2 { display: flex; align-items: center; gap: 10px; font-size: 14px; }
.sw2 i { width: 40px; height: 22px; border-radius: 11px; background: var(--primary); position: relative; }
.sw2 i::after { content: ""; position: absolute; right: 3px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; }
.sw2 i.off { background: var(--surface-4); } .sw2 i.off::after { left: 3px; right: auto; }
.step { display: flex; align-items: center; gap: 8px; } .step b { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--surface-3); }
.live { padding: 14px; border-radius: 14px; background: color-mix(in oklab, #1b6b52 14%, var(--surface-2)); display: grid; gap: 8px; animation: pop var(--d-long) var(--e-spring) both; }
.live .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #2e9d6a; margin-right: 6px; animation: pulse 1.6s var(--e-std) infinite; }
@keyframes pulse { 50% { box-shadow: 0 0 0 6px rgb(46 157 106 / .25); } }
.url { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; background: var(--surface); font-family: var(--mono); font-size: 13px; }
.url .grow { flex: 1; }
.log { padding: 10px; border-radius: 10px; background: #111; color: #cfe; font: 12px var(--mono); line-height: 1.5; }
.pass { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 10px; background: var(--surface-3); font: 600 16px var(--mono); letter-spacing: .08em; }
.still .hero2, .still .live .dot { animation: none; }
`;

const left = (dragging) => `<div class="wb-col">
<h4>Pages</h4><div class="pg sel"><span>Home</span><span class="mono">/</span></div><div class="pg"><span>About</span><span class="mono">/about</span></div><div class="pg"><span>Get started</span><span class="mono">/start</span></div>
<h4>Blocks on this page</h4>
<div class="ly sel" style="--i:0"><span class="g">⋮⋮</span><span class="n">✦ Hero · Team Tools</span><span class="a">👁 ↑ ↓</span></div>
${dragging ? '<div class="drop"></div><div class="ly drag" style="--i:1"><span class="g">⋮⋮</span><span class="n">▦ App grid</span><span class="a">👁 ↑ ↓</span></div><div class="ly" style="--i:2"><span class="g">⋮⋮</span><span class="n">★ Featured app</span><span class="a">👁 ↑ ↓</span></div>'
    : '<div class="ly" style="--i:1"><span class="g">⋮⋮</span><span class="n">★ Featured app</span><span class="a">👁 ↑ ↓</span></div><div class="ly" style="--i:2"><span class="g">⋮⋮</span><span class="n">▦ App grid</span><span class="a">👁 ↑ ↓</span></div>'}
<div class="ly" style="--i:3"><span class="g">⋮⋮</span><span class="n"># Numbers</span><span class="a">👁 ↑ ↓</span></div>
<div class="ly" style="--i:4"><span class="g">⋮⋮</span><span class="n">▁ Footer</span><span class="a">👁 ↑ ↓</span></div>
<p class="help" style="margin:2px 0">Drag to reorder, or select a block and press Alt+Up or Alt+Down.</p>
<h4>Add a block</h4>
<div class="pal">${[['✦ Hero', 'Big title and a button'], ['▦ App grid', 'Every app, with search'], ['★ Featured app', 'One app and its screenshot'], ['¶ Text', 'Heading and paragraphs'], ['▣ Gallery', 'Screenshots in a row'], ['➜ Call to action', 'A banner with a button'], ['? Questions', 'Answers that open'], ['# Numbers', 'Big figures'], ['▁ Footer', 'Links and a line of text'], ['␣ Spacer', 'Room to breathe']].map(([n, d], i) => `<span style="--i:${i}">${n}<small>${d}</small></span>`).join('')}</div>
</div>`;

const bar = (w) => `<div class="wb-bar"><span class="help">Start from</span><span class="chip2 sel">Storefront</span><span class="chip2">Minimal</span><span class="chip2">Showcase</span><span class="grow"></span><span class="chip2">↶</span><span class="chip2">↷</span>${['Desktop', 'Tablet', 'Phone'].map((x) => `<span class="chip2${x === w ? ' sel' : ''}">${x}</span>`).join('')}<span class="chip2">Import design</span><span class="chip2">Export design</span></div>`;

const preview = `<div><div class="pv"><div class="pv-nav"><span class="lg"></span><b>Team Tools</b><span class="grow"></span><span class="on">Home</span><span>About</span><span>Get started</span></div>
<div class="hero2"><h2>Team Tools</h2><p>Every app here is encrypted. Sign in, pick one and download it.</p><span class="cta">Browse apps</span></div>
<div class="grid3b">${[['Notepad++', '#2f7d4f', 'Source code editor'], ['7-Zip', '#2f5fb3', 'File archiver'], ['VLC media player', '#c2570c', 'Plays everything']].map(([n, c, d], i) => `<div class="ac" style="--i:${i}"><span class="ic" style="background:${c}">${n[0]}</span><b>${n}</b><small>${d}</small></div>`).join('')}</div></div>
<p class="cap2">Live preview with your real catalog. Select a block in the preview to edit it.</p></div>`;

board('WebStoreBuilder.dc.html', 'Builder: web store builder with the Hero block selected', frame('Builder', `
<div class="page-head"><h1>Builder<span class="zh">打包工具</span></h1><div class="end"><span class="help">Publish · Catalog · <b>Web store</b></span></div></div>
${bar('Desktop')}
<div class="wb">${left(true)}${preview}
<div class="wb-col"><div class="it"><span class="on">Block</span><span>Page</span><span>Site</span><span>Host</span></div>
<div style="display:flex;align-items:center;gap:8px"><b>✦ Hero</b><span class="grow" style="flex:1"></span><span class="btn text">Duplicate</span><span class="btn text" style="color:var(--error,#b3261e)">Delete</span></div>
<div class="fl"><label>Title</label><div class="inp">Team Tools</div></div>
<div class="fl"><label>Subtitle</label><div class="inp">Every app here is encrypted. Sign in, pick one and download it.</div></div>
<div class="fl"><label>Background</label><div class="segs"><span class="sel">Gradient</span><span>Accent</span><span>Image</span><span>Plain</span></div></div>
<div class="fl"><label>Alignment</label><div class="segs"><span>Left</span><span class="sel">Centre</span></div></div>
<div class="fl"><label>Height</label><div class="segs"><span>Short</span><span class="sel">Medium</span><span>Tall</span></div></div>
<div class="fl"><label>Button goes to</label><div class="inp">Scroll to the app grid ▾</div></div>
</div></div>`), 1600, 1000, X);

board('WebStoreHost.dc.html', 'Builder: host the web store on your network', frame('Builder', `
<div class="page-head"><h1>Builder<span class="zh">打包工具</span></h1><div class="end"><span class="help">Publish · Catalog · <b>Web store</b></span></div></div>
${bar('Phone')}
<div class="wb">${left(false)}<div style="display:grid;justify-items:center"><div style="width:390px">${preview}</div></div>
<div class="wb-col"><div class="it"><span>Block</span><span>Page</span><span>Site</span><span class="on">Host</span></div>
<p class="help" style="margin:0">Writes a folder with the store, its Dockerfile and compose.yaml. Visitors on your network sign in with the passcode; the catalog password stays on the server.</p>
<div class="fl"><label>Folder</label><div class="inp">D:\\WebStores\\team-tools</div></div>
<div class="fl"><label>Port on this computer</label><div class="step"><b>−</b><div class="inp" style="width:80px;text-align:center">8080</div><b>+</b></div></div>
<div class="sw2"><i></i>Visitors can download installers</div>
<div class="sw2"><i></i>Show screenshots</div>
<div class="sw2"><i class="off"></i>Show install commands</div>
<div class="sw2"><i></i>Put the catalog password and pull token in .env for me</div>
<div class="fl"><label>Visitor passcode (shown once)</label><div class="pass">cedar-lantern-42<span style="flex:1"></span><span class="btn text">Copy</span></div></div>
<div class="live"><b><span class="dot"></span>Running with Docker</b>
<div class="url"><span class="grow">http://office-pc.local:8080/</span><span class="btn text">Open</span><span class="btn text">Copy</span></div>
<div class="url"><span class="grow">http://192.0.2.20:8080/</span><span class="btn text">Open</span><span class="btn text">Copy</span></div>
<span class="btn tonal">Stop</span></div>
<div class="log">LOCKBOX-WEBSTORE-READY port=8080<br>healthz ok · 5 apps · sign-in limited to 10 a minute</div>
</div></div>`), 1600, 1000, X);

place({
  'WebStoreBuilder.dc.html': [2000, 4600, 1600, 1000, 'Builder: web store builder with the Hero block selected', 'builder', 'A page builder for the catalog website: pages, ten block types, drag-and-drop layers (shown mid-drag), a live preview with the real catalog and a rich inspector for the selected block. Undo, redo, templates, import and export across the top.\nTry: the motion Tweak stills the selection glow and the rise-in; the accent Tweak recolours the hero and the selection ring.'],
  'WebStoreHost.dc.html': [0, 5800, 1600, 1000, 'Builder: host the web store on your network', 'builder', 'The Host tab writes the server, Dockerfile, compose file and .env, shows the visitor passcode once, then runs the store here or with Docker and lists its network links with Open and Copy. Phone width shows the narrow preview.\nTry: the motion Tweak stops the live dot pulsing.\nNot built: Start with Docker verified on a real Docker Desktop install.'],
});
console.log('2 boards written');
