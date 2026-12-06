'use strict';
// Third design pass: Docker quick sign-in, assisted catalog creation, and the
// appearance editor with the infinite colour picker and the animated rainbow.
const { ico, frame, board, place } = require('./board-kit');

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

const add = {
  'DockerSignIn.dc.html': [0, 1200, 1440, 1000, 'Docker quick sign-in: use the sign-in already on this computer', 'onboarding', 'Quick sign-in finds a Docker Desktop or docker login sign-in, checks read and write access for real, and saves the token only in protected storage. A token form and a link to create a token cover everyone else.\nTry: the dark Tweak; the aurora background turns.'],
  'CreateCatalog.dc.html': [2000, 1000 + 200, 1440, 1000, 'Assisted creation: a new catalog in four steps', 'onboarding', 'Sign in, choose the repository and visibility, set the password twice, then Lockbox creates the Docker Hub repository, writes the empty encrypted catalog and unlocks it to check.\nTry: motion Tweak stills the stage shimmer.'],
  'Appearance.dc.html': [0, 1600, 1440, 1000, 'Appearance: infinite colour picker, animated rainbow and its settings', 'settings', 'Infinite picker with a 2D field, hue slider and translator. Rainbow is one of the choices; its settings set speed (default 8 s lap), direction, colours, saturation, brightness and smooth or stepped, with a live strip and Reset rainbow.\nTry: motion Tweak; reduced motion settles on one hue.'],
};
place(add);
console.log('3 boards written');
