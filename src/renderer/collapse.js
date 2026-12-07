'use strict';
// Collapsible search bars, filter rows and statistics panels. Each one gets a toggle button that
// says whether it is open, remembers its state between runs, and, while folded away, says plainly
// when a search or filter inside it is still narrowing the results (with a button to clear it).
// Panels that only describe the collection start folded; ones that change it start open.
(function () {
  const STORE_KEY = 'lockbox.folds.v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch { saved = {}; }
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* storage full: this run only */ } };
  const folds = [];

  function render(f) {
    const open = !f.collapsed;
    f.button.setAttribute('aria-expanded', String(open));
    const what = t(f.what);
    const label = tf(open ? 'foldHide' : 'foldShow', { what });
    f.button.setAttribute('aria-label', label);
    f.button.title = label;
    f.textLabel.textContent = f.short ? t(f.short) : what;
    f.button.classList.toggle('folded', !open);
    for (const r of f.regions()) if (r) r.classList.toggle('fold-away', !open);
    const active = !open && f.active ? f.active() : '';
    f.chip.hidden = !active;
    if (active) {
      f.chipText.textContent = tf('foldActive', { what, value: active });
      f.chipClear.textContent = t('foldClear');
    }
  }

  // key: storage name; anchor: the element the toggle goes in front of; regions: () => elements
  // to fold; what: i18n key naming the thing; active: () => short description of what is still
  // narrowing results, or ''; clear: () => clears it; startCollapsed: describes, does not filter.
  function attach({ key, anchor, regions, what, short, active, clear, startCollapsed = false, withText = false, place = 'before' }) {
    if (!anchor) return null;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = withText ? 'fold-btn fold-btn-text' : 'icon-btn fold-btn';
    button.dataset.fold = key;
    const icon = document.createElement('span');
    icon.className = 'fold-ico';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '▾';
    button.append(icon);
    // Icon-only toggles still say what they hold while folded, so a folded search is easy to find.
    const textLabel = document.createElement('span');
    textLabel.className = withText ? 'fold-label' : 'fold-label fold-short';
    textLabel.setAttribute('aria-hidden', 'true');
    button.append(textLabel);
    const chip = document.createElement('span');
    chip.className = 'fold-chip';
    chip.setAttribute('role', 'status');
    chip.hidden = true;
    const chipText = document.createElement('span');
    const chipClear = document.createElement('button');
    chipClear.type = 'button';
    chipClear.className = 'btn text small';
    chip.append(chipText, chipClear);
    const box = document.createElement('span');
    box.className = 'fold-box';
    box.append(button, chip);
    if (place === 'prepend') anchor.prepend(box); else anchor.before(box);
    const f = { key, button, chip, chipText, chipClear, textLabel, regions, what, short: withText ? null : short, active, collapsed: key in saved ? !!saved[key] : startCollapsed };
    const ids = regions().filter(Boolean).map((r) => { if (!r.id) r.id = `fold-${key}-${Math.random().toString(36).slice(2, 7)}`; return r.id; });
    button.setAttribute('aria-controls', ids.join(' '));
    button.addEventListener('click', () => {
      f.collapsed = !f.collapsed;
      saved[key] = f.collapsed;
      save();
      render(f);
      if (!f.collapsed) { const first = regions().find((r) => r && r.querySelector); const input = first && first.querySelector('input, select'); if (input && input.type !== 'checkbox') input.focus(); }
    });
    chipClear.addEventListener('click', () => { if (clear) clear(); render(f); button.focus(); });
    folds.push(f);
    render(f);
    return f;
  }

  function refresh() { folds.forEach(render); }
  document.addEventListener('input', () => queueMicrotask(refresh), true);
  document.addEventListener('change', () => queueMicrotask(refresh), true);

  // Clear a search box the way a person would, so its own listeners run.
  const clearInput = (sel) => () => { const i = $(sel); if (!i) return; i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); };
  const valueOf = (sel) => () => { const i = $(sel); const v = i ? i.value.trim() : ''; return v ? `“${v.length > 40 ? v.slice(0, 39) + '…' : v}”` : ''; };
  const wrapOf = (sel) => { const i = $(sel); return i ? i.closest('.search-wrap') : null; };

  function setup() {
    attach({ key: 'store-search', anchor: wrapOf('#store-search'), regions: () => [wrapOf('#store-search'), $('#store-regex')], what: 'foldSearch', short: 'foldSearchShort', active: valueOf('#store-search'), clear: clearInput('#store-search') });
    attach({ key: 'catalog-search', anchor: wrapOf('#mgr-search'), regions: () => [wrapOf('#mgr-search'), $('#mgr-regex')], what: 'foldSearch', short: 'foldSearchShort', active: valueOf('#mgr-search'), clear: clearInput('#mgr-search') });
    attach({ key: 'settings-search', anchor: wrapOf('#settings-search'), regions: () => [wrapOf('#settings-search'), $('#settings-regex')], what: 'foldSearch', short: 'foldSearchShort', active: valueOf('#settings-search'), clear: clearInput('#settings-search') });
    attach({ key: 'repo-search', anchor: wrapOf('#rp-search'), regions: () => [wrapOf('#rp-search'), $('#rp-regex')], what: 'foldSearch', short: 'foldSearchShort', active: valueOf('#rp-search'), clear: clearInput('#rp-search') });
    attach({
      key: 'notification-filters', anchor: wrapOf('#nc-search'), regions: () => [wrapOf('#nc-search'), $('#nc-regex'), $('#nc-kind') && $('#nc-kind').closest('.nc-tools')], what: 'foldFilters', short: 'foldFiltersShort',
      active: () => [valueOf('#nc-search')(), $('#nc-kind') && $('#nc-kind').value !== 'all' ? $('#nc-kind').selectedOptions[0].textContent : ''].filter(Boolean).join(', '),
      clear: () => { clearInput('#nc-search')(); const k = $('#nc-kind'); if (k && k.value !== 'all') { k.value = 'all'; k.dispatchEvent(new Event('change', { bubbles: true })); } },
    });
    attach({
      key: 'changelog-filters', anchor: wrapOf('#cl-search'), regions: () => [wrapOf('#cl-search'), $('#cl-regex'), $('.cl-dates'), $('#cl-date-msg'), $('#cl-cal')], what: 'foldFilters', short: 'foldFiltersShort',
      active: () => [valueOf('#cl-search')(), ($('#cl-from') && $('#cl-from').value) || ($('#cl-to') && $('#cl-to').value) ? `${$('#cl-from').value || '…'} – ${$('#cl-to').value || '…'}` : ''].filter(Boolean).join(', '),
      clear: () => { const b = $('#cl-clear'); if (b) b.click(); clearInput('#cl-search')(); },
    });
  }

  window.Fold = { attach, refresh, state: () => folds.map((f) => ({ key: f.key, collapsed: f.collapsed })) };
  setup();
})();
