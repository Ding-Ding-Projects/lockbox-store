'use strict';
// Shared board kit: the head and tokens from the first boards, the aurora and
// glass extras, icons, the window frame and the board writer with its Tweaks.
const fs = require('node:fs');
const path = require('node:path');
const D = path.join(__dirname, '..', '..', 'design');
const src = fs.readFileSync(path.join(D, 'BuilderCatalog.dc.html'), 'utf8');
const head = src.slice(0, src.indexOf('</style>'));
const EXTRA_BASE = `
.lbs {
@property --hue { syntax: "<number>"; inherits: true; initial-value: 0; }
@keyframes huespin { from { --hue: 0; } to { --hue: 360; } }
.rainbow-on { animation: huespin 8s linear infinite; }
.aurora { position: absolute; inset: -40% -10% auto -10%; height: 420px; filter: blur(60px); opacity: .55; background: conic-gradient(from calc(var(--hue) * 1deg), #ff5e7e, #ffb347, #ffe066, #6be585, #4fc3f7, #7c6cff, #ff5e7e); animation: huespin 8s linear infinite; pointer-events: none; z-index: 0; }
.work { position: relative; overflow: hidden; } .work > *:not(.aurora) { position: relative; z-index: 1; }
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
function board(file, title, body, w = 1440, h = 1000, extra = '') {
  fs.writeFileSync(path.join(D, file), `${head}${EXTRA_BASE}${extra}</style>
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


function place(add) {
  const canvas = JSON.parse(fs.readFileSync(path.join(D, 'canvas.json'), 'utf8'));
  for (const [f, [x, y, w, h, title, page, note]] of Object.entries(add)) {
    canvas.boards[f] = { x, y, w, h, title, page };
    canvas.notes[`sticky-${f.replace('.dc.html', '').toLowerCase()}`] = { x: x + w + 80, y, w: 320, fill: 'orange', page, text: note };
  }
  fs.writeFileSync(path.join(D, 'canvas.json'), `${JSON.stringify(canvas, null, 2)}
`);
}

module.exports = { D, I, ico, frame, board, place };
