'use strict';
// Renders a web store site (pages made of blocks) from a site description and
// the catalog. Shared by the Builder's live preview and the hosted store, so
// the preview is exactly what gets hosted. Only DOM APIs: user text is never
// parsed as HTML.
(function (root) {
  const h = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return e;
  };
  const fmt = (n) => { if (!n && n !== 0) return ''; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (n >= 1024 && i < 3) { n /= 1024; i += 1; } return `${n.toFixed(i ? 1 : 0)} ${u[i]}`; };
  const paras = (text) => String(text || '').split(/\n\s*\n/).filter(Boolean).map((p) => h('p', {}, p));
  const COLORS = ['#2f5fb3', '#1b6b52', '#8a4b0f', '#6b3fa0', '#b3261e', '#00696f'];
  const avatar = (name) => { let x = 0; for (const c of name) x = (x * 31 + c.charCodeAt(0)) >>> 0; return h('span', { class: 'ws-av', style: { background: COLORS[x % COLORS.length] }, 'aria-hidden': 'true' }, (name || '?')[0].toUpperCase()); };

  function applySite(el, site) {
    el.style.setProperty('--ws-accent', site.accent || '#2f5fb3');
    el.style.setProperty('--ws-radius', `${Number(site.radius ?? 16)}px`);
    el.style.setProperty('--ws-font', site.font || 'system-ui, "Segoe UI", Roboto, sans-serif');
    el.dataset.theme = site.theme || 'light';
    el.dataset.motion = site.motion === false ? 'off' : 'on';
    el.dataset.width = site.width || 'normal';
  }

  function target(t, ctx) {
    if (!t || t === 'apps') return () => { const g = ctx.root.querySelector('[data-block-type="apps"]'); if (g) g.scrollIntoView({ behavior: 'smooth' }); };
    return () => ctx.navigate({ page: t });
  }

  function appCard(p, ctx, i) {
    return h('button', { class: 'ws-card', type: 'button', style: { '--i': i }, onclick: () => ctx.navigate({ app: p.id }), 'aria-label': `${p.name} ${p.version}` },
      avatar(p.name),
      h('span', { class: 'ws-card-txt' }, h('b', {}, p.name), h('small', {}, [p.publisher, p.version].filter(Boolean).join(' · ')), h('span', { class: 'ws-desc' }, p.description || '')),
      p.shots?.length ? h('span', { class: 'ws-badge' }, `${p.shots.length} 🖼`) : null);
  }

  function matcher(q, regex) {
    if (!q) return () => true;
    if (regex) { try { const rx = new RegExp(q, 'i'); return (s) => rx.test(s); } catch { return () => false; } }
    const low = q.toLowerCase();
    return (s) => s.toLowerCase().includes(low);
  }

  const BLOCKS = {
    hero(b, ctx) {
      const p = b.props;
      const style = {};
      if (p.bg === 'image' && p.image) style.backgroundImage = `linear-gradient(rgb(0 0 0 / ${(p.shade ?? 40) / 100}), rgb(0 0 0 / ${(p.shade ?? 40) / 100})), url("${p.image}")`;
      return h('section', { class: `ws-hero bg-${p.bg || 'gradient'} h-${p.height || 'm'} al-${p.align || 'center'}`, style },
        h('div', { class: 'ws-hero-in' },
          p.eyebrow ? h('span', { class: 'ws-eyebrow' }, p.eyebrow) : null,
          h('h1', {}, p.heading || ctx.site.title),
          p.sub ? h('p', { class: 'ws-sub' }, p.sub) : null,
          p.buttonText ? h('button', { class: 'ws-btn filled', type: 'button', onclick: target(p.buttonTarget, ctx) }, p.buttonText) : null));
    },
    apps(b, ctx) {
      const p = b.props;
      const box = h('div', { class: 'ws-grid', style: { '--cols': p.columns || 3 } });
      let q = '';
      let regex = false;
      const draw = () => {
        let list = (ctx.catalog?.packages || []).slice();
        if (p.filter) { const m = matcher(p.filter, false); list = list.filter((x) => m(`${x.name} ${x.publisher} ${x.description}`)); }
        const m = matcher(q, regex);
        list = list.filter((x) => m(`${x.name} ${x.publisher} ${x.description} ${x.version}`));
        list.sort(p.sort === 'newest' ? (a, c) => String(c.createdAt).localeCompare(String(a.createdAt)) : (a, c) => a.name.localeCompare(c.name));
        if (p.limit) list = list.slice(0, Number(p.limit));
        box.replaceChildren(...(list.length ? list.map((x, i) => appCard(x, ctx, i)) : [h('p', { class: 'ws-muted' }, ctx.catalog ? 'No apps match.' : 'Apps appear here.')]));
        if (count) count.textContent = `${list.length} app${list.length === 1 ? '' : 's'}`;
      };
      let count = null;
      let search = null;
      if (p.showSearch !== false) {
        count = h('span', { class: 'ws-count', 'aria-live': 'polite' });
        const input = h('input', { type: 'search', placeholder: 'Search apps', 'aria-label': 'Search apps', oninput: (e) => { q = e.target.value; draw(); } });
        const rx = h('button', { class: 'ws-rx', type: 'button', 'aria-pressed': 'false', title: 'Treat the search as a regular expression', onclick: (e) => { regex = !regex; e.currentTarget.setAttribute('aria-pressed', String(regex)); draw(); } }, '.*');
        search = h('div', { class: 'ws-search' }, input, rx, count);
      }
      draw();
      return h('section', { class: 'ws-sec ws-apps' }, p.heading ? h('h2', {}, p.heading) : null, search, box);
    },
    featured(b, ctx) {
      const p = b.props;
      const app = ctx.catalog?.packages.find((x) => x.id === p.appId) || ctx.catalog?.packages[0];
      if (!app) return h('section', { class: 'ws-sec ws-muted' }, 'Choose an app to feature.');
      const shot = app.shots?.[0];
      return h('section', { class: 'ws-sec ws-featured' },
        h('div', { class: 'ws-feat-txt' }, h('span', { class: 'ws-eyebrow' }, p.heading || 'Featured'), h('h2', {}, app.name), h('p', {}, p.note || app.description || ''),
          h('button', { class: 'ws-btn filled', type: 'button', onclick: () => ctx.navigate({ app: app.id }) }, p.buttonText || 'See details')),
        shot ? h('img', { class: 'ws-feat-img', alt: shot.caption || `${app.name} screenshot`, src: ctx.shotUrl(app.id, shot.n) }) : h('div', { class: 'ws-feat-img ph' }, avatar(app.name)));
    },
    text(b) {
      const p = b.props;
      return h('section', { class: `ws-sec ws-text al-${p.align || 'left'}` }, p.heading ? h('h2', {}, p.heading) : null, paras(p.body));
    },
    gallery(b, ctx) {
      const p = b.props;
      const apps = (ctx.catalog?.packages || []).filter((x) => !p.appId || p.appId === 'all' || x.id === p.appId);
      const shots = apps.flatMap((a) => (a.shots || []).map((s) => ({ a, s }))).slice(0, Number(p.max || 6));
      return h('section', { class: 'ws-sec ws-gallery' }, p.heading ? h('h2', {}, p.heading) : null,
        shots.length ? h('div', { class: 'ws-gal' }, shots.map(({ a, s }, i) => h('figure', { style: { '--i': i } }, h('img', { alt: s.caption || `${a.name} screenshot`, src: ctx.shotUrl(a.id, s.n), loading: 'lazy' }), h('figcaption', {}, s.caption || a.name))))
          : h('p', { class: 'ws-muted' }, 'Screenshots of your apps appear here.'));
    },
    cta(b, ctx) {
      const p = b.props;
      return h('section', { class: 'ws-sec ws-cta' }, h('h2', {}, p.heading || ''), paras(p.body), p.buttonText ? h('button', { class: 'ws-btn tonal', type: 'button', onclick: target(p.buttonTarget, ctx) }, p.buttonText) : null);
    },
    faq(b) {
      const p = b.props;
      return h('section', { class: 'ws-sec ws-faq' }, p.heading ? h('h2', {}, p.heading) : null, (p.items || []).map((it) => h('details', {}, h('summary', {}, it.q || ''), paras(it.a))));
    },
    stats(b, ctx) {
      const p = b.props;
      const pk = ctx.catalog?.packages || [];
      const items = [];
      if (p.showCount !== false) items.push([String(pk.length), 'apps']);
      if (p.showSize !== false) items.push([fmt(pk.reduce((n, x) => n + (x.payloadSize || 0), 0)), 'to install']);
      if (p.showUpdated !== false && ctx.catalog?.updatedAt) items.push([new Date(ctx.catalog.updatedAt).toLocaleDateString('en-GB'), 'last updated']);
      return h('section', { class: 'ws-sec ws-stats' }, items.map(([v, l], i) => h('div', { style: { '--i': i } }, h('b', {}, v), h('span', {}, l))));
    },
    spacer(b) { return h('div', { class: `ws-spacer s-${b.props.size || 'm'}`, 'aria-hidden': 'true' }); },
    footer(b, ctx) {
      const p = b.props;
      return h('footer', { class: 'ws-footer' }, h('span', {}, p.text || `© ${ctx.site.title}`), p.showPoweredBy !== false ? h('small', {}, 'Encrypted with Lockbox Store') : null);
    },
  };

  function nav(ctx) {
    const pages = ctx.siteDef.pages.filter((p) => p.inNav !== false);
    return h('header', { class: 'ws-top' },
      h('button', { class: 'ws-brand', type: 'button', onclick: () => ctx.navigate({ page: 'home' }) }, ctx.site.logo ? h('img', { src: ctx.site.logo, alt: '' }) : h('span', { class: 'ws-logo', 'aria-hidden': 'true' }), ctx.site.title),
      h('nav', { 'aria-label': 'Pages' }, pages.map((p) => h('button', { type: 'button', 'aria-current': ctx.route.page === p.slug && !ctx.route.app ? 'page' : null, onclick: () => ctx.navigate({ page: p.slug }) }, p.title))),
      ctx.preview ? null : h('a', { class: 'ws-signout', href: '/logout' }, 'Sign out'));
  }

  function appPage(ctx) {
    const app = ctx.catalog?.packages.find((x) => x.id === ctx.route.app);
    if (!app) return h('section', { class: 'ws-sec' }, h('p', {}, 'This app is not in the catalog.'), h('button', { class: 'ws-btn tonal', type: 'button', onclick: () => ctx.navigate({ page: 'home' }) }, 'Back to the store'));
    const files = h('div', { class: 'ws-files' });
    const loadFiles = async () => {
      files.replaceChildren(h('p', { class: 'ws-muted' }, 'Decrypting and checking the package…'));
      try {
        const list = await ctx.listFiles(app.id);
        files.replaceChildren(h('ul', {}, list.map((f) => h('li', {}, h('span', { class: 'mono' }, f.path), h('small', {}, fmt(f.size)), h('a', { class: 'ws-btn filled', href: ctx.downloadUrl(app.id, f.path), download: '' }, 'Download')))));
      } catch (err) { files.replaceChildren(h('p', { class: 'ws-err' }, err.message)); }
    };
    return h('section', { class: 'ws-sec ws-app' },
      h('button', { class: 'ws-back', type: 'button', onclick: () => ctx.navigate({ page: 'home' }) }, '‹ All apps'),
      h('div', { class: 'ws-app-head' }, avatar(app.name), h('div', {}, h('h1', {}, app.name), h('p', { class: 'ws-muted' }, [app.publisher, `Version ${app.version}`, fmt(app.size)].filter(Boolean).join(' · ')))),
      app.shots?.length ? h('div', { class: 'ws-gal' }, app.shots.map((s, i) => h('figure', { style: { '--i': i } }, h('img', { alt: s.caption || `${app.name} screenshot ${i + 1}`, src: ctx.shotUrl(app.id, s.n) }), s.caption ? h('figcaption', {}, s.caption) : null))) : null,
      paras(app.description),
      app.requiresAdmin ? h('p', { class: 'ws-chip' }, 'Needs administrator rights to install.') : null,
      app.command ? h('p', { class: 'mono ws-muted' }, app.command) : null,
      ctx.allowDownloads ? h('div', {}, h('button', { class: 'ws-btn tonal', type: 'button', onclick: loadFiles }, 'Show download files'), files) : null);
  }

  function render(el, opts) {
    const siteDef = opts.siteDef;
    const site = siteDef.site || {};
    const ctx = {
      root: el, siteDef, site, catalog: opts.catalog, route: opts.route || { page: 'home' }, preview: Boolean(opts.preview),
      allowDownloads: opts.allowDownloads !== false, shotUrl: opts.shotUrl, listFiles: opts.listFiles, downloadUrl: opts.downloadUrl,
      navigate: (r) => opts.onNavigate(r),
    };
    applySite(el, site);
    el.classList.add('ws-root');
    const page = siteDef.pages.find((p) => p.slug === ctx.route.page) || siteDef.pages[0];
    const main = h('main', { class: 'ws-main' });
    if (ctx.route.app) main.append(appPage(ctx));
    else for (const b of page.blocks) {
      if (b.hidden) continue;
      const make = BLOCKS[b.type];
      if (!make) continue;
      const node = make(b, ctx);
      node.dataset.blockId = b.id;
      node.dataset.blockType = b.type;
      if (opts.selected === b.id) node.classList.add('ws-selected');
      if (opts.preview) node.addEventListener('click', (e) => { if (opts.onSelect) { e.preventDefault(); opts.onSelect(b.id); } }, true);
      main.append(node);
    }
    el.replaceChildren(nav(ctx), main);
    document.title = ctx.route.app ? `${ctx.catalog?.packages.find((x) => x.id === ctx.route.app)?.name || 'App'} · ${site.title}` : `${page.title} · ${site.title}`;
  }

  root.LockboxSite = { render, BLOCK_TYPES: Object.keys(BLOCKS) };
})(typeof window !== 'undefined' ? window : globalThis);
