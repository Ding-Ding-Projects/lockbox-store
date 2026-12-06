'use strict';
// Third design pass: Docker quick sign-in, assisted catalog creation, and the
// appearance editor with the infinite colour picker and the animated rainbow.
const fs = require('node:fs');
const path = require('node:path');
const D = path.join(__dirname, '..', '..', 'design');
const src = fs.readFileSync(path.join(D, 'BuilderCatalog.dc.html'), 'utf8');
const head = src.slice(0, src.indexOf('</style>'));
const EXTRA = `
.lbs {
@property --hue { syntax: "<number>"; inherits: true; initial-value: 0; }
@keyframes huespin { from { --hue: 0; } to { --hue: 360; } }
.rainbow-on { animation: huespin 8s linear infinite; }
.aurora { position: absolute; inset: -40% -10% auto -10%; height: 420px; filter: blur(60px); opacity: .55; background: conic-gradient(from calc(var(--hue) * 1deg), #ff5e7e, #ffb347, #ffe066, #6be585, #4fc3f7, #7c6cff, #ff5e7e); animation: huespin 8s linear infinite; pointer-events: none; z-index: 0; }
.work > * { position: relative; z-index: 1; }
.glass { background: color-mix(in oklab, var(--surface-1) 78%, transparent); backdrop-filter: blur(18px); }
.big-step { display: grid; grid-template-columns: 56px 1fr; gap: 16px; align-items: start; padding: 18px; border-radius: var(--r-l); background: var(--surface-1); margin-bottom: 12px; animation: rise var(--d-long) var(--e-emph) both; animation-delay: calc(var(--i,0) * 80ms); }
.big-step .n { width: 56px; height: 56px; border-radius: 18px; display: grid; place-items: center; font-weight: 800; font-size: 22px; background: var(--primary-container); color: var(--on-primary-container); }
.big-step.done .n { background: var(--ok-container); color: var(--on-ok-container); }
.found { display: flex; gap: 14px; align-items: center; padding: 16px; border-radius: var(--r-l); background: linear-gradient(135deg, color-mix(in oklab, var(--primary) 22%, var(--surface-1)), var(--surface-1)); box-shadow: inset 0 0 0 2px var(--primary); animation: pop var(--d-long) var(--e-spring) both; }
.whale { width: 56px; height: 56px; border-radius: 16px; display: grid; place-items: center; background: #1d63ed; color: #fff; font-weight: 800; font-size: 22px; }
.pickgrid { display: grid; grid-template-columns: 300px 1fr; gap: 20px; }
.field2d { height: 220px; border-radius: var(--r-m); position: relative; background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(218 70% 50%)); }
.field2d i { position: absolute; left: 68%; top: 30%; width: 20px; height: 20px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 1px #0006; transform: translate(-50%,-50%); }
.hueslider { height: 16px; border-radius: 8px; margin-top: 12px; background: linear-gradient(90deg, red, #ff0, lime, cyan, blue, #f0f, red); position: relative; }
.hueslider i { position: absolute; left: 60%; top: -4px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 1px 4px #0006; }
.xl { display: grid; grid-template-columns: auto 1fr auto; gap: 6px 12px; font-size: 13px; }
.xl b { color: var(--on-surface-variant); font-weight: 600; } .xl span { font-family: var(--mono); }
.swrow { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.sw { width: 40px; height: 40px; border-radius: 50%; box-shadow: inset 0 0 0 2px #0002; }
.sw.rb { background: conic-gradient(red, #ff0, lime, cyan, blue, #f0f, red); box-shadow: 0 0 0 3px var(--surface), 0 0 0 5px var(--primary); }
.strip { height: 28px; border-radius: 14px; background: linear-gradient(90deg, hsl(0 85% 60%), hsl(60 85% 60%), hsl(120 85% 55%), hsl(180 85% 55%), hsl(240 85% 65%), hsl(300 85% 60%), hsl(360 85% 60%)); background-size: 200% 100%; animation: slide 8s linear infinite; }
@keyframes slide { to { background-position: -200% 0; } }
.rbhead { background: conic-gradient(from calc(var(--hue) * 1deg), #ff5e7e, #ffe066, #6be585, #4fc3f7, #7c6cff, #ff5e7e); -webkit-background-clip: text; background-clip: text; color: transparent; animation: huespin 8s linear infinite; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } }
&.still *, &.still *::before, &.still *::after { animation: none !important; transition: none !important; }
}
`;
const I = {
  store: '<path d="M4 7h16l-1.5 12a2 2 0 0 1-2 1.8h-9a2 2 0 0 1-2-1.8z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
  builder: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  check: '<path d="m5 12 5 5 9-10"/>', spin: '<path d="M4 4v6h6"/><path d="M5.5 15A7.5 7.5 0 1 0 6 8.5L4 10"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
const ico = (n, c = 'ico s') => `<svg viewBox="0 0 24 24" class="${c}" aria-hidden="true" focusable="false">${I[n]}</svg>`;
function frame(active, inner, h = 1000, aurora = true) {
  const nav = [['store', 'Store'], ['builder', 'Builder'], ['gear', 'Settings']].map(([k, l]) => `<a${l === active ? ' aria-current="page"' : ''}><span class="pill">${ico(k, 'ico')}</span>${l}</a>`).join('');
  return `<div class="lbs {{themeCls}} {{motionCls}}" style="--seed: {{accent}}; width: 100%; min-height: ${h}px; height: ${h}px">
<div class="app"><div class="titlebar"><span class="logo"></span>Lockbox Store<span class="wc"><span>&#9472;</span><span>&#9633;</span><span>&#10005;</span></span></div>
<nav class="rail" aria-label="Workspaces"><span class="fab">${ico('lock', 'ico')}</span>${nav}<span class="spacer"></span></nav>
<main class="work">${aurora ? '<div class="aurora" aria-hidden="true"></div>' : ''}${inner}</main></div></div>`;
}
function board(file, title, body, w = 1440, h = 1000) {
  fs.writeFileSync(path.join(D, file), `${head}${EXTRA}</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"accent":{"editor":"color","default":"#2f5fb3","options":["#2f5fb3","#1b6b52","#8a4b0f","#6b3fa0"],"section":"Look"},"motion":{"editor":"boolean","default":true,"section":"Look"},"dark":{"editor":"boolean","default":false,"section":"Look"},"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
  renderVals() {
    return { accent: this.props.accent ?? "#2f5fb3", motionCls: (this.props.motion ?? true) ? "" : "still", themeCls: (this.props.dark ?? false) ? "dark" : "" };
  }
}
</script>
</body>
</html>
`.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`));
}

board('DockerSignIn.dc.html', 'Docker quick sign-in: use the sign-in already on this computer', frame('Store', `
<div class="page-head"><h1>Sign in to Docker Hub<span class="zh">登入 Docker Hub</span></h1></div>
<div class="row" style="--cols:2;align-items:start">
<section class="card glass"><h2>Quick sign-in<span class="zh">快速登入</span></h2><p class="sub">Lockbox Store looked for a Docker sign-in on this computer.</p>
<div class="found"><span class="whale">D</span><div style="flex:1"><b>Signed in as example in Docker Desktop</b><br><span class="help">Found in the Docker credential store for registry-1.docker.io. The token stays on this computer.</span></div></div>
<div class="banner info" style="margin-top:14px">${ico('check')}<span>Checked just now: <b>read</b> and <b>write</b> access to example/catalog.</span></div>
<div class="actions"><button class="btn textbtn">Use a different account</button><span class="end"><button class="btn filled lg">${ico('check')} Use this sign-in</button></span></div></section>
<section class="card glass" style="--i:1"><h2>Or sign in with an access token</h2><p class="sub">Docker Hub uses personal access tokens instead of your password.</p>
<div class="field"><label>Docker ID</label><div class="control"><span class="val">example</span></div></div>
<div class="field"><label>Personal access token</label><div class="control focus"><span class="val">&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;&#8226;</span>${ico('key')}</div><span class="help">Read and write for publishing, read-only for installing.</span></div>
<div class="actions"><button class="btn outlined">${ico('ext')} Create a token on Docker Hub</button><span class="end"><button class="btn tonal">Check and save</button></span></div></section></div>
<div class="banner warn" style="margin-top:16px"><span>Saved tokens use Windows protected storage. Lockbox Store never sees or stores your Docker password.</span></div>`));

board('CreateCatalog.dc.html', 'Assisted creation: a new catalog in four steps', frame('Store', `
<div class="page-head"><h1>Create a catalog<span class="zh">建立目錄</span></h1><div class="end"><span class="help">Step 4 of 4</span></div></div>
<ol class="stepper"><li class="done"><span class="n">${ico('check')}</span>Sign in</li><li class="done"><span class="n">${ico('check')}</span>Repository</li><li class="done"><span class="n">${ico('check')}</span>Password</li><li class="on"><span class="n">4</span>Create</li></ol>
<div class="row" style="--cols:2;align-items:start"><div>
<div class="big-step done" style="--i:0"><span class="n">${ico('check', 'ico')}</span><div><b>Signed in as example</b><br><span class="help">Quick sign-in from Docker Desktop</span></div></div>
<div class="big-step done" style="--i:1"><span class="n">${ico('check', 'ico')}</span><div><b>example/catalog, private</b><br><span class="help">Only accounts you add on Docker Hub can download the encrypted data</span></div></div>
<div class="big-step done" style="--i:2"><span class="n">${ico('check', 'ico')}</span><div><b>Catalog password set</b><br><span class="help">Strong · typed twice · remembered on this computer</span><div class="meter"><i class="on"></i><i class="on"></i><i class="on"></i><i class="on"></i></div></div></div></div>
<section class="card glass"><h2>Creating<span class="zh">建立緊</span></h2><p class="sub">Started 14:02:11</p><ol class="stages">
<li class="stage done" style="--i:0"><span class="st">${ico('check', 'ico')}</span><div class="nm">Create repository on Docker Hub</div><div class="time">00:01</div><div class="info">example/catalog, private</div></li>
<li class="stage run" style="--i:1"><span class="st">${ico('spin', 'ico')}</span><div class="nm">Write the encrypted catalog</div><div class="time">00:02</div><div class="info">Empty catalog, AES-256-GCM</div><div class="bar live"><i style="width:60%"></i></div></li>
<li class="stage" style="--i:2"><span class="st">${ico('lock', 'ico')}</span><div class="nm">Unlock it to check</div><div class="time">Waiting</div><div class="info">Read it back with the new password</div></li></ol>
<div class="actions"><button class="btn textbtn">Cancel</button><span class="end"><button class="btn filled lg" disabled>Open the Builder</button></span></div></section></div>`));

board('Appearance.dc.html', 'Appearance: infinite colour picker, animated rainbow and its settings', frame('Settings', `
<div class="page-head"><h1 class="rbhead">Appearance<span class="zh">外觀</span></h1><div class="end"><button class="btn textbtn">Reset all</button></div></div>
<div class="pickgrid"><section class="card glass"><h2>Accent colour</h2><div class="field2d"><i></i></div><div class="hueslider"><i></i></div>
<div class="swrow" style="margin-top:14px"><span class="sw" style="background:#2f5fb3"></span><span class="sw" style="background:#1b6b52"></span><span class="sw" style="background:#8a4b0f"></span><span class="sw" style="background:#6b3fa0"></span><span class="sw rb" title="Animated rainbow"></span><b>Rainbow</b></div></section>
<div><section class="card glass"><h2>Colour translator</h2><p class="sub">Type in any space; the others follow. sRGB gamut · contrast 7.1:1 on surface.</p>
<div class="xl"><b>HEX</b><span>#2F5FB3</span><span class="tag ok">in gamut</span><b>RGB</b><span>47 95 179</span><span></span><b>HSL</b><span>218° 58% 44%</span><span></span><b>OKLCH</b><span>0.49 0.13 260°</span><span></span><b>CMYK</b><span>74 47 0 30</span><span></span></div></section>
<section class="card glass" style="--i:1;margin-top:16px"><h2>Rainbow settings<span class="zh">彩虹設定</span></h2><div class="strip"></div>
<div class="setrow"><div class="t"><b>Speed</b><span>One lap every 8 s (2 to 60 s)</span></div><div class="seg"><span>Slow</span><span class="sel">Quick</span><span>Fast</span></div></div>
<div class="setrow"><div class="t"><b>Direction</b><span>Forward, backward or bounce</span></div><div class="seg"><span class="sel">Forward</span><span>Backward</span><span>Bounce</span></div></div>
<div class="setrow"><div class="t"><b>Colours</b><span>Full rainbow, warm, cool or a hue range</span></div><div class="seg"><span class="sel">Full</span><span>Warm</span><span>Cool</span><span>Range</span></div></div>
<div class="setrow"><div class="t"><b>Saturation and brightness</b><span>85% · 60%</span></div><div class="seg"><span class="sel">Smooth</span><span>Stepped</span></div></div>
<div class="actions"><span class="help">Reduced motion settles on one hue.</span><button class="btn outlined">Reset rainbow</button></div></section></div></div>`));

const canvas = JSON.parse(fs.readFileSync(path.join(D, 'canvas.json'), 'utf8'));
const add = {
  'DockerSignIn.dc.html': [0, 0, 1440, 1000, 'Docker quick sign-in: use the sign-in already on this computer', 'onboarding', 'Quick sign-in finds a Docker Desktop or docker login sign-in, checks read and write access for real, and saves the token only in protected storage. A token form and a link to create a token cover everyone else.\nTry: the dark Tweak; the aurora background turns.'],
  'CreateCatalog.dc.html': [2000, 1000 + 200, 1440, 1000, 'Assisted creation: a new catalog in four steps', 'onboarding', 'Sign in, choose the repository and visibility, set the password twice, then Lockbox creates the Docker Hub repository, writes the empty encrypted catalog and unlocks it to check.\nTry: motion Tweak stills the stage shimmer.'],
  'Appearance.dc.html': [0, 1600, 1440, 1000, 'Appearance: infinite colour picker, animated rainbow and its settings', 'settings', 'Infinite picker with a 2D field, hue slider and translator. Rainbow is one of the choices; its settings set speed (default 8 s lap), direction, colours, saturation, brightness and smooth or stepped, with a live strip and Reset rainbow.\nTry: motion Tweak; reduced motion settles on one hue.'],
};
for (const [f, [x, y, w, h, title, page, note]] of Object.entries(add)) {
  canvas.boards[f] = { x, y, w, h, title, page };
  canvas.notes[`sticky-${f.replace('.dc.html', '').toLowerCase()}`] = { x: x + w + 80, y, w: 320, fill: 'yellow', page, text: note };
}
fs.writeFileSync(path.join(D, 'canvas.json'), `${JSON.stringify(canvas, null, 2)}\n`);
console.log('3 boards written');
