'use strict';
// Web store builder: the site model (pages made of blocks), ready-made
// templates, validation, and the generator that writes a self-contained
// Docker-hosted web store folder.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const BLOCK_DEFAULTS = {
  hero: { eyebrow: '', heading: '', sub: 'Every app here is encrypted. Sign in, pick one and download it.', bg: 'gradient', image: '', shade: 40, align: 'center', height: 'm', buttonText: 'Browse apps', buttonTarget: 'apps' },
  apps: { heading: 'All apps', columns: 3, showSearch: true, sort: 'name', filter: '', limit: 0 },
  featured: { heading: 'Featured', appId: '', note: '', buttonText: 'See details' },
  text: { heading: 'About this store', body: 'Write a few words about who this store is for.', align: 'left' },
  gallery: { heading: 'Screenshots', appId: 'all', max: 6 },
  cta: { heading: 'Need something that is not here?', body: 'Ask the store owner to add it.', buttonText: 'Browse apps', buttonTarget: 'apps' },
  faq: { heading: 'Questions', items: [{ q: 'How do I install an app?', a: 'Open it, select Show download files, download the installer and run it.' }] },
  stats: { showCount: true, showSize: true, showUpdated: true },
  spacer: { size: 'm' },
  footer: { text: '', showPoweredBy: true },
};
const BLOCK_TYPES = Object.keys(BLOCK_DEFAULTS);
const FONTS = {
  system: 'system-ui, "Segoe UI", Roboto, sans-serif',
  rounded: '"Segoe UI Variable Display", "Nunito", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'Consolas, "Cascadia Mono", ui-monospace, monospace',
};

let seq = 0;
const newId = (type) => `${type}-${Date.now().toString(36)}${(seq++).toString(36)}${crypto.randomBytes(2).toString('hex')}`;
function block(type, props = {}) {
  if (!BLOCK_DEFAULTS[type]) throw new Error(`Unknown block type "${type}".`);
  return { id: newId(type), type, hidden: false, props: { ...structuredClone(BLOCK_DEFAULTS[type]), ...props } };
}

const TEMPLATES = {
  storefront: (title) => ({
    site: { title, accent: '#2f5fb3', theme: 'light', font: FONTS.system, radius: 16, width: 'normal', motion: true, logo: '' },
    pages: [
      { id: 'home', slug: 'home', title: 'Home', inNav: true, blocks: [block('hero', { heading: title }), block('featured'), block('apps'), block('stats'), block('footer')] },
      { id: 'about', slug: 'about', title: 'About', inNav: true, blocks: [block('text'), block('faq'), block('footer')] },
    ],
  }),
  minimal: (title) => ({
    site: { title, accent: '#1b6b52', theme: 'light', font: FONTS.system, radius: 10, width: 'narrow', motion: true, logo: '' },
    pages: [{ id: 'home', slug: 'home', title: 'Home', inNav: true, blocks: [block('hero', { heading: title, bg: 'plain', height: 's', align: 'left', buttonText: '' }), block('apps', { columns: 2 }), block('footer')] }],
  }),
  showcase: (title) => ({
    site: { title, accent: '#6b3fa0', theme: 'dark', font: FONTS.rounded, radius: 22, width: 'wide', motion: true, logo: '' },
    pages: [
      { id: 'home', slug: 'home', title: 'Home', inNav: true, blocks: [block('hero', { heading: title, height: 'l', eyebrow: 'App store' }), block('gallery'), block('featured'), block('apps', { columns: 4, sort: 'newest' }), block('cta'), block('footer')] },
      { id: 'help', slug: 'help', title: 'Help', inNav: true, blocks: [block('faq'), block('footer')] },
    ],
  }),
};
function templateSite(name = 'storefront', title = 'Our app store') {
  const make = TEMPLATES[name] || TEMPLATES.storefront;
  return make(title);
}

