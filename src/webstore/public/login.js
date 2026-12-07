'use strict';
(async function () {
  if (/wrong=1/.test(location.search)) document.getElementById('wrong').hidden = false;
  try {
    const c = await (await fetch('/api/config')).json();
    const root = document.getElementById('login-root');
    root.style.setProperty('--ws-accent', c.accent || '#2f5fb3');
    root.dataset.theme = c.theme || 'light';
    document.getElementById('login-title').textContent = c.title || 'Sign in';
    document.title = `Sign in · ${c.title}`;
  } catch { /* keep the defaults */ }
})();
