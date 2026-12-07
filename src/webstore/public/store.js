'use strict';
// Loads the site design and the catalog, then renders the current page.
// Routes live in the address hash: #/page/<slug> or #/app/<id>.
(async function () {
  const el = document.getElementById('site');
  const get = async (url) => {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (r.status === 401) { location.href = '/login'; throw new Error('Sign in first.'); }
    const body = await r.json();
    if (!r.ok) throw new Error(body.error || `Request failed (${r.status}).`);
    return body;
  };
  let siteDef, catalog, config;
  try {
    [siteDef, catalog, config] = await Promise.all([get('/api/site'), get('/api/catalog'), get('/api/config')]);
  } catch (err) {
    el.replaceChildren(Object.assign(document.createElement('p'), { textContent: `The store could not load: ${err.message}`, style: 'padding:24px' }));
    return;
  }
  const parse = () => {
    const m = /^#\/(page|app)\/(.+)$/.exec(location.hash);
    if (!m) return { page: 'home' };
    return m[1] === 'app' ? { app: decodeURIComponent(m[2]) } : { page: decodeURIComponent(m[2]) };
  };
  const draw = () => {
    window.LockboxSite.render(el, {
      siteDef, catalog, route: parse(), allowDownloads: config.allowDownloads,
      shotUrl: (id, n) => `/api/shot/${encodeURIComponent(id)}/${n}`,
      listFiles: async (id) => (await get(`/api/files/${encodeURIComponent(id)}`)).files,
      downloadUrl: (id, p) => `/api/download/${encodeURIComponent(id)}/${p.split('/').map(encodeURIComponent).join('/')}`,
      onNavigate: (r) => { location.hash = r.app ? `#/app/${encodeURIComponent(r.app)}` : `#/page/${encodeURIComponent(r.page)}`; },
    });
    window.scrollTo(0, 0);
  };
  window.addEventListener('hashchange', draw);
  draw();
})();
