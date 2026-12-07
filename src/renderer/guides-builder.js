'use strict';
// Info-button guides for the Builder's Publish form, the web store builder and the remaining Store
// controls (Update all, Clear history). Same shape as guides.js: [English, Cantonese] text and a
// playground that only ever works on sample values; nothing here calls the app or touches files.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  const press = (en, yue) => ({ try: ['Press the sample button.', '撳樣本按鈕。'], expect: [en, yue] });
  const sampleButton = (label, initial, after) => ({ kind: 'button', buttonText: label, initial, result: after });
  const text = (label, sample, result) => ({ kind: 'text', label, sample, result });
  const sw = (sample, result) => ({ kind: 'switch', sample, result });
  const trimmed = (v) => String(v).trim();

  // The same rules the Publish form applies, written out so the samples can show them.
  const PKG_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
  const REPO = /^[a-z0-9]+(?:[._-][a-z0-9]+)*\/[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
  const quoteArg = (a) => (/\s/.test(a) && !/^".*"$/.test(a) ? `"${a}"` : a);
  function switchText(style, name, value) {
    const n = trimmed(name); const v = trimmed(value);
    if (!n) return '';
    switch (style) {
      case 'slash': return v ? `/${n}=${quoteArg(v)}` : `/${n}`;
      case 'slashspace': return v ? `/${n} ${quoteArg(v)}` : `/${n}`;
      case 'dash': return v ? `-${n} ${quoteArg(v)}` : `-${n}`;
      case 'dashdash': return v ? `--${n.toLowerCase()}=${quoteArg(v)}` : `--${n.toLowerCase()}`;
      default: return `${n.toUpperCase()}=${quoteArg(v || '1')}`;
    }
  }
  function strength(pw) {
    let s = 0;
    if (pw.length >= 12) s += 1;
    if (pw.length >= 16) s += 1;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
    if (/\d/.test(pw)) s += 1;
    if (/[^A-Za-z0-9]/.test(pw)) s += 1;
    return Math.min(4, s);
  }
  const STRENGTH = [['very weak', '好弱'], ['weak', '弱'], ['fair', '一般'], ['good', '幾好'], ['strong', '強']];

  Object.assign(G, {
    // ---------- Store: installed tab and history ----------
    'update-all': {
      target: '#update-all', name: ['Update all', '全部更新'],
      what: ['Installs every waiting update on the Installed tab, one after another, through the install queue.', '將「已安裝」分頁所有等緊嘅更新，經安裝隊列逐個裝。'],
      steps: [['Open the Installed tab.', '打開「已安裝」分頁。'], ['Press Update all; each app joins the queue.', '撳「全部更新」；每個程式會加入隊列。'], ['Cancel any queued item from the queue bar.', '喺隊列欄可以取消任何一項。']],
      example: press('"3 updates queued" in the sample.', '樣本寫「排咗 3 個更新」。'),
      play: sampleButton(['Update all (sample)', '全部更新（樣本）'], ok('Sample: 7-Zip, VLC and Notepad++ have updates.', '樣本：7-Zip、VLC 同 Notepad++ 有更新。'), () => ok('3 updates queued (sample). Nothing was downloaded or installed.', '排咗 3 個更新（樣本）。冇下載亦冇安裝任何嘢。')),
    },
    'hist-clear': {
      target: '#hist-clear', name: ['Clear history', '清除記錄'],
      what: ['Empties the list of past installs shown in the Store. Installed apps and the catalog stay as they are.', '清空商店顯示嘅過往安裝記錄。已裝程式同目錄唔變。'],
      steps: [['Press Clear history.', '撳「清除記錄」。'], ['Confirm in the confirmation panel.', '喺確認面板確認。']],
      example: press('"History empty" in the sample.', '樣本寫「記錄清空咗」。'),
      play: sampleButton(['Clear history (sample)', '清除記錄（樣本）'], ok('Sample history: 4 installs.', '樣本記錄：4 次安裝。'), () => ok('Sample history empty. The real history is untouched.', '樣本記錄清空咗。真記錄冇改。')),
    },

    // ---------- Builder: installer folder ----------
    'b-folder': {
      target: '#b-folder', name: ['Installer folder', '安裝程式資料夾'],
      what: ['The folder that holds the installer and everything it needs. The whole folder is encrypted and uploaded as one package.', '放住安裝程式同佢所需嘅一切嘅資料夾。成個資料夾會加密，當一個套件上載。'],
      steps: [['Drop a folder here, type its full path, or press Browse.', '拖個資料夾入嚟、打完整路徑，或者撳「瀏覽」。'], ['Check the file count and runnable files below.', '睇下面嘅檔案數目同可執行檔案。']],
      example: { try: ['Type "Installers\\7zip" without a drive.', '打「Installers\\7zip」，唔加磁碟機。'], expect: ['A note that a full path is needed.', '提你要完整路徑。'] },
      play: text(['Sample folder path', '樣本資料夾路徑'], 'D:\\Installers\\7-Zip', (v) => (/^([a-z]:\\|\\\\)/i.test(trimmed(v)) ? ok(`Full path: ${trimmed(v)} would be scanned (sample: nothing is read).`, `完整路徑：會掃描 ${trimmed(v)}（樣本：唔會讀任何嘢）。`) : bad('Use a full path such as D:\\Installers\\7-Zip.', '用完整路徑，例如 D:\\Installers\\7-Zip。'))),
    },
    'b-browse': {
      target: '#b-browse', name: ['Browse for the installer folder', '瀏覽安裝程式資料夾'],
      what: ['Opens the Windows folder picker and fills in the installer folder path.', '打開 Windows 資料夾選擇器，填好安裝程式資料夾路徑。'],
      steps: [['Press Browse.', '撳「瀏覽」。'], ['Pick the folder and press Select folder.', '揀資料夾再撳「選擇資料夾」。']],
      example: press('A sample path appears in the result.', '結果會出一個樣本路徑。'),
      play: sampleButton(['Browse (sample)', '瀏覽（樣本）'], ok('Sample: no folder chosen yet.', '樣本：未揀資料夾。'), () => ok('Sample choice: D:\\Installers\\Notepad++. No picker opened.', '樣本選擇：D:\\Installers\\Notepad++。冇打開選擇器。')),
    },

    // ---------- Builder: what runs ----------
    'vb-pick': {
      target: '#vb-pick', name: ['Choose another file', '揀第二個檔案'],
      what: ['Picks a runnable file that is not in the suggested list, such as a script deeper in the folder.', '揀一個建議清單以外嘅可執行檔案，例如資料夾深層嘅腳本。'],
      steps: [['Press Choose another file.', '撳「揀第二個檔案」。'], ['Pick a file inside the installer folder.', '喺安裝程式資料夾入面揀檔案。'], ['Its name fills Command to run.', '佢個名會填入「要執行嘅指令」。']],
      example: press('A sample file name becomes the command.', '樣本檔名會變成指令。'),
      play: sampleButton(['Choose another file (sample)', '揀第二個檔案（樣本）'], ok('Sample command: setup.exe', '樣本指令：setup.exe'), () => ok('Sample command: tools\\install-silent.cmd. No picker opened.', '樣本指令：tools\\install-silent.cmd。冇打開選擇器。')),
    },
    'b-command': {
      target: '#b-command', name: ['Command to run', '要執行嘅指令'],
      what: ['The file the Store starts after decrypting the package, written relative to the installer folder.', '商店解密套件之後啟動嘅檔案，路徑係相對於安裝程式資料夾。'],
      steps: [['Pick a suggested file above, or type a relative path.', '喺上面揀建議檔案，或者打相對路徑。'], ['Add its silent arguments below.', '喺下面加靜默參數。']],
      example: { try: ['Type "C:\\setup.exe".', '打「C:\\setup.exe」。'], expect: ['A note that the path must be inside the folder.', '提你路徑要喺資料夾入面。'] },
      play: text(['Sample command', '樣本指令'], 'npp.8.7.4.Installer.x64.exe', (v) => {
        const s = trimmed(v);
        if (!s) return bad('A command is needed.', '要有指令。');
        if (/^[a-z]:\\|^\\\\|\.\.\\/i.test(s)) return bad('Use a path inside the installer folder, not a full or parent path.', '用資料夾入面嘅路徑，唔好用完整或者上層路徑。');
        return /\.(exe|msi|cmd|bat|ps1)$/i.test(s) ? ok(`Runs ${s} after decrypting (sample).`, `解密之後執行 ${s}（樣本）。`) : bad('Use a runnable file: .exe, .msi, .cmd, .bat or .ps1.', '用可執行檔案：.exe、.msi、.cmd、.bat 或 .ps1。');
      }),
    },

    // ---------- Builder: vendor switch ----------
    'vx-style': {
      target: '#vx-style', name: ['Switch style', '開關格式'],
      what: ['How this installer writes its switches: with a slash, a dash, two dashes or NAME=value. Check the vendor\'s documentation.', '呢個安裝程式點樣寫開關：斜線、單破折號、雙破折號，或者 NAME=value。睇廠商文件。'],
      steps: [['Pick the style the vendor documents.', '揀廠商文件講嘅格式。'], ['Type the name and value; the preview shows the result.', '打名同值；預覽會顯示結果。']],
      example: { try: ['Pick -Name value.', '揀 -Name value。'], expect: ['"-NoPrereqs 1".', '「-NoPrereqs 1」。'] },
      play: { kind: 'select', sample: 'slash', options: [['slash', ['/Name or /Name=value', '/Name 或 /Name=value']], ['slashspace', ['/Name value', '/Name value']], ['dash', ['-Name value', '-Name value']], ['dashdash', ['--name=value', '--name=value']], ['property', ['NAME=value', 'NAME=value']]],
        result: (v) => { const t = switchText(v, 'NoPrereqs', '1'); return ok(`Sample switch: ${t}`, `樣本開關：${t}`); } },
    },
    'vx-name': {
      target: '#vx-name', name: ['Switch name', '開關名稱'],
      what: ['The switch name exactly as the vendor documents it, without the slash or dashes.', '跟足廠商文件寫嘅開關名，唔使加斜線或者破折號。'],
      steps: [['Type the name, for example NoPrereqs.', '打名，例如 NoPrereqs。'], ['Press Add switch.', '撳「加開關」。']],
      example: { try: ['Type "/NoPrereqs" with the slash.', '連斜線打「/NoPrereqs」。'], expect: ['A note to drop the slash.', '提你刪走斜線。'] },
      play: text(['Sample name', '樣本名稱'], 'NoPrereqs', (v) => {
        const s = trimmed(v);
        if (!s) return bad('A name is needed.', '要有名。');
        if (/^[/-]/.test(s)) return bad('Leave out the slash or dash; the style adds it.', '唔好加斜線或者破折號；格式會幫你加。');
        return /\s/.test(s) ? bad('A switch name has no spaces.', '開關名唔可以有空格。') : ok(`Switch: ${switchText('slash', s, '')}`, `開關：${switchText('slash', s, '')}`);
      }),
    },
    'vx-value': {
      target: '#vx-value', name: ['Switch value', '開關值'],
      what: ['An optional value for the switch, such as a folder. Values with spaces are quoted for you.', '開關可選嘅值，例如一個資料夾。有空格嘅值會自動加引號。'],
      steps: [['Type the value, or use Folder or File.', '打值，或者用「資料夾」或「檔案」。'], ['Check the preview, then Add switch.', '睇預覽，再撳「加開關」。']],
      example: { try: ['Type "C:\\Program Files\\App".', '打「C:\\Program Files\\App」。'], expect: ['"/D="C:\\Program Files\\App"" with quotes.', '加咗引號嘅「/D="C:\\Program Files\\App"」。'] },
      play: text(['Sample value for /D', '/D 嘅樣本值'], 'C:\\Program Files\\App', (v) => { const t = switchText('slash', 'D', v); return ok(`Sample switch: ${t}`, `樣本開關：${t}`); }),
    },
    'vx-value-folder': {
      target: '#vx-value-folder', name: ['Choose a folder for the value', '揀資料夾做值'],
      what: ['Opens the Windows folder picker and puts the chosen folder into the switch value.', '打開 Windows 資料夾選擇器，將揀咗嘅資料夾放入開關值。'],
      steps: [['Press Folder.', '撳「資料夾」。'], ['Pick the folder; its path fills Value.', '揀資料夾；路徑會填入「值」。']],
      example: press('A sample folder fills the value.', '樣本資料夾會填入值。'),
      play: sampleButton(['Folder (sample)', '資料夾（樣本）'], ok('Sample value: empty.', '樣本值：空白。'), () => ok('Sample value: D:\\Apps\\Tools. No picker opened.', '樣本值：D:\\Apps\\Tools。冇打開選擇器。')),
    },
    'vx-value-file': {
      target: '#vx-value-file', name: ['Choose a file for the value', '揀檔案做值'],
      what: ['Opens the Windows file picker and puts the chosen file, such as a settings file, into the switch value.', '打開 Windows 檔案選擇器，將揀咗嘅檔案（例如設定檔）放入開關值。'],
      steps: [['Press File.', '撳「檔案」。'], ['Pick the file; its path fills Value.', '揀檔案；路徑會填入「值」。']],
      example: press('A sample file fills the value.', '樣本檔案會填入值。'),
      play: sampleButton(['File (sample)', '檔案（樣本）'], ok('Sample value: empty.', '樣本值：空白。'), () => ok('Sample value: setup.ini. No picker opened.', '樣本值：setup.ini。冇打開選擇器。')),
    },
    'vx-add': {
      target: '#vx-add', name: ['Add switch', '加開關'],
      what: ['Adds the previewed vendor switch to the arguments list below.', '將預覽中嘅廠商開關加入下面嘅參數清單。'],
      steps: [['Fill in style, name and value.', '填好格式、名同值。'], ['Press Add switch; it appears as a chip in Arguments.', '撳「加開關」；佢會以小標籤出現喺「參數」。']],
      example: press('The sample arguments gain "/NoPrereqs".', '樣本參數會多咗「/NoPrereqs」。'),
      play: sampleButton(['Add switch (sample)', '加開關（樣本）'], ok('Sample arguments: /S', '樣本參數：/S'), () => ok('Sample arguments: /S /NoPrereqs', '樣本參數：/S /NoPrereqs')),
    },

    // ---------- Builder: arguments ----------
    'vb-astext': {
      target: '#vb-astext', name: ['Edit arguments as text', '用文字改參數'],
      what: ['Switches the arguments between chips and one text line, for pasting a whole command line at once.', '喺小標籤同一行文字之間切換參數，方便一次過貼成條指令。'],
      steps: [['Press Edit as text.', '撳「用文字改」。'], ['Edit the line; press it again to go back to chips.', '改嗰行；再撳一次就返去小標籤。']],
      example: { try: ['Turn the sample switch on.', '開咗樣本開關。'], expect: ['The chips shown as one line.', '小標籤變成一行字。'] },
      play: sw(false, (on) => (on ? ok('As text: /S /NoPrereqs /D="C:\\Program Files\\App"', '文字：/S /NoPrereqs /D="C:\\Program Files\\App"') : ok('As chips: [/S] [/NoPrereqs] [/D="C:\\Program Files\\App"]', '小標籤：[/S] [/NoPrereqs] [/D="C:\\Program Files\\App"]'))),
    },
    'vb-add': {
      target: '#vb-add', name: ['Add an argument', '加參數'],
      what: ['Types one argument to add as a chip. Press Enter or Add; spaces inside a value are quoted for you.', '打一個參數加做小標籤。撳 Enter 或者「加」；值入面有空格會自動加引號。'],
      steps: [['Type the argument, for example /norestart.', '打參數，例如 /norestart。'], ['Press Enter.', '撳 Enter。']],
      example: { try: ['Type "/LOG=C:\\my logs\\a.txt".', '打「/LOG=C:\\my logs\\a.txt」。'], expect: ['It is added with quotes around the value.', '加咗之後個值有引號。'] },
      play: text(['Sample argument', '樣本參數'], '/norestart', (v) => {
        const s = trimmed(v);
        if (!s) return bad('Type an argument first.', '先打一個參數。');
        const m = s.match(/^([^=]+=)(.*)$/);
        const out = m && /\s/.test(m[2]) && !/^".*"$/.test(m[2]) ? `${m[1]}"${m[2]}"` : s;
        return ok(`Chip added: ${out}`, `加咗小標籤：${out}`);
      }),
    },
    'vb-add-btn': {
      target: '#vb-add-btn', name: ['Add the argument', '加入參數'],
      what: ['Adds what is typed in the argument box as a chip, the same as pressing Enter there.', '將參數格入面打咗嘅嘢加做小標籤，同喺嗰度撳 Enter 一樣。'],
      steps: [['Type an argument in the box beside it.', '喺隔籬個格打參數。'], ['Press Add.', '撳「加」。']],
      example: press('The sample arguments gain "/norestart".', '樣本參數會多咗「/norestart」。'),
      play: sampleButton(['Add (sample)', '加（樣本）'], ok('Sample arguments: /S', '樣本參數：/S'), () => ok('Sample arguments: /S /norestart', '樣本參數：/S /norestart')),
    },
    'b-args': {
      target: '#b-args', name: ['Arguments as text', '文字參數'],
      what: ['The whole argument line as plain text, shown while Edit as text is on. It is split back into chips when you switch back.', '成行參數嘅純文字，開咗「用文字改」先會見到。轉返去嗰陣會再拆返做小標籤。'],
      steps: [['Turn on Edit as text.', '開「用文字改」。'], ['Paste or edit the line.', '貼或者改嗰行。']],
      example: { try: ['Type a line with an open quote.', '打一行冇閂引號嘅字。'], expect: ['A note that a quote is not closed.', '提你有引號冇閂。'] },
      play: text(['Sample argument line', '樣本參數行'], '/S /D="C:\\Program Files\\App"', (v) => {
        const s = String(v);
        if ((s.match(/"/g) || []).length % 2) return bad('A quote is not closed.', '有個引號冇閂。');
        const parts = s.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
        return ok(`${parts.length} chip(s): ${parts.join(' · ') || 'none'}`, `${parts.length} 個小標籤：${parts.join(' · ') || '冇'}`);
      }),
    },

    'vb-presets': {
      target: '#vb-presets', name: ['Argument presets', '預設參數'],
      what: ['Fills the arguments with the usual silent switches for a common installer type: NSIS, Inno Setup, MSI, InstallShield, WiX or --silent.', '用常見安裝程式類型嘅靜默開關填參數：NSIS、Inno Setup、MSI、InstallShield、WiX 或者 --silent。'],
      steps: [['Press the preset for your installer type.', '撳你安裝程式類型嘅預設。'], ['Test before publishing to confirm it installs silently.', '發佈前測試，確認佢靜默安裝。']],
      example: { try: ['Pick Inno Setup.', '揀 Inno Setup。'], expect: ['"/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-".', '「/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-」。'] },
      play: { kind: 'select', sample: 'nsis', options: [['nsis', ['NSIS /S', 'NSIS /S']], ['inno', ['Inno Setup', 'Inno Setup']], ['msi', ['MSI /qn', 'MSI /qn']], ['is', ['InstallShield', 'InstallShield']], ['wix', ['WiX /quiet', 'WiX /quiet']], ['silent', ['--silent', '--silent']]],
        result: (v) => { const a = { nsis: '/S', inno: '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-', msi: '/qn /norestart', is: '/s /v"/qn /norestart"', wix: '/quiet /norestart', silent: '--silent' }[v]; return ok(`Sample arguments: ${a}`, `樣本參數：${a}`); } },
    },

    // ---------- Builder: install behaviour ----------
    'b-admin': {
      target: 'label.check:has(> #b-admin)', covers: ['b-admin'], name: ['Requires administrator', '需要管理員權限'],
      what: ['Marks the package as needing administrator rights. The Store warns before installing, and Windows asks for consent.', '標記呢個套件需要管理員權限。商店安裝前會提你，Windows 會問你同唔同意。'],
      steps: [['Tick it if the installer writes to Program Files or the registry for all users.', '安裝程式寫 Program Files 或者全部用戶嘅登錄就剔。'], ['The Store shows an Admin tag on the app.', '商店會喺程式上面顯示「管理員」標籤。']],
      example: { try: ['Turn the sample on.', '開樣本。'], expect: ['"Windows will ask for your consent".', '「Windows 會問你同唔同意」。'] },
      play: sw(true, (on) => (on ? ok('Installing shows: Requires administrator: Windows will ask for your consent.', '安裝時顯示：需要管理員權限，Windows 會問你同唔同意。') : ok('Installs without asking for administrator rights.', '安裝唔會要管理員權限。'))),
    },
    'b-nolaunch': {
      target: 'label.check:has(> #b-nolaunch)', covers: ['b-nolaunch'], name: ['Install only', '淨係安裝'],
      what: ['Closes anything the installer starts when it finishes, such as the app opening itself after setup.', '安裝完之後，關閉安裝程式開咗嘅嘢，例如裝完自己彈出嚟嘅程式。'],
      steps: [['Tick it if the installer opens the app at the end.', '安裝程式最後會開程式就剔。'], ['Test before publishing to see what gets closed.', '發佈前測試，睇下會關咩。']],
      example: { try: ['Turn the sample on.', '開樣本。'], expect: ['"notepad++.exe closed after install".', '「裝完關咗 notepad++.exe」。'] },
      play: sw(false, (on) => (on ? ok('Sample: notepad++.exe started by the installer, closed after install.', '樣本：安裝程式開咗 notepad++.exe，裝完關咗。') : ok('Sample: notepad++.exe stays open after install.', '樣本：裝完 notepad++.exe 仍然開住。'))),
    },
    'b-codes': {
      target: '#b-codes', name: ['Success exit codes', '成功結束碼'],
      what: ['The exit codes that count as a successful install, separated by spaces. 3010 means success with a restart needed.', '算係安裝成功嘅結束碼，用空格分隔。3010 即係成功但要重新開機。'],
      steps: [['Keep 0 3010 unless the vendor documents others.', '除非廠商有寫其他，否則保留 0 3010。'], ['Test before publishing to see the real code.', '發佈前測試睇真嘅結束碼。']],
      example: { try: ['Type "0 3010 abc".', '打「0 3010 abc」。'], expect: ['A note that "abc" is not a number.', '提你「abc」唔係數字。'] },
      play: text(['Sample exit codes', '樣本結束碼'], '0 3010', (v) => {
        const parts = trimmed(v).split(/[\s,]+/).filter(Boolean);
        if (!parts.length) return bad('List at least one code, usually 0.', '最少寫一個碼，通常係 0。');
        const badOne = parts.find((p) => !/^-?\d+$/.test(p));
        return badOne ? bad(`"${badOne}" is not a whole number.`, `「${badOne}」唔係整數。`) : ok(`Exit codes ${parts.join(', ')} count as success.`, `結束碼 ${parts.join('、')} 算成功。`);
      }),
    },
    'vb-test': {
      target: '#vb-test', name: ['Test on this computer', '喺呢部電腦測試'],
      what: ['Runs the installer with these arguments on this computer before publishing, and shows its output and exit code.', '發佈前用呢啲參數喺呢部電腦行安裝程式，顯示輸出同結束碼。'],
      steps: [['Press Test on this computer and confirm.', '撳「喺呢部電腦測試」再確認。'], ['Watch the output; the result says whether the exit code counts as success.', '睇輸出；結果會講結束碼算唔算成功。']],
      example: press('A sample result with its exit code.', '樣本結果連結束碼。'),
      play: sampleButton(['Test (sample)', '測試（樣本）'], ok('Sample: not tested yet.', '樣本：未測試。'), () => ok('Sample result: exit code 0, success, took 12 s. Nothing ran.', '樣本結果：結束碼 0，成功，用咗 12 秒。冇執行任何嘢。')),
    },
    'vb-stop': {
      target: '#vb-stop', name: ['Stop the test', '停止測試'],
      what: ['Stops a running test install. The installer process and anything it started are closed.', '停止進行中嘅測試安裝。安裝程式同佢開咗嘅嘢會關閉。'],
      steps: [['While a test runs, press Stop.', '測試進行中，撳「停止」。'], ['The result says the test was stopped.', '結果會講測試停咗。']],
      example: press('"Stopped" in the sample.', '樣本寫「停咗」。'),
      play: sampleButton(['Stop (sample)', '停止（樣本）'], ok('Sample test running for 8 s.', '樣本測試行咗 8 秒。'), () => ok('Sample test stopped after 8 s. Nothing was running.', '樣本測試 8 秒後停咗。本身冇嘢行緊。')),
    },

    // ---------- Builder: package details ----------
    'b-name': {
      target: '#b-name', name: ['Package name', '套件名稱'],
      what: ['The name shown in the Store, such as Notepad++.', '喺商店顯示嘅名，例如 Notepad++。'],
      steps: [['Type the app name.', '打程式名。'], ['The package ID below is suggested from it.', '下面嘅套件 ID 會跟住建議。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"A name is needed".', '「要有名」。'] },
      play: text(['Sample name', '樣本名稱'], 'Notepad++', (v) => (trimmed(v) ? ok(`Shown in the Store as "${trimmed(v)}".`, `商店會顯示「${trimmed(v)}」。`) : bad('A name is needed.', '要有名。'))),
    },
    'b-id': {
      target: '#b-id', name: ['Package ID', '套件 ID'],
      what: ['A short unique ID for the package: lower-case letters, digits, dots, dashes and underscores, up to 64 characters.', '套件嘅短獨有 ID：細楷字母、數字、點、破折號同底線，最多 64 個字。'],
      steps: [['Keep the suggested ID or type one.', '用建議嘅 ID 或者自己打。'], ['Use the same ID for every new version of this app.', '同一個程式每個新版本都用同一個 ID。']],
      example: { try: ['Type "Notepad Plus".', '打「Notepad Plus」。'], expect: ['A note about capitals and spaces.', '提你唔可以有大楷同空格。'] },
      play: text(['Sample ID', '樣本 ID'], 'notepad-plus-plus', (v) => (PKG_ID.test(trimmed(v)) ? ok('Valid package ID.', '套件 ID 可以。') : bad('Use lower-case letters, digits, dots, dashes or underscores, starting with a letter or digit.', '用細楷字母、數字、點、破折號或者底線，開頭要係字母或者數字。'))),
    },
    'b-version': {
      target: '#b-version', name: ['Version', '版本'],
      what: ['The version of this package, such as 8.7.4. The Store compares it with the installed version to offer updates.', '呢個套件嘅版本，例如 8.7.4。商店會同已裝版本比較嚟提供更新。'],
      steps: [['Type the version the vendor gives.', '打廠商寫嘅版本。'], ['A newer version than installed shows as an update.', '比已裝新嘅版本會顯示為更新。']],
      example: { try: ['Type "8.7.1" (installed: 8.7.1).', '打「8.7.1」（已裝：8.7.1）。'], expect: ['"Same as installed: no update".', '「同已裝一樣：冇更新」。'] },
      play: text(['Sample version (installed: 8.7.1)', '樣本版本（已裝：8.7.1）'], '8.7.4', (v) => {
        const s = trimmed(v);
        if (!/^\d+(\.\d+)*([-+][\w.]+)?$/.test(s)) return bad('Use numbers separated by dots, such as 8.7.4.', '用點分隔嘅數字，例如 8.7.4。');
        const a = s.split(/[-+]/)[0].split('.').map(Number); const b = [8, 7, 1];
        let cmp = 0; for (let i = 0; i < Math.max(a.length, b.length) && !cmp; i += 1) cmp = Math.sign((a[i] || 0) - (b[i] || 0));
        return cmp > 0 ? ok(`Newer than 8.7.1: shown as an update.`, '比 8.7.1 新：會顯示為更新。') : cmp === 0 ? ok('Same as installed: no update.', '同已裝一樣：冇更新。') : ok('Older than installed: not offered as an update.', '比已裝舊：唔會當更新。');
      }),
    },
    'b-publisher': {
      target: '#b-publisher', name: ['Publisher', '發行商'],
      what: ['Who makes the app, shown under its name in the Store. Optional.', '邊個整呢個程式，喺商店名下面顯示。可以唔填。'],
      steps: [['Type the vendor name.', '打廠商名。'], ['Leave it empty if unknown.', '唔知就留空。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"No publisher shown".', '「唔顯示發行商」。'] },
      play: text(['Sample publisher', '樣本發行商'], 'Don Ho', (v) => (trimmed(v) ? ok(`Shown as "Notepad++ · ${trimmed(v)}".`, `會顯示「Notepad++ · ${trimmed(v)}」。`) : ok('No publisher shown.', '唔顯示發行商。'))),
    },
    'b-desc': {
      target: '#b-desc', name: ['Description', '描述'],
      what: ['A short description shown in the app details. Keep it to a sentence or two.', '喺程式詳情顯示嘅簡短描述。一兩句就夠。'],
      steps: [['Describe what the app does.', '講下個程式做咩。'], ['Check it in the Store details after publishing.', '發佈之後喺商店詳情睇下。']],
      example: { try: ['Type a very long paragraph.', '打一段好長嘅字。'], expect: ['A note when it passes 300 characters.', '超過 300 字會提你。'] },
      play: { kind: 'textarea', label: ['Sample description', '樣本描述'], sample: 'Source code editor.',
        result: (v) => { const n = String(v).length; return n > 300 ? bad(`${n} characters: shorten it to 300 or fewer.`, `${n} 個字：減到 300 或以下。`) : ok(`${n} characters: fine.`, `${n} 個字：可以。`); } },
    },

    // ---------- Builder: where it goes ----------
    'b-registry': {
      target: '#b-registry', name: ['Publish registry', '發佈登記處'],
      what: ['The registry host the package is uploaded to, such as docker.io. Only the host name.', '套件上載去嘅登記處主機，例如 docker.io。淨係主機名。'],
      steps: [['Type the registry host.', '打登記處主機。'], ['Fill in the repository and write access below.', '再填下面嘅儲存庫同寫入權限。']],
      example: { try: ['Type "docker.io/library".', '打「docker.io/library」。'], expect: ['A note to use the host only.', '提你淨係用主機名。'] },
      play: text(['Sample registry', '樣本登記處'], 'docker.io', (v) => (/^[a-z0-9.-]+(:\d+)?$/i.test(trimmed(v)) ? ok(`Uploads to ${trimmed(v)} (sample).`, `上載去 ${trimmed(v)}（樣本）。`) : bad('Use the host only, for example docker.io.', '淨係用主機名，例如 docker.io。'))),
    },
    'b-repo': {
      target: '#b-repo', name: ['Publish repository', '發佈儲存庫'],
      what: ['The repository that holds the catalog and its packages, owner/name in lower case. Browse lists the ones you can see.', '放目錄同套件嘅儲存庫，細楷 擁有者/名稱。「瀏覽」會列出你睇到嘅。'],
      steps: [['Type owner/name, or press Browse.', '打 擁有者/名稱，或者撳「瀏覽」。'], ['Use the same repository as the Store reads.', '用同商店讀嘅一樣嘅儲存庫。']],
      example: { try: ['Type "YourName/Catalog".', '打「YourName/Catalog」。'], expect: ['A note to use lower case.', '提你用細楷。'] },
      play: text(['Sample repository', '樣本儲存庫'], 'yourname/catalog', (v) => (REPO.test(trimmed(v)) ? ok('Valid repository.', '儲存庫可以。') : bad('Use owner/name in lower case.', '用細楷 擁有者/名稱。'))),
    },
    'b-user': {
      target: '#b-user', name: ['Publish username', '發佈用戶名'],
      what: ['The registry account that may write to the repository.', '可以寫入儲存庫嘅登記處帳戶。'],
      steps: [['Type the account name.', '打帳戶名。'], ['Add a token with write access below.', '喺下面加有寫入權限嘅權杖。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"A username is needed to publish".', '「發佈要有用戶名」。'] },
      play: text(['Sample username', '樣本用戶名'], 'example', (v) => (trimmed(v) ? ok(`Publishes as ${trimmed(v)} (sample).`, `用 ${trimmed(v)} 發佈（樣本）。`) : bad('A username is needed to publish.', '發佈要有用戶名。'))),
    },
    'b-token': {
      target: '#b-token', name: ['Write access token', '寫入權杖'],
      what: ['A token with read and write access for the account above. It is used for this upload and never shown again.', '上面帳戶有讀寫權限嘅權杖。只用嚟今次上載，唔會再顯示。'],
      steps: [['Create a read and write token in your registry account.', '喺登記處帳戶整一個讀寫權杖。'], ['Paste it here.', '貼喺呢度。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"The saved sign-in is used instead".', '「會改用已儲存嘅登入」。'] },
      play: text(['Sample token (never use a real one here)', '樣本權杖（唔好用真嘅）'], 'sample-token-123', (v) => (String(v) ? ok('A sample token is filled in; only this upload would use it.', '填咗樣本權杖；只會用嚟今次上載。') : ok('Empty: the saved sign-in is used instead, if there is one.', '空白：如果有，會改用已儲存嘅登入。'))),
    },
    'b-remember-token': {
      target: 'label.check:has(> #b-remember-token)', covers: ['b-remember-token'], name: ['Remember the access token', '記住存取權杖'],
      what: ['Keeps the write token in Windows protected storage on this computer, so the next publish does not ask again.', '將寫入權杖存喺呢部電腦嘅 Windows 受保護儲存，下次發佈唔使再問。'],
      steps: [['Tick it to remember the token.', '剔咗就會記住權杖。'], ['Forget it later in Settings, Saved secrets.', '之後可以喺設定「已儲存嘅密碼」忘記佢。']],
      example: { try: ['Turn the sample on.', '開樣本。'], expect: ['"Stored encrypted on this computer".', '「加密存喺呢部電腦」。'] },
      play: sw(false, (on) => (on ? ok('The token would be stored encrypted on this computer only.', '權杖會加密，只存喺呢部電腦。') : ok('The token is used for this upload and then forgotten.', '權杖只用嚟今次上載，之後就唔記。'))),
    },
    'b-password': {
      target: '#b-password', name: ['Catalog password', '目錄密碼'],
      what: ['The password that encrypts the catalog and every package. At least 8 characters; longer is stronger. Nobody can recover it for you.', '加密目錄同所有套件嘅密碼。最少 8 個字；越長越強。冇人可以幫你搵返。'],
      steps: [['Type the catalog password.', '打目錄密碼。'], ['Check the strength meter below it.', '睇下面嘅強度計。']],
      example: { try: ['Type "short".', '打「short」。'], expect: ['"Too short: at least 8 characters".', '「太短：最少 8 個字」。'] },
      play: text(['Sample password (never use a real one here)', '樣本密碼（唔好用真嘅）'], 'Correct horse 42!', (v) => {
        const s = String(v);
        if (s.length < 8) return bad('Too short: at least 8 characters.', '太短：最少 8 個字。');
        const n = strength(s);
        return ok(`Strength: ${STRENGTH[n][0]} (${n} of 4).`, `強度：${STRENGTH[n][1]}（4 分之 ${n}）。`);
      }),
    },
    'b-publish': {
      target: '#b-publish', name: ['Encrypt and publish', '加密並發佈'],
      what: ['Encrypts the installer folder, uploads it and adds it to the encrypted catalog, showing each stage as it goes.', '加密安裝程式資料夾，上載，再加入加密目錄，逐個階段顯示進度。'],
      steps: [['Fill in every required field above.', '填好上面所有必填欄。'], ['Press Encrypt and publish.', '撳「加密並發佈」。'], ['Watch the stages; the app appears in the Store when done.', '睇住各階段；完成後程式會出現喺商店。']],
      example: press('The sample stages finish one by one.', '樣本階段逐個完成。'),
      play: sampleButton(['Publish (sample)', '發佈（樣本）'], ok('Sample: ready to publish.', '樣本：準備好發佈。'), () => ok('Sample stages: pack ✓ encrypt ✓ upload ✓ catalog ✓. Nothing was uploaded.', '樣本階段：打包 ✓ 加密 ✓ 上載 ✓ 目錄 ✓。冇上載任何嘢。')),
    },

    // ---------- Builder: web store ----------
    'wsb-templates': {
      target: '#wsb-templates', name: ['Start from a template', '用範本開始'],
      what: ['Replaces the web store design with a ready-made template: Storefront, Minimal or Showcase. Undo brings the old design back.', '用現成範本取代網上商店設計：店面、簡約或者展示。「復原」可以攞返舊設計。'],
      steps: [['Press a template.', '撳一個範本。'], ['Adjust its blocks; use Undo to go back.', '調整佢嘅區塊；要返轉頭就撳「復原」。']],
      example: { try: ['Pick Minimal.', '揀「簡約」。'], expect: ['"2 blocks: header, app list".', '「2 個區塊：標題、程式清單」。'] },
      play: { kind: 'select', sample: 'storefront', options: [['storefront', ['Storefront', '店面']], ['minimal', ['Minimal', '簡約']], ['showcase', ['Showcase', '展示']]],
        result: (v) => (v === 'minimal' ? ok('Sample design: 2 blocks: header, app list.', '樣本設計：2 個區塊：標題、程式清單。') : v === 'showcase' ? ok('Sample design: 5 blocks: hero, featured apps, gallery, app list, footer.', '樣本設計：5 個區塊：主圖、精選程式、圖庫、程式清單、頁尾。') : ok('Sample design: 4 blocks: header, search, app list, footer.', '樣本設計：4 個區塊：標題、搜尋、程式清單、頁尾。')) },
    },
    'wsb-undo': {
      target: '#wsb-undo', name: ['Undo', '復原'],
      what: ['Takes back the last change to the web store design. Ctrl+Z does the same.', '取消網上商店設計嘅最後一個改動。Ctrl+Z 一樣。'],
      steps: [['Make a change.', '改一樣嘢。'], ['Press Undo or Ctrl+Z.', '撳「復原」或者 Ctrl+Z。']],
      example: press('The sample block count goes back.', '樣本區塊數目會變返。'),
      play: sampleButton(['Undo (sample)', '復原（樣本）'], ok('Sample design: 5 blocks after adding a gallery.', '樣本設計：加咗圖庫之後有 5 個區塊。'), () => ok('Sample design: back to 4 blocks.', '樣本設計：變返 4 個區塊。')),
    },
    'wsb-redo': {
      target: '#wsb-redo', name: ['Redo', '重做'],
      what: ['Brings back a change you undid. Ctrl+Y does the same.', '攞返你取消咗嘅改動。Ctrl+Y 一樣。'],
      steps: [['Undo a change.', '取消一個改動。'], ['Press Redo or Ctrl+Y.', '撳「重做」或者 Ctrl+Y。']],
      example: press('The sample block comes back.', '樣本區塊會返嚟。'),
      play: sampleButton(['Redo (sample)', '重做（樣本）'], ok('Sample design: 4 blocks after undo.', '樣本設計：復原之後有 4 個區塊。'), () => ok('Sample design: the gallery is back, 5 blocks.', '樣本設計：圖庫返咗嚟，5 個區塊。')),
    },
    'wsb-widths': {
      target: '#wsb-widths', name: ['Preview width', '預覽闊度'],
      what: ['Shows the live preview at desktop, tablet or phone width, so you can check how the web store wraps.', '用桌面、平板或者手機闊度顯示即時預覽，睇下網上商店點樣排。'],
      steps: [['Press Desktop, Tablet or Phone.', '撳「桌面」、「平板」或者「手機」。'], ['Check the preview; the design itself does not change.', '睇預覽；設計本身唔變。']],
      example: { try: ['Pick Phone.', '揀「手機」。'], expect: ['"390 px: one column".', '「390 像素：一欄」。'] },
      play: { kind: 'select', sample: '100%', options: [['100%', ['Desktop', '桌面']], ['820px', ['Tablet', '平板']], ['390px', ['Phone', '手機']]],
        result: (v) => (v === '390px' ? ok('390 px: one column of apps.', '390 像素：一欄程式。') : v === '820px' ? ok('820 px: two columns of apps.', '820 像素：兩欄程式。') : ok('Full width: up to four columns of apps.', '全闊：最多四欄程式。')) },
    },
    'wsb-import': {
      target: '#wsb-import', name: ['Import design', '匯入設計'],
      what: ['Loads a web store design from a JSON file exported earlier. It replaces the current design; Undo brings it back.', '由之前匯出嘅 JSON 檔載入網上商店設計。會取代而家嘅設計；「復原」可以攞返。'],
      steps: [['Press Import design.', '撳「匯入設計」。'], ['Pick a design JSON file.', '揀一個設計 JSON 檔。']],
      example: press('A sample import result.', '樣本匯入結果。'),
      play: sampleButton(['Import (sample)', '匯入（樣本）'], ok('Sample design: 4 blocks.', '樣本設計：4 個區塊。'), () => ok('Sample import: "Spring store", 2 pages, 7 blocks. No file was read.', '樣本匯入：「春季商店」，2 頁，7 個區塊。冇讀任何檔案。')),
    },
    'wsb-export': {
      target: '#wsb-export', name: ['Export design', '匯出設計'],
      what: ['Saves the web store design as a JSON file, to keep a copy or move it to another computer.', '將網上商店設計存做 JSON 檔，留個副本或者搬去另一部電腦。'],
      steps: [['Press Export design.', '撳「匯出設計」。'], ['Choose where to save the file.', '揀檔案存去邊。']],
      example: press('A sample file name.', '樣本檔名。'),
      play: sampleButton(['Export (sample)', '匯出（樣本）'], ok('Sample design: 2 pages.', '樣本設計：2 頁。'), () => ok('Sample: web-store-design.json, 2 pages (nothing saved).', '樣本：web-store-design.json，2 頁（冇儲存）。')),
    },
    'wsb-add-page': {
      target: '#wsb-add-page', name: ['Add a page', '加一頁'],
      what: ['Adds a new page to the web store, such as an About or Help page, with its own blocks.', '幫網上商店加一頁新嘅，例如「關於」或者「說明」頁，有自己嘅區塊。'],
      steps: [['Press the plus button.', '撳加號。'], ['Name the page in the Page inspector and add blocks.', '喺「頁面」檢查器改名再加區塊。']],
      example: press('The sample page list grows.', '樣本頁面清單會多一頁。'),
      play: sampleButton(['Add a page (sample)', '加一頁（樣本）'], ok('Sample pages: Home, Apps.', '樣本頁面：首頁、程式。'), () => ok('Sample pages: Home, Apps, Page 3.', '樣本頁面：首頁、程式、第 3 頁。')),
    },
    // ---------- Web store hosting ----------
    'wsb-generate': {
      target: '#wsb-generate', name: ['Generate or update the web store', '產生或者更新網上商店'],
      what: ['Writes the store into the chosen folder: server, your design, Dockerfile, compose.yaml, host.bat and .env. Pressed again on a store you already made, it updates the design and keeps the folder’s .env, passcode and secrets.', '將商店寫入揀咗嘅資料夾：伺服器、你嘅設計、Dockerfile、compose.yaml、host.bat 同 .env。喺已經有嘅商店再撳，會更新設計，保留資料夾嘅 .env、通行碼同密碼。'],
      steps: [['Choose an empty folder, or a store from Your web stores.', '揀一個空資料夾，或者喺「你嘅網上商店」揀一間。'], ['Press Generate (or Update); restart a running store to serve the new design.', '撳「產生」（或者「更新」）；運行緊嘅商店要重新啟動先會用新設計。']],
      example: press('A new folder gets 20 files; an existing one keeps its .env.', '新資料夾有 20 個檔案；舊嘅會保留 .env。'),
      play: { kind: 'select', label: ['Sample folder', '樣本資料夾'], sample: 'empty', options: [['empty', ['Empty folder', '空資料夾']], ['store', ['An existing web store', '已有嘅網上商店']], ['other', ['A folder with other files', '有其他檔案嘅資料夾']]],
        result: (v) => ({ empty: ok('Sample: 20 files written, new passcode amber-nova-tide-512.', '樣本：寫咗 20 個檔案，新通行碼 amber-nova-tide-512。'), store: ok('Sample: updated, .env and passcode kept.', '樣本：已更新，保留 .env 同通行碼。'), other: bad('Refused: that folder holds other files, so nothing is overwritten.', '拒絕：資料夾有其他檔案，所以乜都唔會覆寫。') }[v]) },
    },
    'wsb-test': {
      target: '#wsb-test', name: ['Test the store here', '喺呢度測試商店'],
      what: ['Runs the generated store straight from this app, without Docker, so you can sign in and look around before hosting it for real.', '直接喺呢個程式運行產生咗嘅商店，唔使 Docker，正式放上網之前可以登入睇吓。'],
      steps: [['Generate the store first.', '先產生商店。'], ['Press Test it here and open one of the links.', '撳「喺呢度測試」再打開其中一條連結。']],
      example: press('Sample link http://127.0.0.1:8080/.', '樣本連結 http://127.0.0.1:8080/。'),
      play: sampleButton(['Test it here (sample)', '喺呢度測試（樣本）'], ok('Sample store: generated, not running.', '樣本商店：已產生，未運行。'), () => ok('Sample: running at http://127.0.0.1:8080/ and http://office-pc.local:8080/. Nothing started.', '樣本：運行緊 http://127.0.0.1:8080/ 同 http://office-pc.local:8080/。冇真係啟動任何嘢。')),
    },
    'wsb-docker': {
      target: '#wsb-docker', name: ['Start with Docker', '用 Docker 啟動'],
      what: ['Builds and starts the store in Docker with docker compose up, waits until it answers its health check, then shows the links for this computer and your network.', '用 docker compose up 喺 Docker 建立同啟動商店，等佢回應健康檢查，然後顯示呢部電腦同網絡上嘅連結。'],
      steps: [['Start Docker Desktop.', '開 Docker Desktop。'], ['Press Start with Docker and wait for the links.', '撳「用 Docker 啟動」，等連結出現。']],
      example: press('Sample: answering on port 8080.', '樣本：喺 8080 端口回應緊。'),
      play: sampleButton(['Start with Docker (sample)', '用 Docker 啟動（樣本）'], ok('Sample: container not created.', '樣本：未建立容器。'), () => ok('Sample: built, started, answering at http://office-pc.local:8080/. Nothing ran.', '樣本：建立、啟動，喺 http://office-pc.local:8080/ 回應。冇真係執行任何嘢。')),
    },
    'wsb-status': {
      target: '#wsb-status', name: ['Check status', '檢查狀態'],
      what: ['Asks Docker whether the store’s container is running and checks that the store answers on its port.', '問 Docker 商店嘅容器有冇運行，再檢查商店有冇喺端口回應。'],
      steps: [['Press Check status.', '撳「檢查狀態」。'], ['Read the message: container state and whether it answers.', '睇訊息：容器狀態同有冇回應。']],
      example: press('"Container: running. Answering on port 8080."', '「容器：運行緊。喺 8080 端口回應緊。」'),
      play: { kind: 'select', label: ['Sample container', '樣本容器'], sample: 'running', options: [['running', ['Running', '運行緊']], ['exited', ['Stopped', '停咗']], ['none', ['Not created', '未建立']]],
        result: (v) => ({ running: ok('Container: running. Answering on port 8080.', '容器：運行緊。喺 8080 端口回應緊。'), exited: ok('Container: exited. Not answering.', '容器：停咗。冇回應。'), none: ok('Container: not created. Not answering.', '容器：未建立。冇回應。') }[v]) },
    },
    'wsb-restart': {
      target: '#wsb-restart', name: ['Restart the store', '重新啟動商店'],
      what: ['Restarts the store’s container, starting it first if it was stopped, and waits until it answers again. Use it after Update web store so visitors get the new design.', '重新啟動商店容器，停咗就先啟動，等佢再回應。更新網上商店之後用，訪客就會見到新設計。'],
      steps: [['Press Restart.', '撳「重新啟動」。'], ['Wait for "restarted and is answering".', '等「已重新啟動並回應緊」。']],
      example: press('Sample: restarted and answering.', '樣本：已重新啟動並回應緊。'),
      play: sampleButton(['Restart (sample)', '重新啟動（樣本）'], ok('Sample: running the old design.', '樣本：運行緊舊設計。'), () => ok('Sample: restarted, answering with the new design. Nothing restarted.', '樣本：已重新啟動，用新設計回應。冇真係重新啟動任何嘢。')),
    },
    'wsb-docker-stop': {
      target: '#wsb-docker-stop', name: ['Stop the store', '停止商店'],
      what: ['Stops the store’s container. The container, its cache and the folder are kept, so Start with Docker or Restart brings it back quickly.', '停止商店容器。容器、快取同資料夾都會保留，用「用 Docker 啟動」或者「重新啟動」好快就返嚟。'],
      steps: [['Press Stop.', '撳「停止」。'], ['Visitors can no longer open it until you start it again.', '再啟動之前訪客打唔開。']],
      example: press('Sample: stopped, container kept.', '樣本：已停止，保留容器。'),
      play: sampleButton(['Stop (sample)', '停止（樣本）'], ok('Sample: answering on port 8080.', '樣本：喺 8080 端口回應緊。'), () => ok('Sample: stopped; the container and cache are kept. Nothing stopped.', '樣本：已停止；保留容器同快取。冇真係停止任何嘢。')),
    },
    'wsb-logs': {
      target: '#wsb-logs', name: ['Watch the store’s logs', '睇商店紀錄'],
      what: ['Shows the store’s live log from Docker in the box below, following new lines as they arrive. Press again to stop watching; the store keeps running.', '喺下面個框顯示 Docker 嘅商店即時紀錄，有新行就跟住出。再撳就停止睇；商店會繼續運行。'],
      steps: [['Press Watch logs.', '撳「睇紀錄」。'], ['Press Stop watching logs when done.', '睇完撳「停止睇紀錄」。']],
      example: press('Sample lines such as "Store ready on port 8080".', '樣本紀錄例如「Store ready on port 8080」。'),
      play: sw(false, (v) => (v ? ok('Sample: following. "GET /healthz 200" arrives every 30 s.', '樣本：跟緊。每 30 秒有「GET /healthz 200」。') : ok('Sample: not watching. The store keeps running.', '樣本：冇睇緊。商店繼續運行。'))),
    },
    'wsb-down': {
      target: '#wsb-down', name: ['Remove the container', '移除容器'],
      what: ['Stops the store and removes its container and network with docker compose down. The folder, .env, design and cache volume stay, so you can start it again later. You confirm with both keys and the slider first.', '用 docker compose down 停止商店，移除容器同網絡。資料夾、.env、設計同快取都保留，之後可以再啟動。要先用兩個掣同滑桿確認。'],
      steps: [['Press Remove container.', '撳「移除容器」。'], ['Confirm; the store shows as not created.', '確認之後，商店顯示未建立。']],
      example: press('Sample: removed, folder kept.', '樣本：已移除，保留資料夾。'),
      play: sampleButton(['Remove container (sample)', '移除容器（樣本）'], ok('Sample container: running.', '樣本容器：運行緊。'), () => ok('Sample: container and network removed; folder, .env and cache kept. Nothing was removed.', '樣本：已移除容器同網絡；保留資料夾、.env 同快取。冇真係移除任何嘢。')),
    },
    'wsb-stores-refresh': {
      target: '#wsb-stores-refresh', name: ['Refresh your web stores', '重新整理你嘅網上商店'],
      what: ['Checks every store you generated again: whether its folder is still there, whether its container runs and whether it answers, and shows its links.', '再檢查你產生過嘅每間商店：資料夾仲喺唔喺度、容器有冇運行、有冇回應，再顯示連結。'],
      steps: [['Press Refresh.', '撳「重新整理」。'], ['Each store shows Answering, Stopped or Folder missing.', '每間商店顯示「回應緊」、「停咗」或者「資料夾唔見咗」。']],
      example: press('Sample: 2 stores checked.', '樣本：檢查咗 2 間商店。'),
      play: sampleButton(['Refresh (sample)', '重新整理（樣本）'], ok('Sample: 2 stores, not checked yet.', '樣本：2 間商店，未檢查。'), () => ok('Sample: Shop on 8080 answering; Team store on 8081 stopped.', '樣本：8080 嘅 Shop 回應緊；8081 嘅 Team store 停咗。')),
    },
  });
})();
