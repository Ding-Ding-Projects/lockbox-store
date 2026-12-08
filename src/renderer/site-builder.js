'use strict';
// Web store builder: a website builder for the Docker-hosted web store.
// Pages hold blocks; the left panel adds, reorders and hides them, the middle
// shows the live preview (the same renderer the hosted store uses), and the
// inspector on the right edits the selected block, the page, the site look,
// and how the store is hosted. Uses el(), $, $$, call(), toast() and state
// from app.js.
(function () {
  const web = window.lockbox.web;
  const BLOCK_INFO = {
    hero: ['✦', 'Hero', 'Big title, subtitle and a button'],
    apps: ['▦', 'App grid', 'Every app, with search'],
    featured: ['★', 'Featured app', 'One app with its screenshot'],
    text: ['¶', 'Text', 'Heading and paragraphs'],
    gallery: ['🖼', 'Screenshot gallery', 'Screenshots of your apps'],
    cta: ['➜', 'Call to action', 'A short message and a button'],
    faq: ['?', 'Questions', 'Questions and answers'],
    stats: ['#', 'Numbers', 'App count, size and last update'],
    spacer: ['↕', 'Spacer', 'Empty space'],
    footer: ['▁', 'Footer', 'Closing line at the bottom'],
  };
  const SWATCHES = ['#2f5fb3', '#1b6b52', '#00696f', '#6b3fa0', '#b3261e', '#8a4b0f', '#c2185b', '#37474f'];
  const S = {
    ready: false, defaults: null, design: null, page: 'home', selected: null, itab: 'block',
    past: [], future: [], shots: {}, frameReady: false, generated: null, running: null, previewRoute: null,
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const site = () => S.design.siteDef;
  const curPage = () => site().pages.find((p) => p.slug === S.page) || site().pages[0];
  const findBlock = (id) => curPage().blocks.find((b) => b.id === id);
  const uid = (type) => `${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  // ---------- history and saving ----------
  let saveTimer = null;
  function commit(mutator, { redraw = true } = {}) {
    S.past.push(clone(S.design));
    if (S.past.length > 80) S.past.shift();
    S.future = [];
    mutator(S.design);
    scheduleSave();
    if (redraw) renderAll(); else pushPreview();
  }
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try { await call(web.save({ siteDef: site(), options: S.design.options })); $('#wsb-saved')?.replaceChildren('Saved'); } catch (err) { toast(err.message, 'error'); }
    }, 600);
  }
  function undo() { if (!S.past.length) return; S.future.push(clone(S.design)); S.design = S.past.pop(); fixSelection(); scheduleSave(); renderAll(); }
  function redo() { if (!S.future.length) return; S.past.push(clone(S.design)); S.design = S.future.pop(); fixSelection(); scheduleSave(); renderAll(); }
  function fixSelection() {
    if (!site().pages.some((p) => p.slug === S.page)) S.page = site().pages[0].slug;
    if (S.selected && !findBlock(S.selected)) S.selected = null;
  }

  // ---------- small rich controls ----------
  const field = (label, control, hint) => el('label', { class: 'wsf' }, el('span', {}, label), control, hint ? el('small', { class: 'hint' }, hint) : null);
  function textInput(value, onchange, { multiline = false, placeholder = '', max = 400 } = {}) {
    const i = el(multiline ? 'textarea' : 'input', { placeholder, maxlength: String(max), rows: multiline ? '4' : null, 'data-gk': multiline ? 'wsb-textarea' : 'wsb-text' });
    i.value = value ?? '';
    // Typing updates the preview live; one history step per editing burst.
    let started = false;
    i.addEventListener('input', () => {
      if (!started) { S.past.push(clone(S.design)); S.future = []; started = true; }
      onchange(i.value); scheduleSave(); pushPreview();
    });
    i.addEventListener('change', () => { started = false; renderLeft(); });
    return i;
  }
  function seg(options, value, onchange, label) {
    return el('div', { class: 'seg wsb-seg', role: 'radiogroup', 'aria-label': label, 'data-gk': 'wsb-seg' },
      options.map(([v, text]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), class: v === value ? 'sel' : '', onclick: () => onchange(v) }, text)));
  }
  function sw(label, checked, onchange, hint) {
    const box = el('input', { type: 'checkbox', role: 'switch', class: 'switch' });
    box.checked = Boolean(checked);
    box.addEventListener('change', () => onchange(box.checked));
    return el('label', { class: 'wsb-sw', 'data-gk': 'wsb-switch' }, box, el('span', {}, label, hint ? el('small', { class: 'hint' }, hint) : null));
  }
  function slider(min, max, step, value, onchange, unit = '') {
    const out = el('output', {}, `${value}${unit}`);
    const r = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    r.value = String(value);
    let started = false;
    r.addEventListener('input', () => { if (!started) { S.past.push(clone(S.design)); S.future = []; started = true; } out.textContent = `${r.value}${unit}`; onchange(Number(r.value)); scheduleSave(); pushPreview(); });
    r.addEventListener('change', () => { started = false; });
    return el('div', { class: 'wsb-range', 'data-gk': 'wsb-slider' }, r, out);
  }
  function stepper(value, min, max, onchange, label) {
    const i = el('input', { type: 'number', min: String(min), max: String(max), 'aria-label': label });
    i.value = String(value);
    const set = (v) => { const n = Math.max(min, Math.min(max, Number(v) || min)); i.value = String(n); onchange(n); };
    i.addEventListener('change', () => set(i.value));
    return el('div', { class: 'wsb-stepper', 'data-gk': 'wsb-stepper' }, el('button', { type: 'button', class: 'icon-btn', 'aria-label': `Less ${label}`, onclick: () => set(Number(i.value) - 1) }, '−'), i, el('button', { type: 'button', class: 'icon-btn', 'aria-label': `More ${label}`, onclick: () => set(Number(i.value) + 1) }, '+'));
  }
  function selectField(options, value, onchange, label) {
    const s = el('select', { 'aria-label': label, 'data-gk': 'wsb-select' }, options.map(([v, text]) => el('option', { value: v }, text)));
    s.value = value;
    s.addEventListener('change', () => onchange(s.value));
    return s;
  }
  function colorField(value, onchange) {
    const c = el('input', { type: 'color', 'aria-label': 'Accent colour' });
    c.value = value;
    let started = false;
    c.addEventListener('input', () => { if (!started) { S.past.push(clone(S.design)); S.future = []; started = true; } onchange(c.value); scheduleSave(); pushPreview(); renderSwatchSel(); });
    c.addEventListener('change', () => { started = false; });
    const sw2 = el('div', { class: 'wsb-swatches' }, SWATCHES.map((h) => el('button', { type: 'button', class: 'wsb-swatch', 'data-c': h, 'aria-label': `Use ${h}`, onclick: () => commit((d) => { d.siteDef.site.accent = h; }) })));
    for (const b of sw2.children) b.style.background = b.dataset.c;
    function renderSwatchSel() { for (const b of sw2.children) b.classList.toggle('sel', b.dataset.c.toLowerCase() === c.value.toLowerCase()); }
    renderSwatchSel();
    return el('div', { class: 'wsb-color', 'data-gk': 'wsb-colour' }, c, sw2);
  }
  function imageField(value, onchange, maxWidth) {
    const img = value ? el('img', { src: value, alt: '' }) : el('span', { class: 'muted' }, 'No image');
    return el('div', { class: 'wsb-image', 'data-gk': 'wsb-image' }, img,
      el('button', { type: 'button', class: 'btn tonal', onclick: async () => { try { const url = await call(web.pickImage({ maxWidth })); if (url) commit(() => onchange(url)); } catch (err) { toast(err.message, 'error'); } } }, value ? 'Replace…' : 'Choose image…'),
      value ? el('button', { type: 'button', class: 'btn text', onclick: () => commit(() => onchange('')) }, 'Remove') : null);
  }
  const targets = () => [['apps', 'Scroll to the app grid'], ...site().pages.map((p) => [p.slug, `Go to page: ${p.title}`])];
  const appOptions = (withAll) => [...(withAll ? [['all', 'All apps']] : [['', 'First app in the catalog']]), ...(state.catalog?.packages || []).map((p) => [p.id, p.name])];

  // ---------- block inspectors ----------
  function blockFields(b) {
    const p = b.props;
    const set = (k) => (v) => { p[k] = v; };
    const setC = (k) => (v) => commit(() => { findBlock(b.id).props[k] = v; });
    switch (b.type) {
      case 'hero': return [
        field('Small line above the title', textInput(p.eyebrow, set('eyebrow'), { placeholder: 'For example: App store' })),
        field('Title', textInput(p.heading, set('heading'), { placeholder: site().site.title })),
        field('Subtitle', textInput(p.sub, set('sub'), { multiline: true })),
        field('Background', seg([['gradient', 'Gradient'], ['accent', 'Accent'], ['image', 'Image'], ['plain', 'Plain']], p.bg, setC('bg'), 'Background')),
        p.bg === 'image' ? field('Background image', imageField(p.image, (v) => { findBlock(b.id).props.image = v; }, 1920)) : null,
        p.bg === 'image' ? field('Darken the image', slider(0, 80, 5, p.shade, set('shade'), '%')) : null,
        field('Alignment', seg([['left', 'Left'], ['center', 'Centre']], p.align, setC('align'), 'Alignment')),
        field('Height', seg([['s', 'Short'], ['m', 'Medium'], ['l', 'Tall']], p.height, setC('height'), 'Height')),
        field('Button text', textInput(p.buttonText, set('buttonText'), { placeholder: 'Leave empty for no button' })),
        field('Button goes to', selectField(targets(), p.buttonTarget, setC('buttonTarget'), 'Button goes to')),
      ];
      case 'apps': return [
        field('Heading', textInput(p.heading, set('heading'))),
        field('Columns', seg([[1, '1'], [2, '2'], [3, '3'], [4, '4']], p.columns, setC('columns'), 'Columns')),
        sw('Show the search box', p.showSearch, setC('showSearch'), 'With a regular expression switch'),
        field('Order', seg([['name', 'By name'], ['newest', 'Newest first']], p.sort, setC('sort'), 'Order')),
        field('Only apps matching', textInput(p.filter, set('filter'), { placeholder: 'For example: Office' }), 'Leave empty to show every app.'),
        field('Show at most', stepper(p.limit, 0, 200, setC('limit'), 'apps'), '0 shows every app.'),
      ];
      case 'featured': return [
        field('Label', textInput(p.heading, set('heading'))),
        field('App', selectField(appOptions(false), p.appId, setC('appId'), 'App')),
        field('Why it is featured', textInput(p.note, set('note'), { multiline: true, placeholder: 'Leave empty to use its description' })),
        field('Button text', textInput(p.buttonText, set('buttonText'))),
      ];
      case 'text': return [
        field('Heading', textInput(p.heading, set('heading'))),
        field('Text', textInput(p.body, set('body'), { multiline: true, max: 4000 }), 'A blank line starts a new paragraph.'),
        field('Alignment', seg([['left', 'Left'], ['center', 'Centre']], p.align, setC('align'), 'Alignment')),
      ];
      case 'gallery': return [
        field('Heading', textInput(p.heading, set('heading'))),
        field('Screenshots from', selectField(appOptions(true), p.appId, setC('appId'), 'Screenshots from')),
        field('Show at most', slider(1, 12, 1, p.max, set('max'), ' images')),
      ];
      case 'cta': return [
        field('Heading', textInput(p.heading, set('heading'))),
        field('Text', textInput(p.body, set('body'), { multiline: true })),
        field('Button text', textInput(p.buttonText, set('buttonText'))),
        field('Button goes to', selectField(targets(), p.buttonTarget, setC('buttonTarget'), 'Button goes to')),
      ];
      case 'faq': return [
        field('Heading', textInput(p.heading, set('heading'))),
        el('div', { class: 'wsb-faq', 'data-gk': 'wsb-faq' }, p.items.map((it, i) => el('div', { class: 'wsb-faq-item' },
          field(`Question ${i + 1}`, textInput(it.q, (v) => { it.q = v; })),
          field('Answer', textInput(it.a, (v) => { it.a = v; }, { multiline: true, max: 2000 })),
          el('div', { class: 'row' },
            el('button', { type: 'button', class: 'btn text', disabled: i === 0, onclick: () => commit(() => { const a = findBlock(b.id).props.items; [a[i - 1], a[i]] = [a[i], a[i - 1]]; }) }, 'Move up'),
            el('button', { type: 'button', class: 'btn text danger-text', onclick: () => commit(() => { findBlock(b.id).props.items.splice(i, 1); }) }, 'Remove')))),
        el('button', { type: 'button', class: 'btn tonal', onclick: () => commit(() => { findBlock(b.id).props.items.push({ q: 'New question', a: '' }); }) }, '＋ Add a question')),
      ];
      case 'stats': return [
        sw('Number of apps', p.showCount, setC('showCount')),
        sw('Total install size', p.showSize, setC('showSize')),
        sw('Last updated', p.showUpdated, setC('showUpdated')),
      ];
      case 'spacer': return [field('Size', seg([['s', 'Small'], ['m', 'Medium'], ['l', 'Large']], p.size, setC('size'), 'Size'))];
      case 'footer': return [
        field('Text', textInput(p.text, set('text'), { placeholder: `© ${site().site.title}` })),
        sw('Say it is encrypted with Lockbox Store', p.showPoweredBy, setC('showPoweredBy')),
      ];
      default: return [];
    }
  }

  function inspector() {
    const box = $('#wsb-inspector');
    // A refresh can arrive (from a store list or a language change) before the saved design has loaded.
    if (!S.design) { box.replaceChildren(el('p', { class: 'muted' }, 'Loading the web store design.')); return; }
    $$('#wsb-itabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.itab === S.itab)));
    if (S.itab === 'block') {
      const b = S.selected && findBlock(S.selected);
      if (!b) { box.replaceChildren(el('p', { class: 'muted' }, 'Select a block in the list or in the preview, or add one from the left.')); return; }
      const [icon, name] = BLOCK_INFO[b.type];
      box.replaceChildren(el('div', { class: 'wsb-ihead' }, el('span', { class: 'wsb-bicon' }, icon), el('h3', {}, name),
        el('button', { type: 'button', class: 'btn text', 'data-gk': 'wsb-block-dup', onclick: () => duplicate(b.id) }, 'Duplicate'),
        el('button', { type: 'button', class: 'btn text danger-text', 'data-gk': 'wsb-block-del', onclick: () => removeBlock(b.id) }, 'Delete')), ...blockFields(b).filter(Boolean));
    } else if (S.itab === 'page') {
      const p = curPage();
      const isHome = p.slug === 'home';
      box.replaceChildren(
        field('Page name', textInput(p.title, (v) => { p.title = v; })),
        field('Address', textInput(p.slug, (v) => { if (!isHome) p.slug = v.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, 40) || p.slug; S.page = p.slug; }), isHome ? 'The home page always has the address home.' : 'Lower-case letters, numbers and hyphens.'),
        sw('Show in the top menu', p.inNav, (v) => commit(() => { curPage().inNav = v; })),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'btn tonal', 'data-gk': 'wsb-page-dup', onclick: () => duplicatePage() }, 'Duplicate page'),
          el('button', { type: 'button', class: 'btn text danger-text', 'data-gk': 'wsb-page-del', disabled: isHome, title: isHome ? 'The home page cannot be deleted.' : '', onclick: () => removePage() }, 'Delete page')));
      if (isHome) box.querySelectorAll('input')[1].disabled = true;
    } else if (S.itab === 'site') {
      const s = site().site;
      const set = (k) => (v) => { s[k] = v; };
      const setC = (k) => (v) => commit((d) => { d.siteDef.site[k] = v; });
      box.replaceChildren(
        field('Store name', textInput(s.title, set('title'))),
        field('Logo', imageField(s.logo, (v) => { site().site.logo = v; }, 256), 'Shown next to the name. Up to 256 pixels wide.'),
        field('Accent colour', colorField(s.accent, set('accent'))),
        field('Theme', seg([['light', 'Light'], ['dark', 'Dark'], ['system', 'Follow the device']], s.theme, setC('theme'), 'Theme')),
        field('Font', selectField(Object.entries(S.defaults.fonts).map(([k, v]) => [v, { system: 'System', rounded: 'Rounded', serif: 'Serif', mono: 'Monospace' }[k] || k]), s.font, setC('font'), 'Font')),
        field('Corner roundness', slider(0, 32, 1, s.radius, set('radius'), ' px')),
        field('Page width', seg([['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']], s.width, setC('width'), 'Page width')),
        sw('Animations', s.motion, setC('motion'), 'Visitors who ask their device for reduced motion never see them.'));
    } else {
      box.replaceChildren(...hostPanel());
      if (!S.storesLoaded) { S.storesLoaded = true; loadStores(false); }
    }
  }

  // ---------- hosting ----------
  function hostPanel() {
    const o = S.design.options;
    const setO = (k) => (v) => { S.design.options[k] = v; scheduleSave(); };
    const folder = el('input', { 'aria-label': 'Web store folder', placeholder: 'Choose an empty folder', 'data-gk': 'wsb-folder' });
    folder.value = o.outDir || '';
    folder.addEventListener('change', () => setO('outDir')(folder.value.trim()));
    const folderDrop = window.PathDrop ? window.PathDrop.attach(folder, { kind: 'folder', accept: (p) => { window.PathDrop.fill(folder, p); } }) : null;
    const pass = el('input', { 'aria-label': 'Passcode', class: 'mono', 'data-gk': 'wsb-passcode' });
    pass.value = o.passcode || '';
    pass.addEventListener('change', () => setO('passcode')(pass.value.trim()));
    const out = el('div', { id: 'wsb-result', class: 'wsb-result' });
    renderResult(out);
    return [
      el('p', { class: 'hint' }, 'Writes a folder with the store, its Dockerfile and compose.yaml. Visitors on your network sign in with the passcode; the catalog password stays on the server.'),
      field('Folder', el('div', { class: 'pd-stack' }, el('div', { class: 'opt-pathrow' }, folder, el('button', { type: 'button', class: 'btn tonal', 'data-gk': 'wsb-browse', onclick: async () => { const r = await call(window.lockbox.pick({ mode: 'folder', title: 'Choose a folder for the web store' })); if (r) { folder.value = r; setO('outDir')(r); } } }, 'Browse…')), folderDrop)),
      field('Port on this computer', stepper(o.port || 8080, 1024, 65535, setO('port'), 'port')),
      sw('Visitors can download installers', o.allowDownloads !== false, setO('allowDownloads')),
      sw('Show screenshots', o.showScreenshots !== false, setO('showScreenshots')),
      sw('Show install commands', Boolean(o.showCommands), setO('showCommands')),
      sw('Put the catalog password and pull token in .env for me', o.writeSecrets !== false, setO('writeSecrets'), 'Otherwise fill in .env yourself. Keep .env private either way.'),
      field('Passcode for visitors', el('div', { class: 'opt-pathrow' }, pass,
        el('button', { type: 'button', class: 'btn text', 'data-gk': 'wsb-pass-new', onclick: () => { const w = ['amber', 'cedar', 'ember', 'grove', 'maple', 'nova', 'river', 'sage', 'tide', 'willow']; const v = `${w[Math.floor(Math.random() * w.length)]}-${w[Math.floor(Math.random() * w.length)]}-${100 + Math.floor(Math.random() * 900)}`; pass.value = v; setO('passcode')(v); } }, 'New'),
        el('button', { type: 'button', class: 'btn text', 'data-gk': 'wsb-pass-copy', onclick: () => { navigator.clipboard.writeText(pass.value); toast('Passcode copied.'); } }, 'Copy')), 'Leave empty to get a random one.'),
      el('div', { class: 'row wsb-actions' },
        el('button', { type: 'button', class: 'btn filled', id: 'wsb-generate', onclick: generate }, S.generated ? 'Update web store' : 'Generate web store'),
        el('button', { type: 'button', class: 'btn tonal', id: 'wsb-test', disabled: !S.generated, onclick: testHere }, S.running?.kind === 'test' ? 'Restart test' : 'Test it here'),
        el('button', { type: 'button', class: 'btn tonal', id: 'wsb-docker', disabled: !S.generated, onclick: dockerUp }, 'Start with Docker'),
        S.running?.kind === 'test' ? el('button', { type: 'button', class: 'btn text', id: 'wsb-stop', 'data-gk': 'wsb-stop', onclick: stopTest }, 'Stop test') : null),
      el('div', { class: 'row wsb-actions wsb-docker-row', role: 'group', 'aria-label': 'Docker controls' },
        el('button', { type: 'button', class: 'btn tonal small', id: 'wsb-status', disabled: !S.generated, onclick: () => dockerAct('status') }, 'Check status'),
        el('button', { type: 'button', class: 'btn tonal small', id: 'wsb-restart', disabled: !S.generated, onclick: () => dockerAct('restart') }, 'Restart'),
        el('button', { type: 'button', class: 'btn tonal small', id: 'wsb-docker-stop', disabled: !S.generated, onclick: () => dockerAct('stop') }, 'Stop'),
        el('button', { type: 'button', class: 'btn text small', id: 'wsb-logs', disabled: !S.generated, 'aria-pressed': String(Boolean(S.following)), onclick: toggleLogs }, S.following ? 'Stop watching logs' : 'Watch logs'),
        el('button', { type: 'button', class: 'btn text small danger-text', id: 'wsb-down', disabled: !S.generated, onclick: (ev) => removeContainer(ev) }, 'Remove container…')),
      out,
      el('pre', { class: 'term wsb-log', id: 'wsb-log', 'aria-label': 'Web store log', hidden: !S.log }, S.log || ''),
      el('div', { class: 'wsb-stores-head row between' },
        el('h3', {}, 'Your web stores'),
        el('button', { type: 'button', class: 'btn text small', id: 'wsb-stores-refresh', onclick: () => loadStores(true) }, 'Refresh')),
      el('p', { class: 'hint' }, 'Every store you generated, each on its own port. Status is checked when this tab first opens, after each action, and when you press Refresh.'),
      el('ul', { class: 'wsb-stores', id: 'wsb-stores', 'aria-label': 'Your web stores' }, ...storeRows()),
    ];
  }
  // ---------- Docker controls and the list of stores ----------
  const dir = () => S.generated?.outDir;
  async function dockerAct(kind) {
    if (!dir()) return;
    setBusy(true);
    try {
      const fn = { status: web.status, restart: web.dockerRestart, stop: web.dockerStop }[kind];
      const st = await call(fn({ dir: dir() }));
      S.status = st;
      S.running = st.healthy ? { kind: 'docker', ...st } : (S.running?.kind === 'test' ? S.running : null);
      toast(kind === 'status' ? statusLine(st) : kind === 'restart' ? 'The web store restarted and is answering.' : 'The web store stopped. Its container and cache are kept.');
    } catch (err) { toast(err.message, 'error'); }
    inspector();
    loadStores(false); // the list refreshes in the background so the buttons are usable at once
  }
  function statusLine(st) { return `Container: ${st.state}. ${st.healthy ? 'Answering on port ' + st.port + '.' : 'Not answering.'}`; }
  async function toggleLogs() {
    if (!dir()) return;
    if (S.following) { await call(web.logsStop()); S.following = false; inspector(); return; }
    S.log = '';
    try { await call(web.logs({ dir: dir() })); S.following = true; } catch (err) { toast(err.message, 'error'); }
    inspector();
  }
  web.onLogsEnded(() => { S.following = false; const b = $('#wsb-logs'); if (b) { b.textContent = 'Watch logs'; b.setAttribute('aria-pressed', 'false'); } });
  async function removeContainer(ev) {
    if (!dir()) return;
    const ok = await window.superConfirm({ anchor: ev.currentTarget, action: 'Remove the web store container', items: [S.generated.outDir], details: 'Stops the store and removes its container and network with docker compose down. The folder, .env, design and cache volume are kept, so Start with Docker brings it back.', verb: 'Remove' });
    if (!ok) return;
    setBusy(true);
    try { S.status = await call(web.dockerDown({ dir: dir() })); if (S.running?.kind === 'docker') S.running = null; S.following = false; toast('Container removed. The folder and settings are kept.'); } catch (err) { toast(err.message, 'error'); }
    inspector();
    loadStores(false);
  }
  async function loadStores(announce) {
    try { S.stores = await call(web.stores()); } catch (err) { S.stores = S.stores || []; if (announce) toast(err.message, 'error'); return; }
    if (announce) toast(`${S.stores.length} web store${S.stores.length === 1 ? '' : 's'} checked.`);
    const ul = $('#wsb-stores');
    if (ul) ul.replaceChildren(...storeRows());
  }
  function storeRows() {
    const list = S.stores || [];
    if (!list.length) return [el('li', { class: 'wsb-store empty muted' }, 'No web stores yet. Generate one above and it appears here.')];
    return list.map((x) => {
      const cur = dir() && x.dir.toLowerCase() === dir().toLowerCase();
      const chip = x.missing ? ['missing', 'Folder missing'] : x.healthy ? ['ok', 'Answering'] : /running/i.test(x.state) ? ['warn', 'Starting or not answering'] : ['off', ({ exited: 'Stopped', created: 'Created, not started', 'not created': 'Not created', paused: 'Paused' })[x.state] || x.state || 'Stopped'];
      const links = x.healthy ? [x.local, ...(x.lan || [])] : [];
      return el('li', { class: `wsb-store${cur ? ' current' : ''}` },
        el('div', { class: 'wsb-store-top' },
          el('b', {}, x.title),
          el('span', { class: `wsb-chip ${chip[0]}` }, chip[1]),
          el('span', { class: 'wsb-chip port' }, `Port ${x.port}`)),
        el('small', { class: 'mono wsb-store-dir' }, x.dir),
        ...links.map((u) => el('div', { class: 'row wsb-store-link' }, el('code', {}, u),
          el('button', { type: 'button', class: 'btn text small', 'aria-label': `Open ${u}`, onclick: () => call(web.open({ url: u })) }, 'Open'),
          el('button', { type: 'button', class: 'btn text small', 'aria-label': `Copy ${u}`, onclick: () => { navigator.clipboard.writeText(u); toast('Link copied.'); } }, 'Copy'))),
        el('div', { class: 'row wsb-store-acts' },
          x.missing ? null : el('button', { type: 'button', class: 'btn tonal small', disabled: cur, 'aria-label': `Work on ${x.title}`, onclick: () => useStore(x) }, cur ? 'Selected' : 'Work on this one'),
          el('button', { type: 'button', class: 'btn text small', 'aria-label': `Forget ${x.title}`, title: 'Removes it from this list only. The folder and any running container are left alone.', onclick: async () => { await call(web.forget({ dir: x.dir })); toast(`${x.title} removed from the list. Its folder was left alone.`); await loadStores(false); } }, 'Forget')));
    });
  }
  function useStore(x) {
    S.design.options.outDir = x.dir;
    S.design.options.port = x.port;
    scheduleSave();
    S.generated = { outDir: x.dir, files: [], passcode: 'saved in .env', wroteSecrets: true, existing: true };
    S.running = x.healthy ? { kind: 'docker', port: x.port, local: x.local, lan: x.lan || [] } : null;
    S.log = '';
    toast(`Working on ${x.title}. Update web store writes your design into it and keeps its .env.`);
    inspector();
  }
  function renderResult(box = $('#wsb-result')) {
    if (!box) return;
    const g = S.generated;
    const r = S.running;
    box.replaceChildren(...[
      g ? el('div', { class: 'wsb-ok' }, el('b', {}, g.existing ? '✓ Existing web store selected' : g.updated ? `✓ Updated: ${g.files.length} files written, .env kept` : `✓ ${g.files.length} files written`), el('small', { class: 'mono' }, g.outDir),
        el('span', {}, 'Passcode: ', el('code', { id: 'wsb-passcode' }, g.passcode)),
        g.wroteSecrets ? null : el('span', { class: 'hint' }, 'Some settings are missing: host.bat in the folder asks for them on its first start, or fill in .env.'),
        el('span', { class: 'hint' }, 'host.bat in the folder starts it in the background (--detached) or with a live log view (--logs).'),
        el('button', { type: 'button', class: 'btn text', onclick: () => call(web.open({ dir: g.outDir })) }, 'Open folder')) : null,
      r ? el('div', { class: 'wsb-live', role: 'status' }, el('b', {}, r.kind === 'test' ? '● Test store running' : '● Running in Docker'),
        [r.local, ...r.lan].map((u) => el('div', { class: 'row' }, el('code', { class: 'wsb-url' }, u), el('button', { type: 'button', class: 'btn text', onclick: () => call(web.open({ url: u })) }, 'Open'), el('button', { type: 'button', class: 'btn text', onclick: () => { navigator.clipboard.writeText(u); toast('Link copied.'); } }, 'Copy')))) : null].filter(Boolean));
  }
  function setBusy(busy) { for (const id of ['#wsb-generate', '#wsb-test', '#wsb-docker', '#wsb-status', '#wsb-restart', '#wsb-docker-stop', '#wsb-logs', '#wsb-down']) { const b = $(id); if (b) b.disabled = busy || (id !== '#wsb-generate' && !S.generated); } }
  async function generate() {
    const o = S.design.options;
    if (!o.outDir) { toast('Choose a folder for the web store first.', 'error'); return; }
    setBusy(true);
    try {
      S.generated = await call(web.generate({ outDir: o.outDir, siteDef: site(), options: o, writeSecrets: o.writeSecrets !== false, passcode: o.passcode || '' }));
      if (!o.passcode) { o.passcode = S.generated.passcode; scheduleSave(); }
      toast(S.generated.updated ? `Web store updated in ${S.generated.outDir}. Its .env and passcode were kept; restart it to serve the new design.` : `Web store written to ${S.generated.outDir}.`);
      loadStores(false);
      if (typeof beep === 'function') beep(true);
    } catch (err) { toast(err.message, 'error'); if (typeof beep === 'function') beep(false); }
    inspector();
  }
  async function testHere() {
    setBusy(true);
    S.log = '';
    try { S.running = { kind: 'test', ...(await call(web.testStart({ dir: S.generated.outDir }))) }; toast('The test store is running.'); } catch (err) { toast(err.message, 'error'); }
    inspector();
  }
  async function stopTest() { await call(web.testStop()); S.running = null; inspector(); }
  async function dockerUp() {
    setBusy(true);
    S.log = '';
    try { S.running = { kind: 'docker', ...(await call(web.dockerUp({ dir: S.generated.outDir }))) }; toast('The web store is running in Docker.'); } catch (err) { toast(err.message, 'error'); }
    loadStores(false);
    inspector();
  }
  web.onLog((line) => {
    S.log = `${S.log || ''}${line}`.slice(-20000);
    const pre = $('#wsb-log');
    if (pre) { pre.hidden = false; pre.textContent = S.log; pre.scrollTop = pre.scrollHeight; }
  });

  // ---------- pages, layers and palette ----------
  function addBlock(type) {
    const b = { id: uid(type), type, hidden: false, props: clone(S.defaults.blocks[type]) };
    commit(() => {
      const blocks = curPage().blocks;
      const at = S.selected ? blocks.findIndex((x) => x.id === S.selected) + 1 : blocks.findIndex((x) => x.type === 'footer');
      blocks.splice(at < 0 ? blocks.length : at, 0, b);
    });
    select(b.id, true);
  }
  function duplicate(id) {
    commit(() => { const blocks = curPage().blocks; const i = blocks.findIndex((x) => x.id === id); const c = clone(blocks[i]); c.id = uid(c.type); blocks.splice(i + 1, 0, c); S.selected = c.id; });
  }
  function removeBlock(id) {
    commit(() => { const blocks = curPage().blocks; const i = blocks.findIndex((x) => x.id === id); blocks.splice(i, 1); S.selected = blocks[Math.min(i, blocks.length - 1)]?.id || null; });
    toast('Block deleted. Undo with Ctrl+Z.');
  }
  function move(id, d) {
    const blocks = curPage().blocks;
    const i = blocks.findIndex((x) => x.id === id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= blocks.length) return;
    commit(() => { const bl = curPage().blocks; [bl[i], bl[j]] = [bl[j], bl[i]]; });
    $(`#wsb-layers [data-id="${CSS.escape(id)}"] .wsb-lname`)?.focus();
  }
  function select(id, scroll = false) {
    S.selected = id;
    S.itab = 'block';
    S.scroll = scroll;
    renderLeft(); inspector(); pushPreview();
    S.scroll = false;
  }
  function addPage() {
    let n = site().pages.length + 1;
    while (site().pages.some((p) => p.slug === `page-${n}`)) n += 1;
    const slug = `page-${n}`;
    commit((d) => { d.siteDef.pages.push({ id: slug, slug, title: `Page ${n}`, inNav: true, blocks: [{ id: uid('text'), type: 'text', hidden: false, props: clone(S.defaults.blocks.text) }, { id: uid('footer'), type: 'footer', hidden: false, props: clone(S.defaults.blocks.footer) }] }); });
    S.page = slug; S.itab = 'page'; S.selected = null; renderAll();
  }
  function duplicatePage() {
    const p = curPage();
    let n = 2;
    while (site().pages.some((x) => x.slug === `${p.slug}-${n}`)) n += 1;
    const c = clone(p); c.slug = c.id = `${p.slug}-${n}`.slice(0, 40); c.title = `${p.title} ${n}`;
    for (const b of c.blocks) b.id = uid(b.type);
    commit((d) => { d.siteDef.pages.push(c); });
    S.page = c.slug; renderAll();
  }
  function removePage() {
    const p = curPage();
    if (p.slug === 'home') return;
    commit((d) => { d.siteDef.pages = d.siteDef.pages.filter((x) => x.slug !== p.slug); });
    S.page = 'home'; S.selected = null; renderAll();
    toast(`Page "${p.title}" deleted. Undo with Ctrl+Z.`);
  }

  let dragId = null;
  function renderLeft() {
    $('#wsb-pages').replaceChildren(...site().pages.map((p) => el('li', {},
      el('button', { type: 'button', class: p.slug === S.page ? 'sel' : '', 'aria-current': p.slug === S.page ? 'page' : null, onclick: () => { S.page = p.slug; S.selected = null; S.previewRoute = null; renderAll(); } },
        el('span', {}, p.title), el('small', { class: 'mono muted' }, p.slug === 'home' ? '/' : `/${p.slug}`), p.inNav === false ? el('small', { class: 'muted' }, 'hidden from menu') : null))));
    const layers = curPage().blocks.map((b, i) => {
      const [icon, name] = BLOCK_INFO[b.type];
      const label = b.props.heading || b.props.text || '';
      const li = el('li', { draggable: 'true', 'data-id': b.id, class: `${b.id === S.selected ? 'sel' : ''} ${b.hidden ? 'off' : ''}`, style: `--i:${i}` },
        el('span', { class: 'wsb-grip', 'aria-hidden': 'true' }, '⋮⋮'),
        el('button', { type: 'button', class: 'wsb-lname', onclick: () => select(b.id, true), onkeydown: (e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move(b.id, e.key === 'ArrowUp' ? -1 : 1); } } },
          el('span', { class: 'wsb-bicon' }, icon), el('span', {}, name, label ? el('small', { class: 'muted' }, ` · ${label}`) : null)),
        el('button', { type: 'button', class: 'icon-btn', title: b.hidden ? 'Show' : 'Hide', 'aria-label': `${b.hidden ? 'Show' : 'Hide'} ${name}`, 'aria-pressed': String(b.hidden), onclick: () => commit(() => { findBlock(b.id).hidden = !b.hidden; }) }, b.hidden ? '◌' : '👁'),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': `Move ${name} up`, disabled: i === 0, onclick: () => move(b.id, -1) }, '↑'),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': `Move ${name} down`, disabled: i === curPage().blocks.length - 1, onclick: () => move(b.id, 1) }, '↓'));
      li.addEventListener('dragstart', (e) => { dragId = b.id; e.dataTransfer.effectAllowed = 'move'; li.classList.add('dragging'); });
      li.addEventListener('dragend', () => { dragId = null; li.classList.remove('dragging'); });
      li.addEventListener('dragover', (e) => { if (!dragId || dragId === b.id) return; e.preventDefault(); li.classList.add('dropbefore'); });
      li.addEventListener('dragleave', () => li.classList.remove('dropbefore'));
      li.addEventListener('drop', (e) => {
        e.preventDefault(); li.classList.remove('dropbefore');
        const from = dragId; if (!from || from === b.id) return;
        commit(() => { const bl = curPage().blocks; const item = bl.splice(bl.findIndex((x) => x.id === from), 1)[0]; bl.splice(bl.findIndex((x) => x.id === b.id), 0, item); });
      });
      return li;
    });
    $('#wsb-layers').replaceChildren(...(layers.length ? layers : [el('li', { class: 'muted' }, 'This page is empty. Add a block below.')]));
    $('#wsb-palette').replaceChildren(...Object.entries(BLOCK_INFO).map(([type, [icon, name, desc]], i) =>
      el('button', { type: 'button', class: 'wsb-pal', style: `--i:${i}`, 'data-type': type, onclick: () => addBlock(type), title: desc }, el('span', { class: 'wsb-bicon' }, icon), el('span', {}, name, el('small', { class: 'muted' }, desc)))));
    $('#wsb-undo').disabled = !S.past.length;
    $('#wsb-redo').disabled = !S.future.length;
  }

  // ---------- preview ----------
  const frame = () => $('#wsb-frame');
  function pushPreview() {
    if (!S.frameReady || !frame()?.contentWindow) return;
    frame().contentWindow.postMessage({
      lbxBuilder: 'state', siteDef: site(), catalog: state.catalog ? { name: state.catalog.name, updatedAt: state.catalog.updatedAt, packages: state.catalog.packages.map(previewEntry) } : sampleCatalog(),
      route: S.previewRoute || { page: S.page }, selected: S.selected, scroll: S.scroll, shots: S.shots, allowDownloads: S.design.options.allowDownloads !== false,
    }, '*');
  }
  function previewEntry(p) {
    return { id: p.id, name: p.name, version: p.version, publisher: p.publisher, description: p.description, size: p.size, payloadSize: p.payloadSize, createdAt: p.createdAt, requiresAdmin: p.requiresAdmin, shots: (p.screenshots || []).map((s, n) => ({ n, caption: s.caption, width: s.width, height: s.height })) };
  }
  function sampleCatalog() {
    return { name: 'Sample catalog', updatedAt: new Date().toISOString(), packages: [
      { id: 'sample-editor', name: 'Sample Editor', version: '1.0.0', publisher: 'Sample data', description: 'Unlock a catalog to preview your real apps.', size: 5e6, payloadSize: 5e6, shots: [] },
      { id: 'sample-tools', name: 'Sample Tools', version: '2.1.0', publisher: 'Sample data', description: 'This is placeholder content.', size: 2e7, payloadSize: 2e7, shots: [] },
    ] };
  }
  async function loadPreviewShots() {
    if (!state.catalog || typeof loadShot !== 'function') return;
    const jobs = [];
    for (const p of state.catalog.packages) (p.screenshots || []).forEach((s, n) => {
      const key = `${p.id}/${n}`;
      if (!S.shots[key]) jobs.push(loadShot(s).then((u) => { S.shots[key] = u; }).catch(() => {}));
    });
    if (jobs.length) { await Promise.all(jobs); pushPreview(); }
  }
  window.addEventListener('message', (e) => {
    if (!frame() || e.source !== frame().contentWindow || !e.data) return;
    if (e.data.lbxPreview === 'ready') { S.frameReady = true; pushPreview(); }
    if (e.data.lbxPreview === 'select') select(e.data.id);
    if (e.data.lbxPreview === 'navigate') {
      if (e.data.route.page && site().pages.some((p) => p.slug === e.data.route.page)) { if (S.page === e.data.route.page && !S.previewRoute) return; S.page = e.data.route.page; S.previewRoute = null; S.selected = null; renderAll(); } else { S.previewRoute = e.data.route; pushPreview(); }
    }
  });

  function renderAll() { renderLeft(); inspector(); pushPreview(); }
  // The preview can finish loading before this script listens, so its load event also counts as ready.
  frame()?.addEventListener('load', () => { S.frameReady = true; if (S.ready) pushPreview(); });
  if (frame()?.contentDocument?.readyState === 'complete') S.frameReady = true;

  // ---------- toolbar ----------
  $('#wsb-undo').addEventListener('click', undo);
  $('#wsb-redo').addEventListener('click', redo);
  $('#wsb-add-page').addEventListener('click', addPage);
  $$('#wsb-itabs [role="tab"]').forEach((t) => t.addEventListener('click', () => { S.itab = t.dataset.itab; inspector(); }));
  tabKeys($('#wsb-itabs'));
  $$('#wsb-widths [data-w]').forEach((b) => b.addEventListener('click', () => {
    $$('#wsb-widths [data-w]').forEach((x) => { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    $('#wsb-frame-wrap').style.setProperty('--fw', b.dataset.w);
  }));
  $$('[data-template]').forEach((b) => b.addEventListener('click', async () => {
    const title = site()?.site?.title || state.catalog?.name || 'Our app store';
    const t = await call(web.template({ name: b.dataset.template, title }));
    commit((d) => { d.siteDef = t; });
    S.page = 'home'; S.selected = null; renderAll();
    toast(`${b.textContent} template applied. Undo with Ctrl+Z.`);
  }));
  $('#wsb-export').addEventListener('click', async () => { try { const r = await call(web.exportDesign({ siteDef: site() })); if (r.path) toast(`Design saved to ${r.path}.`); } catch (err) { toast(err.message, 'error'); } });
  $('#wsb-import').addEventListener('click', async () => { try { const d = await call(web.importDesign()); if (d) { commit((x) => { x.siteDef = d; }); S.page = 'home'; S.selected = null; renderAll(); toast('Design imported.'); } } catch (err) { toast(err.message, 'error'); } });
  document.addEventListener('keydown', (e) => {
    if ($('#btab-web').hidden || $('#view-builder').hidden) return;
    if (e.target.closest('input, textarea, select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); }
    if (e.key === 'Delete' && S.selected) { e.preventDefault(); removeBlock(S.selected); }
  });

  async function open() {
    if (!S.ready) {
      S.defaults = await call(web.defaults());
      const saved = await call(web.load());
      if (saved?.siteDef) S.design = { siteDef: saved.siteDef, options: { port: 8080, allowDownloads: true, showScreenshots: true, writeSecrets: true, ...(saved.options || {}) } };
      else S.design = { siteDef: await call(web.template({ name: 'storefront', title: state.catalog?.name || 'Our app store' })), options: { port: 8080, allowDownloads: true, showScreenshots: true, showCommands: false, writeSecrets: true, outDir: '', passcode: '' } };
      S.ready = true;
    }
    renderAll();
    loadPreviewShots();
  }

  window.siteBuilder = { open, state: S, addBlock, select, move, undo, redo };
})();
