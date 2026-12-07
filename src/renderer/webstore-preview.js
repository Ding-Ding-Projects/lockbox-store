'use strict';
// The Builder's live preview: renders whatever design the Builder posts here.
(function () {
  const el = document.getElementById('site');
  let state = null;
  const BLANK = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="10"><rect width="16" height="10" fill="#8888"/></svg>');
  function draw() {
    if (!state) return;
    window.LockboxSite.render(el, {
      siteDef: state.siteDef, catalog: state.catalog, route: state.route, preview: true, selected: state.selected, allowDownloads: state.allowDownloads,
      shotUrl: (id, n) => state.shots?.[`${id}/${n}`] || BLANK,
      listFiles: async () => [{ path: 'setup.exe', size: 0 }],
      downloadUrl: () => '#',
      onSelect: (id) => parent.postMessage({ lbxPreview: 'select', id }, '*'),
      onNavigate: (r) => parent.postMessage({ lbxPreview: 'navigate', route: r }, '*'),
    });
    const sel = state.selected && el.querySelector(`[data-block-id="${CSS.escape(state.selected)}"]`);
    if (sel && state.scroll) sel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  window.addEventListener('message', (e) => {
    if (e.source !== parent || !e.data || e.data.lbxBuilder !== 'state') return;
    state = e.data;
    draw();
  });
  parent.postMessage({ lbxPreview: 'ready' }, '*');
})();