const HEX = /^#[0-9a-f]{6}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/;
const str = (v, max = 400) => String(v ?? '').slice(0, max);
// Normalizes and limits a site description so the generator only writes known shapes.
function validateSite(input) {
  if (!input || typeof input !== 'object') throw new Error('The site design is missing.');
  const s = input.site || {};
  const site = {
    title: str(s.title, 80).trim() || 'Our app store',
    accent: HEX.test(s.accent) ? s.accent : '#2f5fb3',
    theme: ['light', 'dark', 'system'].includes(s.theme) ? s.theme : 'light',
    font: Object.values(FONTS).includes(s.font) ? s.font : FONTS.system,
    radius: Math.max(0, Math.min(32, Number(s.radius) || 0)),
    width: ['narrow', 'normal', 'wide'].includes(s.width) ? s.width : 'normal',
    motion: s.motion !== false,
    logo: typeof s.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.logo) && s.logo.length < 400000 ? s.logo : '',
  };
  const pages = (Array.isArray(input.pages) ? input.pages : []).slice(0, 12).map((p) => {
    const slug = SLUG.test(p.slug) ? p.slug : '';
    if (!slug) throw new Error(`Page "${str(p.title, 40)}" needs an address made of lower-case letters, numbers and hyphens.`);
    const blocks = (Array.isArray(p.blocks) ? p.blocks : []).slice(0, 40).filter((b) => BLOCK_DEFAULTS[b.type]).map((b) => {
      const d = BLOCK_DEFAULTS[b.type];
      const props = {};
      for (const [k, v] of Object.entries(d)) {
        const got = b.props?.[k];
        if (k === 'items') props.items = (Array.isArray(got) ? got : d.items).slice(0, 20).map((it) => ({ q: str(it.q, 200), a: str(it.a, 2000) }));
        else if (k === 'image') props.image = typeof got === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(got) && got.length < 3_000_000 ? got : '';
        else if (typeof v === 'number') props[k] = Number.isFinite(Number(got)) ? Number(got) : v;
        else if (typeof v === 'boolean') props[k] = got === undefined ? v : Boolean(got);
        else props[k] = str(got ?? v, k === 'body' ? 4000 : 400);
      }
      return { id: /^[\w-]{1,60}$/.test(b.id) ? b.id : newId(b.type), type: b.type, hidden: Boolean(b.hidden), props };
    });
    return { id: slug, slug, title: str(p.title, 40).trim() || slug, inNav: p.inNav !== false, blocks };
  });
  if (!pages.length) throw new Error('The site needs at least one page.');
  if (new Set(pages.map((p) => p.slug)).size !== pages.length) throw new Error('Two pages have the same address.');
  if (!pages.some((p) => p.slug === 'home')) pages[0] = { ...pages[0], slug: 'home', id: 'home' };
  return { site, pages };
}

function randomPasscode() {
  const words = ['amber', 'birch', 'cedar', 'delta', 'ember', 'fjord', 'grove', 'harbor', 'iris', 'juniper', 'kite', 'lumen', 'maple', 'nova', 'orbit', 'pebble', 'quartz', 'river', 'sage', 'tide', 'umber', 'vale', 'willow', 'zephyr'];
  const pick = () => words[crypto.randomInt(words.length)];
  return `${pick()}-${pick()}-${pick()}-${crypto.randomInt(100, 1000)}`;
}

const envLine = (k, v) => `${k}=${String(v).replace(/[\r\n]/g, '')}`;
function dockerfile() {
  return `# Lockbox web store
FROM node:22-alpine
WORKDIR /app
COPY . .
RUN addgroup -S store && adduser -S store -G store && mkdir -p /cache && chown store:store /cache
USER store
ENV NODE_ENV=production CACHE_DIR=/cache
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server.js"]
`;
}
function compose(name, port) {
  return `services:
  store:
    build: .
    image: ${name}:latest
    container_name: ${name}
    restart: unless-stopped
    env_file: .env
    environment:
      PORT: "8080"
    ports:
      - "${port}:8080"
    volumes:
      - store-cache:/cache
volumes:
  store-cache:
`;
}
function readme(title, port, wroteSecrets) {
  return `# ${title}

A web store for an encrypted Lockbox catalog. Visitors sign in with a passcode,
browse the apps, see their screenshots and download verified installers. The
catalog password stays on the server.

## Start it

On Windows, double-click \`host.bat\` and pick a mode with the keyboard, or run one directly:

    host.bat --detached   start in the background, wait until it answers, show the links
    host.bat --logs       start if needed, then watch live status and logs (F, R, S, Q)
    host.bat --status     show whether it is running and answering
    host.bat --stop       stop it (the container and cache are kept)
    host.bat --setup      change the settings in .env (arrow-key form with live checks)
    host.bat --validate NAME VALUE   check one setting without writing anything

On Linux or macOS use \`./host.sh\` with the same options.

${wroteSecrets ? 'The settings are already in `.env`.' : 'The first start asks for any missing settings (registry, repository, catalog password, passcode) in an arrow-key form that checks each value as you type, and writes `.env` for you. Set `LOCKBOX_PLAIN_SETUP=1` for plain line-by-line questions. Without a console it reads them from environment variables of the same names.'}

Or by hand: \`docker compose up -d --build\`, then open \`http://<this computer's address>:${port}/\` from another device on the network.

Without Docker, with Node.js 20 or later: \`node server.js\`.

## Keep it private

- \`.env\` holds the catalog password and the passcode. Do not share or commit it.
- The store listens on your network. Do not forward the port to the internet.
- Change the passcode by editing \`STORE_PASSCODE\` and restarting.
`;
}

async function copyDir(from, to) {
  await fsp.mkdir(to, { recursive: true });
  for (const ent of await fsp.readdir(from, { withFileTypes: true })) {
    const a = path.join(from, ent.name); const b = path.join(to, ent.name);
    if (ent.isDirectory()) await copyDir(a, b); else await fsp.copyFile(a, b);
  }
}

