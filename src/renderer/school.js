'use strict';
// School mode, the window side. One switch shared with every Ding Ding Projects app through a record in
// local app data: while it is on this app shows English, keeps messages serious, and the Cantonese,
// bilingual, funny-level and personal-wording controls are taken out of the page altogether (not
// greyed out). They come back, with the saved choices untouched, when it is turned off with the
// shared PIN or password. It is a speed bump, not a lock, and the tile says so.
/* global i18n, api, toast, state, setBase, applySettings */
(() => {
  const $ = (s) => document.querySelector(s);
  const t = (k) => i18n.t(k);
  const tf = (k, v) => i18n.tf(k, v);
  const unwrap = (r) => (r && typeof r === 'object' && 'ok' in r ? (r.ok ? r.value : Promise.reject(Object.assign(new Error((r.error && r.error.message) || 'Failed'), { code: r.error && r.error.code }))) : r);
  const SHIPPED = 'School mode';
  const HIDDEN_CAPS = ['cantonese', 'bilingual', 'funny', 'vocabulary', 'dimsum'];
  const HIDDEN_WORDS = /cantonese|廣東話|粵|funny|humou?r|playful|bilingual|side by side|personal wording|wording file|vocabulary|dim sum|點心|搞笑|自訂字眼/i;

  let view = { on: false, name: SHIPPED, status: 'starting', credential: { configured: false } };
  // Taken-out nodes wait here, each with a comment marking its place. The store is a fragment, so
  // the page itself no longer contains them; scripts that keep a reference still work.
  const store = document.createDocumentFragment();
  const parked = [];
  window.__hiddenStore = store;

  const renamed = () => view.name && view.name !== SHIPPED;
  // The name every surface uses: the chosen one once renamed, the shipped one (translated) otherwise.
  const shown = () => (renamed() ? view.name : t('schoolShipped'));

  function park() {
    if (parked.length) return;
    document.querySelectorAll(HIDDEN_CAPS.map((c) => `[data-cap="${c}"]`).join(',')).forEach((node) => {
      if (node.parentNode && !node.parentNode.closest('[data-cap]')) {
        const mark = document.createComment('');
        node.parentNode.replaceChild(mark, node);
        store.appendChild(node);
        parked.push([mark, node]);
      }
    });
  }
  function unpark() {
    for (const [mark, node] of parked.splice(0)) if (mark.parentNode) mark.parentNode.replaceChild(node, mark);
  }
  // A few plain-English twins of copy that mentions the hidden things exist only while it is on.
  const onlyTwins = [];
  function twins(on) {
    if (!onlyTwins.length) document.querySelectorAll('[data-only-school]').forEach((n) => { onlyTwins.push([document.createComment(''), n]); });
    for (const [mark, node] of onlyTwins) {
      if (on && mark.parentNode) mark.parentNode.replaceChild(node, mark);
      if (!on && node.parentNode) node.parentNode.replaceChild(mark, node);
    }
  }

  // The settings in effect while on: English and serious, over the saved values and any schedule.
  window.lockboxSchool = {
    on: () => view.on,
    allows: (cap) => !(view.on && HIDDEN_CAPS.includes(cap)),
    effective: (eff) => (view.on ? Object.assign(eff, { language: 'en', funnyEn: 1, funnyYue: 1 }) : eff),
    name: shown,
    // Words that name what the mode hides; any copy that contains them is left out while on.
    mentionsHidden: (s) => HIDDEN_WORDS.test(String(s || '')),
    view: () => view,
  };

  function render() {
    const name = shown();
    const tile = $('#school-tile');
    $('#school-h').textContent = name;
    tile.dataset.keywords = `${renamed() ? '' : 'school mode '}${name} classroom serious english lock pin password${renamed() ? '' : ' 學校模式'}`;
    // While on, the help never names what is hidden.
    $('#school-help').textContent = tf(view.on ? 'schoolHelpOn' : 'schoolHelpOff', { name });
    const st = view.status === 'unreadable' ? tf('schoolStateUnreadable', { name, error: view.error })
      : view.status === 'starting' ? tf('schoolStateStarting', { name })
        : view.on ? tf('schoolStateOn', { name }) : tf('schoolStateOff', { name });
    $('#school-state').textContent = st;
    $('#school-state').dataset.on = view.on ? 'on' : 'off';
    const warn = [];
    if (view.credential?.error) warn.push(tf('schoolCredError', { error: view.credential.error }));
    if (view.status === 'ok' || view.status === 'missing') if (!view.nativeWatch && !view.polling) warn.push(t('schoolNoWatch'));
    $('#school-warn').hidden = !warn.length;
    $('#school-warn').textContent = warn.join(' ');
    const configured = view.credential?.configured;
    const btn = (id, label, visible) => { const b = $(id); b.textContent = label; b.hidden = !visible; };
    btn('#school-on', tf('schoolTurnOn', { name }), !view.on);
    btn('#school-off', tf('schoolTurnOff', { name }), view.on && view.status !== 'starting');
    btn('#school-rename', t('schoolRename'), true);
    btn('#school-answer', configured ? t('schoolChangeAnswer') : t('schoolSetAnswer'), true);
    btn('#school-forget', t('schoolForget'), configured && !view.on);
    const watch = view.nativeWatch ? t('schoolWatchLive') : view.polling ? t('schoolWatchPoll') : '';
    $('#school-note').textContent = `${tf('schoolNote', { record: view.recordLabel || '' })} ${watch} ${t('schoolPasskey')}`.trim();
  }

  function apply(next) {
    const was = view.on;
    view = next;
    if (view.on) { park(); twins(true); } else { unpark(); twins(false); }
    if (was !== view.on) {
      // Personal wording is suspended while on and comes back when off.
      if (view.on) window.wording?.setEntries(null);
      else { const pw = window.personalWording?.state?.(); window.wording?.setEntries(pw && pw.loaded ? pw.entries : null); }
      if (state.base) { setBase(state.base); applySettings(); }
      window.changelogView?.sync?.();
      if (view.on) document.querySelectorAll('#toasts .toast').forEach((n) => { if (HIDDEN_WORDS.test(n.textContent)) n.remove(); });
      if (typeof renderNotes === 'function') renderNotes();
      window.Guide?.refresh?.();
    }
    render();
    document.dispatchEvent(new CustomEvent('lockbox:school', { detail: { on: view.on } }));
  }

  // ---------- the dialog ----------
  const dlg = $('#school-dlg');
  let mode = '';
  const rows = { kind: '#school-kind-set', name: '#school-name-row', current: '#school-current-row', answer: '#school-new-row', again: '#school-again-row' };
  function openDialog(m) {
    mode = m;
    const name = shown();
    const configured = view.credential?.configured;
    const need = {
      setup: { kind: 1, answer: 1, again: 1, current: configured ? 1 : 0 },
      off: { current: 1 },
      rename: { name: 1, current: view.on ? 1 : 0 },
      forget: { current: 1 },
    }[m];
    for (const [k, sel] of Object.entries(rows)) $(sel).hidden = !need[k];
    const plain = (s) => s.replace(/…$/, ''); // headings and buttons that act at once have no ellipsis
    $('#school-dlg-h').textContent = plain({ setup: configured ? t('schoolChangeAnswer') : t('schoolSetAnswer'), off: tf('schoolTurnOff', { name }), rename: t('schoolRename'), forget: t('schoolForget') }[m]);
    $('#school-dlg-help').textContent = tf({ setup: 'schoolDlgSetup', off: 'schoolDlgOff', rename: 'schoolDlgRename', forget: 'schoolDlgForget' }[m], { name });
    $('#school-go').textContent = plain({ setup: t('schoolSave'), off: tf('schoolTurnOff', { name }), rename: t('schoolSave'), forget: t('schoolForget') }[m]);
    $('#school-kind-legend').textContent = t('schoolKind');
    $('#school-kind-pin-b').textContent = t('schoolPin'); $('#school-kind-pin-s').textContent = t('schoolPinHelp');
    $('#school-kind-password-b').textContent = t('schoolPassword'); $('#school-kind-password-s').textContent = t('schoolPasswordHelp');
    $('#school-name-l').textContent = t('schoolNameLabel');
    $('#school-current-l').textContent = m === 'setup' ? t('schoolCurrentAnswer') : t('schoolAnswer');
    $('#school-new-l').textContent = t('schoolNewAnswer');
    $('#school-again-l').textContent = t('schoolAgain');
    for (const id of ['#school-current', '#school-new', '#school-again']) $(id).value = '';
    $('#school-name').value = view.name || '';
    $('#school-msg').textContent = '';
    if (view.credential?.kind === 'password') $('#school-kind-password').checked = true; else $('#school-kind-pin').checked = true;
    syncKind();
    dlg.showModal();
    const first = [...dlg.querySelectorAll('input:not([type=radio])')].find((i) => !i.closest('[hidden]'));
    (first || $('#school-go')).focus();
  }
  function syncKind() {
    const pin = $('#school-kind-pin').checked;
    for (const id of ['#school-new', '#school-again']) $(id).inputMode = pin ? 'numeric' : 'text';
    $('#school-current').inputMode = view.credential?.kind === 'pin' ? 'numeric' : 'text';
  }
  $('#school-kind-pin').addEventListener('change', syncKind);
  $('#school-kind-password').addEventListener('change', syncKind);
  $('#school-cancel').addEventListener('click', () => dlg.close());
  $('#school-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const S = api.school; const msg = $('#school-msg');
    const cur = $('#school-current').value;
    try {
      let next;
      if (mode === 'setup') {
        const kind = $('#school-kind-pin').checked ? 'pin' : 'password';
        const answer = $('#school-new').value;
        if (answer !== $('#school-again').value) { msg.textContent = t('schoolMismatch'); return; }
        next = await unwrap(await S.setAnswer({ kind, answer, current: cur || undefined }));
        toast(t('schoolAnswerSaved'), 'success');
        if (pendingOn) { pendingOn = false; next = await unwrap(await S.enable()); }
      } else if (mode === 'off') {
        next = await unwrap(await S.disable(cur));
        toast(tf('schoolTurnedOff', { name: shown() }), 'success');
      } else if (mode === 'rename') {
        next = await unwrap(await S.rename($('#school-name').value, cur || undefined));
        toast(tf('schoolRenamed', { name: next.name }), 'success');
      } else if (mode === 'forget') {
        next = await unwrap(await S.forgetAnswer(cur));
        toast(t('schoolForgotten'), 'success');
      }
      dlg.close();
      if (next) apply(next);
    } catch (err) { msg.textContent = err.message; }
  });
  let pendingOn = false;
  $('#school-on').addEventListener('click', async () => {
    if (!view.credential?.configured) { pendingOn = true; openDialog('setup'); return; }
    try { apply(await unwrap(await api.school.enable())); toast(tf('schoolTurnedOn', { name: shown() }), 'success'); } catch (err) { toast(err.message, 'error'); }
  });
  dlg.addEventListener('close', () => { if (mode === 'setup') setTimeout(() => { pendingOn = false; }, 0); });
  $('#school-off').addEventListener('click', () => openDialog('off'));
  $('#school-rename').addEventListener('click', () => openDialog('rename'));
  $('#school-answer').addEventListener('click', () => openDialog('setup'));
  $('#school-forget').addEventListener('click', () => openDialog('forget'));

  document.addEventListener('lockbox:language', () => render());
  api.school.onChanged((v) => apply(v));
  window.lockboxSchoolOpen = (m) => openDialog(m);
  (async () => { try { apply(await unwrap(await api.school.get())); } catch { render(); } })();
})();
