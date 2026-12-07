'use strict';
// Builds the GitHub Pages site into site/ from docs/ Markdown and the screenshots.
// No dependencies: a small Markdown converter covers what the articles use.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'site');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, src) => `<img src="screenshots/${path.basename(src)}" alt="${alt}" loading="lazy">`)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, t, href) => {
      if (/^https?:/.test(href)) return `<a href="${href}" rel="noopener">${t}</a>`;
      const id = articleId(href);
      return id ? `<a href="#${id}">${t}</a>` : t;
    });
}

function articleId(href) {
  const m = /([\w-]+)\.md$/.exec(href);
  if (!m) return null;
  return m[1] === 'README' ? null : `a-${m[1]}`;
}

function md(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const html = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) {
      const buf = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      html.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
      i += 1;
    } else if (/^#{1,4} /.test(l)) {
      const n = l.match(/^#+/)[0].length;
      html.push(`<h${n + 1}>${inline(l.slice(n + 1))}</h${n + 1}>`);
      i += 1;
    } else if (/^\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      html.push(`<div class="tw"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    } else if (/^\s*[-*] /.test(l) || /^\d+\. /.test(l)) {
      const ordered = /^\d+\. /.test(l);
      const items = [];
      while (i < lines.length && (/^\s*[-*] /.test(lines[i]) || /^\d+\. /.test(lines[i]))) items.push(lines[i++].replace(/^\s*(?:[-*]|\d+\.) /, ''));
      html.push(`<${ordered ? 'ol' : 'ul'}>${items.map((x) => `<li>${inline(x)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
    } else if (/^!\[/.test(l)) {
      html.push(`<figure>${inline(l.trim())}</figure>`);
      i += 1;
    } else if (!l.trim()) {
      i += 1;
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(#|\||```|\s*[-*] |\d+\. )/.test(lines[i])) buf.push(lines[i++]);
      html.push(`<p>${inline(buf.join(' '))}</p>`);
    }
  }
  return html.join('\n');
}

const articles = [
  ['store/installing.md', 'Install'],
  ['store/downloads.md', 'Install'],
  ['builder/packaging.md', 'Publish'],
  ['builder/catalog.md', 'Manage'],
  ['builder/web-store.md', 'Web store'],
  ['store/screenshots.md', 'Screenshots'],
  ['appearance/accent-colour.md', 'Appearance'],
  ['registry/second-destination.md', 'Registry'],
  ['security/encryption.md', 'Security'],
  ['registry/storage.md', 'Registry'],
].map(([rel, kicker]) => {
  const text = fs.readFileSync(path.join(root, 'docs/features', rel), 'utf8').replace(/^\[Back to [^\n]+\n/m, '');
  const title = text.match(/^# (.+)$/m)[1];
  return { id: articleId(rel), kicker, title, html: md(text.replace(/^# .+\n/, '')), src: `docs/features/${rel}` };
});

const template = fs.readFileSync(path.join(root, 'docs/site/template.html'), 'utf8');
const nav = articles.map((a) => `<li><a href="#${a.id}"><span class="kicker">${a.kicker}</span> ${esc(a.title)}</a></li>`).join('');
const body = articles.map((a) => `<article id="${a.id}" class="article" data-search="${esc(a.title.toLowerCase())}"><p class="kicker">${a.kicker}</p><h2>${esc(a.title)}</h2>${a.html}<p class="src"><a href="https://github.com/Ding-Ding-Projects/lockbox-store/blob/main/${a.src}" rel="noopener">Source on GitHub</a></p></article>`).join('\n');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const html = template
  .replace('{{NAV}}', nav)
  .replace('{{ARTICLES}}', body)
  .replace(/\{\{VERSION\}\}/g, pkg.version)
  .replace('{{UPDATED}}', new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'screenshots'), { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
for (const f of ['site.css', 'site.js']) fs.copyFileSync(path.join(root, 'docs/site', f), path.join(out, f));
for (const f of fs.readdirSync(path.join(root, 'docs/screenshots'))) fs.copyFileSync(path.join(root, 'docs/screenshots', f), path.join(out, 'screenshots', f));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`Built site/ with ${articles.length} articles.`);
