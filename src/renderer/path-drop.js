'use strict';
// A drop helper beside every folder and file path box. Drop one folder (or one file of the right
// kind) on it to fill the path; Browse and typing stay. Anything else is refused with the reason and
// the box keeps its value. The real on-disk path comes from the preload's pathForFile, and the main
// process confirms it exists and whether it is a folder before anything is set.
// window.PATH_BOXES is the hand-written list of every path box; test/path-drop.test.js and the
// end-to-end run check that each one renders with its helper.
(function () {
  window.PATH_BOXES = [
    { sel: '#b-folder', kind: 'folder', where: 'Builder, installer folder' },
    { sel: '#b-command', kind: 'file', where: 'Builder, command to run (a file inside the installer folder)' },
    { sel: '#s-work', kind: 'folder', where: 'Settings, work folder' },
    { sel: '#s-profile', kind: 'folder', where: 'Settings, data folders, profile folder' },
    { sel: '#s-save', kind: 'folder', where: 'Settings, data folders, save folder' },
    { sel: '[data-gk="wsb-folder"]', kind: 'folder', where: 'Web store builder, Host tab, folder' },
    { sel: '.opt-folder input', kind: 'folder', where: 'Install options, folder values (install location)', each: true },
    { sel: '.opt-file input', kind: 'file', where: 'Install options, file values (transforms)', each: true },
    { sel: '.opt-save input', kind: 'file', where: 'Install options, log file values', each: true },
  ];

  const T = (k, fb) => (window.i18n ? window.i18n.t(k) : fb);
  const TF = (k, v, fb) => (window.i18n ? window.i18n.tf(k, v) : fb);
  let seq = 0;

  // attach(input, { kind: 'folder'|'file', ext: ['mst'], accept(path) -> string|void (a refusal reason) })
  function attach(input, opts = {}) {
    if (!input || input.dataset.pathDrop) return null;
    const kind = opts.kind === 'file' ? 'file' : 'folder';
    input.dataset.pathDrop = kind;
    if (!input.id) input.id = `pd-input-${++seq}`;
    const label = () => (kind === 'folder' ? T('pdDropFolder', 'Drop a folder') : T('pdDropFile', 'Drop a file'));
    const status = document.createElement('span');
    status.className = 'pd-status sr-only';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const text = document.createElement('span');
    text.className = 'pd-text';
    const ico = document.createElement('span');
    ico.className = 'pd-ico';
    ico.setAttribute('aria-hidden', 'true');
    ico.textContent = kind === 'folder' ? '📁' : '📄';
    const box = document.createElement('div');
    box.className = 'path-drop';
    box.dataset.for = input.id;
    box.dataset.kind = kind;
    box.dataset.state = 'idle';
    box.title = kind === 'folder' ? T('pdTitleFolder', 'Drop one folder here to fill the path. Browse also works.') : T('pdTitleFile', 'Drop one file here to fill the path. Browse also works.');
    box.append(ico, text, status);
    const setState = (state, msg) => {
      // Hold the height while a drag is over the box, so it never shrinks out from under the pointer.
      if (state === 'over' && box.dataset.state !== 'over') { box.style.minHeight = `${box.offsetHeight}px`; box.style.minWidth = `${box.offsetWidth}px`; }
      else if (state !== 'over') { box.style.minHeight = ''; box.style.minWidth = ''; }
      box.dataset.state = state;
      text.textContent = msg || label();
      if (msg) status.textContent = msg;
    };
    setState('idle');
    box.showState = setState; // used by the documentation screenshots
    const isFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    // The helper takes its own drags: the window-wide wording drop never sees them.
    box.addEventListener('dragenter', (e) => { if (!isFiles(e)) return; e.preventDefault(); e.stopPropagation(); setState('over', label()); });
    box.addEventListener('dragover', (e) => { if (!isFiles(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; if (box.dataset.state !== 'over') setState('over', label()); });
    box.addEventListener('dragleave', (e) => { if (box.contains(e.relatedTarget)) return; if (box.dataset.state === 'over') setState('idle'); });
    box.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const refuse = (reason) => { setState('bad', TF('pdRefused', { reason }, `Refused: ${reason}`)); if (window.voiceToast) window.voiceToast(TF('pdRefused', { reason }, reason), 'error'); };
      const files = [...(e.dataTransfer.files || [])];
      if (files.length !== 1) return refuse(files.length ? T('pdOnlyOne', 'Drop only one item.') : T('pdNothing', 'Nothing was dropped.'));
      const p = (window.lockbox && window.lockbox.pathForFile && window.lockbox.pathForFile(files[0])) || '';
      if (!p) return refuse(T('pdNoPath', 'That item has no path on this computer.'));
      let info;
      try { const r = await window.lockbox.pathCheck(p); info = r && r.ok ? r.value : null; } catch { info = null; }
      if (!info || !info.exists) return refuse(T('pdMissing', 'That path does not exist.'));
      if (kind === 'folder' && !info.dir) return refuse(T('pdNeedFolder', 'This box takes a folder, not a file.'));
      if (kind === 'file' && info.dir) return refuse(T('pdNeedFile', 'This box takes a file, not a folder.'));
      const ext = (opts.ext || []).map((x) => x.toLowerCase());
      if (kind === 'file' && ext.length && !ext.includes((p.split('.').pop() || '').toLowerCase())) return refuse(TF('pdWrongExt', { ext: ext.map((x) => `.${x}`).join(', ') }, `This box takes ${ext.join(', ')} files.`));
      const why = opts.accept ? await opts.accept(p) : null;
      if (why) return refuse(why);
      setState('ok', TF('pdSet', { path: input.value || p }, `Path set: ${p}`));
      clearTimeout(box.timer);
      box.timer = setTimeout(() => setState('idle'), 4000);
    });
    // Beside the box: after the row that holds it (with its Browse button), or right after the input.
    const row = input.closest('.path-row, .opt-pathrow, .pd-row') || input;
    if (row.parentNode) row.after(box);
    return box;
  }

  // Fill a box the way typing would: set the value and fire change so its own handler runs.
  function fill(input, value) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  window.PathDrop = { attach, fill };
})();
