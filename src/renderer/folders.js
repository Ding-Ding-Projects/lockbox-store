'use strict';
// Settings: the profile folder and the save folder. Each folder is chosen with Browse (or typed,
// or dropped on its helper), checked by the main process before anything moves, then moved,
// copied or started fresh in a dialog. The profile folder moves at the next restart; the save
// folder moves at once with progress. A history dialog lists and restores recorded changes, and
// an optional remote backup sends the profile folder to a private GitHub or a home-network GitLab.
/* global i18n, api, toast, notify, el, RegexBuilder */
(() => {
  const $ = (s) => document.querySelector(s);
  const t = (k) => i18n.t(k);
  const tf = (k, v) => i18n.tf(k, v);
  const unwrap = async (p) => { const r = await p; if (!r.ok) { const e = new Error(r.error.message); e.code = r.error.code; throw e; } return r.value; };
  const fmtTime = (iso) => { try { return new Intl.DateTimeFormat(navigator.language, { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' }).format(new Date(iso)); } catch { return iso; } };
  const fmtBytes = (n) => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = Number(n) || 0; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`; };
  const F = api.folders;
  const B = api.backup;
  let info = null;

  async function refresh() {
    try { info = await unwrap(F.get()); } catch (err) { $('#s-profile-state').textContent = err.message; return null; }
    for (const w of ['profile', 'save']) {
      const x = info[w];
      if (document.activeElement !== $(`#s-${w}`)) $(`#s-${w}`).value = x.folder;
      $(`#s-${w}-now`).textContent = x.folder;
      $(`#s-${w}-default`).textContent = x.defaultLabel;
      $(`#s-${w}-default`).title = x.default;
      $(`#s-${w}-reset`).disabled = x.isDefault && !x.pending;
      $(`#s-${w}-remove-old`).hidden = !x.oldRemovable;
      const st = [];
      if (x.pending) st.push(tf('folderPending', { to: x.pending.to }));
      else if (w === 'profile' && x.lastResult && !x.lastResult.ok) st.push(tf('folderMoveFailed', { reason: x.lastResult.reason || '', copied: x.lastResult.copied || 0, total: x.lastResult.total || 0 }));
      if (x.oldRemovable) st.push(tf('folderOldKept', { old: x.oldFolder }));
      st.push(tf('folderSize', { size: fmtBytes(x.sizeBytes) }));
      $(`#s-${w}-state`).textContent = st.join(' ');
    }
    const r = info.remote;
    const s = r.sync || {};
    $('#s-backup-state').textContent = !r.kind ? t('backupOff')
      : s.lastError ? tf('backupFailed', { reason: s.lastError, when: fmtTime(s.lastErrorAt) })
        : s.lastSentAt ? tf('backupLast', { where: r.kind === 'github' ? r.repository : r.gitlabProject, when: fmtTime(s.lastSentAt), auto: r.enabled ? t('backupAutoOn') : t('backupAutoOff') })
          : tf('backupNotYet', { where: r.kind === 'github' ? r.repository : r.gitlabProject });
    if (info.profile.unreachable && !refresh.lostShown) { refresh.lostShown = true; openLost(info.profile.unreachable); }
    return info;
  }

  // ---------- moving a folder ----------
  const fd = { which: 'profile', target: '', busy: false };
  function modeNow() { return document.querySelector('input[name="fd-mode"]:checked')?.value || 'move'; }
  let checkSeq = 0;
  async function recheck() {
    const seq = ++checkSeq;
    $('#fd-err').textContent = '';
    $('#fd-check').textContent = t('fdChecking');
    $('#fd-check').className = 'fd-check'; // no verdict is shown while a new check runs
    $('#fd-apply').disabled = true;
    try {
      const r = await unwrap(F.check({ which: fd.which, target: fd.target, mode: modeNow() }));
      if (seq !== checkSeq) return; // a newer check has started; its answer is the one that counts
      $('#fd-check').textContent = r.ok ? tf('fdOk', { size: fmtBytes(info?.[fd.which]?.sizeBytes || 0) }) : r.reason;
      $('#fd-check').className = `fd-check ${r.ok ? 'good' : 'bad'}`;
      $('#fd-apply').disabled = !r.ok;
    } catch (err) { if (seq !== checkSeq) return; $('#fd-check').textContent = err.message; $('#fd-check').className = 'fd-check bad'; }
  }
  async function openMove(which, target) {
    if (!info) await refresh();
    fd.which = which; fd.target = String(target || '').trim();
    $('#fd-h').textContent = t(which === 'profile' ? 'fdHProfile' : 'fdHSave');
    $('#fd-from').textContent = info[which].folder;
    $('#fd-to').textContent = fd.target || '—';
    $('#fd-move').checked = true;
    $('#fd-modes').disabled = false;
    $('#fd-progress').hidden = true;
    $('#fd-result').textContent = '';
    $('#fd-apply').hidden = false; $('#fd-cancel').hidden = false;
    $('#fd-restart').hidden = true; $('#fd-later').hidden = true;
    $('#fd-apply').textContent = t('fdApply');
    $('#folder-dlg').showModal();
    await recheck();
  }
  document.querySelectorAll('input[name="fd-mode"]').forEach((r) => r.addEventListener('change', () => {
    $('#fd-apply').textContent = t(modeNow() === 'copy' ? 'fdApplyCopy' : modeNow() === 'fresh' ? 'fdApplyFresh' : 'fdApply');
    recheck();
  }));
  $('#fd-cancel').addEventListener('click', () => { if (!fd.busy) $('#folder-dlg').close(); });
  $('#folder-dlg').addEventListener('cancel', (e) => { if (fd.busy) e.preventDefault(); });
  $('#fd-later').addEventListener('click', () => { $('#folder-dlg').close(); refresh(); });
  $('#fd-restart').addEventListener('click', async () => {
    try { const r = await unwrap(F.restart()); if (r.simulated) $('#fd-result').textContent = t('fdRestartSimulated'); } catch (err) { $('#fd-err').textContent = err.message; }
  });
  $('#fd-apply').addEventListener('click', async () => {
    if (fd.busy) return;
    fd.busy = true;
    $('#fd-apply').disabled = true; $('#fd-cancel').disabled = true; $('#fd-modes').disabled = true;
    $('#fd-err').textContent = '';
    const mode = modeNow();
    const off = F.onProgress((p) => {
      if (p.which !== fd.which) return;
      $('#fd-progress').hidden = false;
      $('#fd-bar').style.width = `${Math.round((p.done / Math.max(1, p.total)) * 100)}%`;
      $('#fd-ptext').textContent = tf('fdProgress', { done: p.done, total: p.total, bytes: fmtBytes(p.bytes), all: fmtBytes(p.totalBytes) });
    });
    try {
      const r = await unwrap(F.apply({ which: fd.which, target: fd.target, mode }));
      if (r.restartNeeded) {
        $('#fd-result').textContent = tf('fdRestartNeeded', { to: r.to });
        $('#fd-apply').hidden = true; $('#fd-cancel').hidden = true;
        $('#fd-restart').hidden = false; $('#fd-later').hidden = false;
        $('#fd-restart').focus();
      } else if (r.ok) {
        $('#fd-result').textContent = mode === 'fresh' ? tf('fdFreshDone', { to: r.to }) : tf('fdCopied', { n: r.copied, size: fmtBytes(r.bytes), to: r.to });
        $('#fd-apply').hidden = true; $('#fd-cancel').hidden = false; $('#fd-cancel').textContent = t('close');
        notify({ title: t('saveFolder'), body: tf('fdNowUsing', { to: r.to }), kind: 'success' });
      } else {
        $('#fd-err').textContent = tf('fdFailedKept', { reason: r.reason, copied: r.copied, total: r.total, kept: r.kept });
      }
    } catch (err) {
      $('#fd-err').textContent = err.message;
      $('#fd-apply').disabled = false; $('#fd-modes').disabled = false;
    } finally {
      off(); fd.busy = false; $('#fd-cancel').disabled = false;
      refresh();
    }
  });

  for (const w of ['profile', 'save']) {
    const input = $(`#s-${w}`);
    $(`#s-${w}-browse`).addEventListener('click', async () => {
      const r = await api.pickFolder();
      const f = r && r.ok ? r.value : null;
      if (f) { window.PathDrop.fill(input, f); openMove(w, f); }
    });
    $(`#s-${w}-move`).addEventListener('click', () => openMove(w, input.value));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); openMove(w, input.value); } });
    $(`#s-${w}-reset`).addEventListener('click', async () => {
      if (!info) await refresh();
      if (info[w].pending) { await unwrap(F.cancelPending()); toast(t('folderPendingCancelled'), 'info'); refresh(); return; }
      input.value = info[w].default;
      openMove(w, info[w].default);
    });
    $(`#s-${w}-remove-old`).addEventListener('click', async (ev) => {
      const old = info?.[w]?.oldFolder;
      if (!old) return;
      if (!await window.superConfirm({ anchor: ev.currentTarget, action: t('folderRemoveOldAction'), items: [old], details: t('folderRemoveOldDetails'), verb: t('folderRemoveOldVerb') })) return;
      try { await unwrap(F.removeOld(w)); toast(tf('folderRemoved', { old }), 'success'); } catch (err) { toast(err.message, 'error'); }
      refresh();
    });
  }
  // Each folder box has its drop helper beside it; a good drop fills the box and opens the move step.
  window.PathDrop.attach($('#s-profile'), { kind: 'folder', accept: (p) => { window.PathDrop.fill($('#s-profile'), p); openMove('profile', p); } });
  window.PathDrop.attach($('#s-save'), { kind: 'folder', accept: (p) => { window.PathDrop.fill($('#s-save'), p); openMove('save', p); } });
  $('#s-commit-now').addEventListener('click', async () => {
    try { const sha = await unwrap(F.commitNow()); toast(sha ? tf('folderCommitted', { sha: sha.slice(0, 7) }) : t('folderNothingNew'), 'success'); } catch (err) { toast(err.message, 'error'); }
  });
  F.onCommitFailed((p) => notify({ title: t('folderCommitFailedTitle'), body: p.reason, kind: 'error' }));

  // ---------- history ----------
  let hist = [];
  const hdRx = new RegexBuilder($('#hd-regex'), $('#hd-regex-btn'), $('#hd-search'), () => renderHist());
  function renderHist() {
    const m = hdRx.matcher();
    const rows = hist.filter((h) => m(`${h.message} ${h.changed.join(' ')} ${h.sha}`));
    $('#hd-count').textContent = tf('hdCount', { n: rows.length, all: hist.length });
    if (!rows.length) { $('#hd-list').replaceChildren(el('li', { class: 'hd-empty' }, hist.length ? t('hdNoMatch') : t('hdEmpty'))); return; }
    const which = $('#hd-which').value;
    const fileChip = (h, f) => {
      const restorable = h.files.includes(f) && !(which === 'profile' && f === 'secrets.bin');
      const btn = restorable ? el('button', { class: 'btn text hd-restore', type: 'button', 'data-sha': h.sha, 'data-file': f, 'aria-label': tf('hdRestoreLabel', { file: f, sha: h.sha.slice(0, 7) }) }, t('hdRestore')) : '';
      return el('span', { class: 'hd-file' }, el('code', {}, f), btn);
    };
    const item = (h) => el('li', { class: 'hd-item' },
      el('div', { class: 'hd-top' }, el('strong', {}, h.message), el('time', { datetime: h.time }, fmtTime(h.time)), el('code', { class: 'hd-sha' }, h.sha.slice(0, 7))),
      el('div', { class: 'hd-files' }, ...(h.changed.length ? h.changed.map((f) => fileChip(h, f)) : [el('span', { class: 'hd-file' }, t('hdNoFiles'))])));
    $('#hd-list').replaceChildren(...rows.map(item));
  }
  async function loadHist() {
    $('#hd-err').textContent = '';
    try { hist = await unwrap(F.history({ which: $('#hd-which').value, limit: 200 })); } catch (err) { hist = []; $('#hd-err').textContent = err.message; }
    renderHist();
  }
  $('#s-history').addEventListener('click', async () => { $('#hd-search').value = ''; $('#hist-dlg').showModal(); await loadHist(); });
  $('#hd-which').addEventListener('change', loadHist);
  $('#hd-close').addEventListener('click', () => $('#hist-dlg').close());
  $('#hd-list').addEventListener('click', async (e) => {
    const b = e.target.closest('.hd-restore');
    if (!b) return;
    try {
      await unwrap(F.restore({ which: $('#hd-which').value, sha: b.dataset.sha, file: b.dataset.file }));
      toast(tf('hdRestored', { file: b.dataset.file, sha: b.dataset.sha.slice(0, 7) }), 'success');
      window.dispatchEvent(new CustomEvent('lockbox:settings-restored'));
      await loadHist();
    } catch (err) { $('#hd-err').textContent = err.message; }
  });

  // ---------- remote backup ----------
  const kindNow = () => ($('#bk-gitlab').checked ? 'gitlab' : 'github');
  function showKind() {
    const gl = kindNow() === 'gitlab';
    $('#bk-gh-card').hidden = gl; $('#bk-gl-card').hidden = !gl;
    $('#bk-rec').hidden = !(info?.profile?.hasSecrets);
  }
  async function openBackup() {
    await refresh();
    const r = info.remote;
    (r.kind === 'gitlab' ? $('#bk-gitlab') : $('#bk-github')).checked = true;
    $('#bk-repo').value = r.repository; $('#bk-gl-url').value = r.gitlabUrl; $('#bk-gl-project').value = r.gitlabProject;
    $('#bk-gl-token').value = ''; $('#bk-gl-token').placeholder = r.gitlabTokenSaved ? t('bkGlTokenKeep') : '';
    $('#bk-secrets').checked = r.includeSecrets; $('#bk-public').checked = r.allowPublic; $('#bk-enabled').checked = r.enabled;
    $('#bk-err').textContent = ''; $('#bk-state').textContent = $('#s-backup-state').textContent;
    $('#bk-code-box').hidden = true; $('#bk-signin-cancel').hidden = true; $('#bk-signin-state').textContent = '';
    showKind();
    $('#backup-dlg').showModal();
  }
  $('#s-backup').addEventListener('click', openBackup);
  $('#bk-github').addEventListener('change', showKind);
  $('#bk-gitlab').addEventListener('change', showKind);
  $('#bk-close').addEventListener('click', () => $('#backup-dlg').close());
  let code = { code: '', url: '' };
  $('#bk-signin').addEventListener('click', async () => {
    $('#bk-err').textContent = '';
    $('#bk-signin-state').textContent = t('bkSigningIn');
    $('#bk-signin-cancel').hidden = false;
    try { await unwrap(B.signIn()); } catch (err) { $('#bk-err').textContent = err.message; $('#bk-signin-cancel').hidden = true; }
  });
  $('#bk-signin-cancel').addEventListener('click', () => B.cancelSignIn());
  B.onCode((c) => { code = c; $('#bk-code').textContent = c.code; $('#bk-code-box').hidden = false; $('#bk-signin-state').textContent = t('bkWaiting'); });
  B.onSignInDone((r) => {
    $('#bk-signin-cancel').hidden = true; $('#bk-code-box').hidden = true;
    $('#bk-signin-state').textContent = r.ok ? t('bkSignedIn') : r.reason;
    if (r.ok) notify({ title: t('bkH'), body: t('bkSignedIn'), kind: 'success' });
  });
  $('#bk-copy-code').addEventListener('click', () => { if (code.code) api.copyText(code.code).then(() => toast(t('copied'), 'success')); });
  $('#bk-open-link').addEventListener('click', () => { if (code.url) api.openExternal(code.url); });
  $('#bk-create').addEventListener('click', async () => {
    $('#bk-err').textContent = '';
    try { const r = await unwrap(B.create($('#bk-repo').value.trim())); $('#bk-state').textContent = tf(r.created ? 'bkCreated' : 'bkExists', { repo: r.repository }); } catch (err) { $('#bk-err').textContent = err.message; }
  });
  const formValue = () => ({ kind: kindNow(), repository: $('#bk-repo').value, gitlabUrl: $('#bk-gl-url').value, gitlabProject: $('#bk-gl-project').value, gitlabToken: $('#bk-gl-token').value, includeSecrets: $('#bk-secrets').checked, allowPublic: $('#bk-public').checked, enabled: $('#bk-enabled').checked });
  $('#bk-public').addEventListener('change', async (ev) => {
    if (!ev.target.checked) return;
    const ok = await window.superConfirm({ anchor: ev.target, action: t('bkPublicAction'), items: [info?.profile?.folder || ''], details: t('bkPublicDetails'), verb: t('bkPublicVerb') });
    if (!ok) ev.target.checked = false;
  });
  $('#bk-save').addEventListener('click', async () => {
    $('#bk-err').textContent = '';
    try { await unwrap(B.save(formValue())); $('#bk-gl-token').value = ''; toast(t('bkSaved'), 'success'); await refresh(); $('#bk-state').textContent = $('#s-backup-state').textContent; } catch (err) { $('#bk-err').textContent = err.message; }
  });
  $('#bk-send').addEventListener('click', async () => {
    $('#bk-err').textContent = '';
    $('#bk-state').textContent = t('bkSending');
    try {
      await unwrap(B.save(formValue()));
      const r = await unwrap(B.sendNow());
      $('#bk-state').textContent = r.unchanged ? t('bkUnchanged') : tf('bkSent', { sha: String(r.sha).slice(0, 7), files: r.sentFiles.join(', ') });
    } catch (err) { $('#bk-state').textContent = ''; $('#bk-err').textContent = err.message; }
    refresh();
  });
  B.onState(() => refresh());

  // ---------- a chosen folder that could not be found at start ----------
  function openLost(folder) {
    $('#lost-p').textContent = tf('lostP', { folder });
    $('#lost-err').textContent = '';
    if (!$('#lost-dlg').open) $('#lost-dlg').showModal();
  }
  $('#lost-close').addEventListener('click', () => $('#lost-dlg').close());
  $('#lost-default').addEventListener('click', async () => {
    try { await unwrap(F.unreachable({ action: 'default' })); $('#lost-dlg').close(); toast(t('lostDefaultDone'), 'success'); refresh(); } catch (err) { $('#lost-err').textContent = err.message; }
  });
  $('#lost-browse').addEventListener('click', async () => {
    const r = await api.pickFolder();
    const f = r && r.ok ? r.value : null;
    if (!f) return;
    try { await unwrap(F.unreachable({ action: 'repoint', target: f })); $('#lost-dlg').close(); openMove('profile', f); $('#fd-result').textContent = tf('fdRestartNeeded', { to: f }); } catch (err) { $('#lost-err').textContent = err.message; }
  });

  F.onChanged(() => { if ($('#hist-dlg').open) loadHist(); });
  window.LockboxFolders = { refresh, openMove, openBackup, openLost };
  refresh();
})();