// Writes the store folder. secrets (optional): { registry, repository, pullUser, pullToken, catalogPassword, passcode }.
async function generateWebStore({ outDir, siteDef, options = {}, secrets = null, coreDir = __dirname, templateDir = path.join(__dirname, '..', 'webstore') }) {
  const site = validateSite(siteDef);
  if (!outDir) throw new Error('Choose a folder for the web store.');
  const port = Math.max(1, Math.min(65535, Number(options.port) || 8080));
  await fsp.mkdir(outDir, { recursive: true });
  const existing = await fsp.readdir(outDir);
  const ours = existing.length === 0 || existing.includes('server.js') && existing.includes('site.json');
  if (!ours) throw new Error('That folder is not empty and is not a Lockbox web store. Choose an empty folder.');
  const written = [];
  const put = async (rel, data, mode) => { const f = path.join(outDir, rel); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, data, mode ? { mode } : undefined); written.push(rel); };
  for (const f of ['crypto.js', 'tar.js', 'registry.js', 'lockbox.js', 'runner.js', 'cheap-lfs.js']) await put(`core/${f}`, await fsp.readFile(path.join(coreDir, f)));
  await copyDir(path.join(templateDir, 'public'), path.join(outDir, 'public'));
  for (const f of await fsp.readdir(path.join(templateDir, 'public'))) written.push(`public/${f}`);
  await put('server.js', await fsp.readFile(path.join(templateDir, 'server.js')));
  await put('site.json', `${JSON.stringify(site, null, 2)}\n`);
  await put('config.json', `${JSON.stringify({ port, allowDownloads: options.allowDownloads !== false, showScreenshots: options.showScreenshots !== false, showCommands: Boolean(options.showCommands) }, null, 2)}\n`);
  await put('package.json', `${JSON.stringify({ name: 'lockbox-web-store', private: true, version: '1.0.0', main: 'server.js', scripts: { start: 'node server.js' }, engines: { node: '>=20' } }, null, 2)}\n`);
  const name = (site.site.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lockbox-store').slice(0, 40);
  await put('Dockerfile', dockerfile());
  // A short tag from the folder keeps two stores with the same title from sharing a container.
  const tag = crypto.createHash('sha256').update(path.resolve(outDir).toLowerCase()).digest('hex').slice(0, 6);
  await put('compose.yaml', compose(`${name}-web-${tag}`, port));
  await put('.dockerignore', '.env.example\nREADME.md\nhost.bat\nhost.ps1\nhost.sh\n');
  const tpl = async (f) => fsp.readFile(path.join(templateDir, f), 'utf8');
  await put('host.bat', (await tpl('host.bat')).replace(/\r?\n/g, '\r\n'));
  await put('host.ps1', (await tpl('host.ps1')).replace(/\r?\n/g, '\r\n'));
  await put('host.sh', (await tpl('host.sh')).replace(/\r\n/g, '\n'), 0o755);
  await put('.gitignore', '.env\n');
  // Updating a store keeps its .env: saved values stay, empty ones are filled, nothing is thrown away.
  const old = {};
  const updated = existing.includes('server.js') && existing.includes('site.json');
  try {
    for (const line of (await fsp.readFile(path.join(outDir, '.env'), 'utf8')).split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (m) old[m[1]] = m[2];
    }
  } catch { /* a new store */ }
  const pick = (key, fresh) => (fresh ? String(fresh) : old[key] || '');
  const passcode = secrets?.passcode || old.STORE_PASSCODE || randomPasscode();
  const vals = {
    REGISTRY: pick('REGISTRY', secrets?.registry),
    REPOSITORY: pick('REPOSITORY', secrets?.repository),
    PULL_USER: pick('PULL_USER', secrets?.pullUser),
    PULL_TOKEN: pick('PULL_TOKEN', secrets?.pullToken),
    CATALOG_PASSWORD: pick('CATALOG_PASSWORD', secrets?.catalogPassword),
    STORE_PASSCODE: passcode,
    SESSION_SECRET: old.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  };
  const extra = Object.keys(old).filter((k) => !(k in vals));
  const env = ['# Settings for the web store. Keep this file private.', ...Object.entries(vals).map(([k, v]) => envLine(k, v)), ...extra.map((k) => envLine(k, old[k]))].join('\n');
  const wroteSecrets = Boolean(vals.CATALOG_PASSWORD);
  await put('.env', `${env}\n`, 0o600);
  await put('.env.example', 'REGISTRY=registry-1.docker.io\nREPOSITORY=yourname/catalog\nPULL_USER=\nPULL_TOKEN=\nCATALOG_PASSWORD=\nSTORE_PASSCODE=\nSESSION_SECRET=\n');
  await put('README.md', readme(site.site.title, port, wroteSecrets));
  return { outDir, files: written, port, passcode, wroteSecrets, updated, site };
}

module.exports = { BLOCK_DEFAULTS, BLOCK_TYPES, FONTS, TEMPLATES, block, templateSite, validateSite, generateWebStore, randomPasscode };
