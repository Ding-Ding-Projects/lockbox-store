'use strict';
// Renders the app icon from the design source into the files the app and installer use.
//   npx electron scripts/build-app-icon.js
// Input: design/system/app-icon.svg. Output: src/assets/icon.png (256 px) and src/assets/icon.ico
// (16, 24, 32, 48, 64, 128 and 256 px, stored as PNG frames).
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

function ico(frames) {
  const head = Buffer.alloc(6 + 16 * frames.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(frames.length, 4);
  let offset = head.length;
  frames.forEach(({ size, png }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt8(0, e + 2); head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...frames.map((f) => f.png)]);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(root, 'design/system/app-icon.svg'), 'utf8');
  const out = path.join(root, 'src/assets');
  fs.mkdirSync(out, { recursive: true });
  const win = new BrowserWindow({ show: false, width: 256, height: 256, useContentSize: true, transparent: true, frame: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><html><style>html,body{margin:0;overflow:hidden;background:transparent}svg{display:block}</style><body></body></html>'));
  const frames = [];
  for (const size of SIZES) {
    const markup = svg.replace('width="256" height="256"', `width="${size}" height="${size}"`);
    await win.webContents.executeJavaScript(`document.body.innerHTML = ${JSON.stringify(markup)}; 1`);
    await new Promise((r) => setTimeout(r, 200));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
    frames.push({ size, png: img.resize({ width: size, height: size, quality: 'best' }).toPNG() });
  }
  win.destroy();
  fs.writeFileSync(path.join(out, 'icon.png'), frames[frames.length - 1].png);
  fs.writeFileSync(path.join(out, 'icon.ico'), ico(frames));
  console.log(`wrote icon.png and icon.ico (${SIZES.join(', ')} px)`);
  app.quit();
});
