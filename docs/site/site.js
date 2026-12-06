'use strict';
(() => {
  const $ = (s) => document.querySelector(s);
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem(`lbx.${k}`)) ?? d; } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem(`lbx.${k}`, JSON.stringify(v)); } catch { /* storage may be off */ } },
  };

  const FLOWS = {
    publish: [
      ['Choose the installer folder', 'In the Builder, browse to or drop the folder that holds the installer and any files it needs. The Builder lists every file and finds the runnable ones.'],
      ['Set the silent command', 'Pick the file to run and its silent switch, for example setup.exe /S. Tick Requires administrator if the installer needs it.'],
      ['Describe the package', 'Give it a name, ID and version. Publishing the same ID again adds a new version and keeps the old one in the history.'],
      ['Enter registry and password', 'Use your registry username and a token with write access. The catalog password is the same for every package in the catalog and cannot be recovered.'],
      ['Encrypt and publish', 'The folder is packed, encrypted in authenticated chunks, uploaded as a normal image layer under a random tag, and added to the encrypted catalog.'],
    ],
    install: [
      ['Connect the catalog', 'In the Store, enter the registry and repository. Public repositories need no account.'],
      ['Unlock with the password', 'The catalog password decrypts the package list. A wrong password is refused straight away.'],
      ['Pick a package', 'Search or filter, then open a package to see its command, size and whether it needs administrator rights.'],
      ['Install', 'The package is downloaded, its digest checked, decrypted into a temporary folder, and its command runs with no window.'],
      ['Read the result', 'Success shows the exit code and time taken. A failure stays on screen with the command, exit code and last output lines until you close it.'],
    ],
  };
  let flow = store.get('flow', 'publish');
  let done = store.get('done', {});

  function renderFlow(focusIdx) {
    const steps = FLOWS[flow];
    const list = $('#steps');
    list.replaceChildren(...steps.map(([title], i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = title;
      b.className = done[`${flow}${i}`] ? 'done' : '';
      b.setAttribute('aria-current', String(i === (focusIdx ?? 0)));
      b.addEventListener('click', () => show(i));
      li.append(b);
      return li;
    }));
    show(focusIdx ?? 0, false);
    document.querySelectorAll('[role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.flow === flow)));
  }
  function show(i, mark = true) {
    const [title, text] = FLOWS[flow][i];
    if (mark) { done[`${flow}${i}`] = true; store.set('done', done); }
    const ex = $('#explain');
    ex.innerHTML = '';
    const h = document.createElement('h3'); h.textContent = `${i + 1}. ${title}`;
    const p = document.createElement('p'); p.textContent = text;
    const nav = document.createElement('div'); nav.className = 'stepnav';
    if (i > 0) nav.append(button('Back', () => show(i - 1)));
    if (i < FLOWS[flow].length - 1) nav.append(button('Next step', () => show(i + 1)));
    ex.append(h, p, nav);
    document.querySelectorAll('#steps button').forEach((b, j) => { b.setAttribute('aria-current', String(j === i)); if (done[`${flow}${j}`]) b.className = 'done'; });
    const count = Object.keys(done).filter((k) => k.startsWith(flow)).length;
    $('#progress').textContent = `You have read ${count} of ${FLOWS[flow].length} steps in this walkthrough. Progress is saved in this browser.`;
  }
  function button(label, fn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', fn); return b; }
  document.querySelectorAll('[role=tab]').forEach((t) => t.addEventListener('click', () => { flow = t.dataset.flow; store.set('flow', flow); renderFlow(0); }));
  renderFlow(0);

  const SWITCHES = {
    nsis: ['/S', 'NSIS installers use a capital /S. Some also accept /D=path as the last argument.'],
    inno: ['/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', 'Inno Setup. /SP- skips the "This will install" prompt on older versions.'],
    msi: ['/qn /norestart', 'The Store runs MSI files through msiexec /i automatically. Add TRANSFORMS=file.mst or properties as needed.'],
    is: ['/s /v"/qn"', 'InstallShield wrapping an MSI. Pure InstallScript installers need a recorded response file (/r then /s /f1"setup.iss").'],
    squirrel: ['--silent', 'Squirrel installers install per user and need no administrator rights.'],
    bat: ['', 'Scripts run through cmd /c. Pass any arguments your script expects.'],
  };
  function renderCmd() {
    const [args, note] = SWITCHES[$('#itype').value];
    const file = $('#ifile').value.trim() || 'setup.exe';
    $('#icmd').textContent = $('#itype').value === 'msi' ? `msiexec /i "${file}" ${args}` : `${file} ${args}`.trim();
    $('#inote').textContent = note;
  }
  $('#itype').addEventListener('change', () => { const t = $('#itype').value; $('#ifile').value = t === 'msi' ? 'app.msi' : t === 'bat' ? 'install.cmd' : 'setup.exe'; renderCmd(); });
  $('#ifile').addEventListener('input', renderCmd);
  renderCmd();

  function filter() {
    const q = $('#q').value.trim();
    let test = (s) => s.toLowerCase().includes(q.toLowerCase());
    $('#rx-err').textContent = '';
    if ($('#rx').checked && q) {
      try { const re = new RegExp(q, 'i'); test = (s) => re.test(s.slice(0, 20000)); } catch (e) { $('#rx-err').textContent = `Invalid pattern: ${e.message}`; return; }
    }
    document.querySelectorAll('.article').forEach((a) => { a.hidden = q ? !test(a.textContent) : false; });
  }
  $('#q').addEventListener('input', filter);
  $('#rx').addEventListener('change', filter);

  function applyPrefs() {
    const theme = store.get('theme', 'light');
    const motion = store.get('motion', true);
    const lang = store.get('lang', 'en');
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = motion ? 'on' : 'off';
    $('#theme').setAttribute('aria-pressed', String(theme === 'dark'));
    $('#motion').setAttribute('aria-pressed', String(motion));
    $('#motion').textContent = motion ? 'Motion on' : 'Motion off';
    $('#lang').value = lang;
    document.documentElement.lang = lang === 'yue' ? 'zh-Hant-HK' : 'en';
    document.querySelectorAll('[data-en]').forEach((el) => {
      el.textContent = lang === 'yue' ? el.dataset.yue : lang === 'both' ? `${el.dataset.en} ${el.dataset.yue}` : el.dataset.en;
    });
  }
  $('#theme').addEventListener('click', () => { store.set('theme', store.get('theme', 'light') === 'dark' ? 'light' : 'dark'); applyPrefs(); });
  $('#motion').addEventListener('click', () => { store.set('motion', !store.get('motion', true)); applyPrefs(); });
  $('#lang').addEventListener('change', (e) => { store.set('lang', e.target.value); applyPrefs(); });
  applyPrefs();
})();
