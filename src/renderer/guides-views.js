'use strict';
// Info-button guides for the Store, Builder, notification centre and changelog. Same shape as
// guides.js: [English, Cantonese] text, and a playground that only ever works on sample values.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  const press = (en, yue) => ({ try: [`Press the sample button.`, '撳樣本按鈕。'], expect: [en, yue] });
  const sampleButton = (label, initial, after) => ({ kind: 'button', buttonText: label, initial, result: after });

  // A search box and its pattern builder share one guide, attached to the pair.
  function searchGuide(id, input, regex, name, items, nounEn, nounYue) {
    return {
      target: `.search-wrap:has(> #${input})`, covers: [input, regex], name,
      what: [`Filters the ${nounEn} as you type. The .* button beside it opens a pattern builder for regular expressions; a broken pattern is reported and the list stays as it was.`, `一路打一路篩${nounYue}。隔籬個 .* 掣會打開正規表達式建立器；模式有錯會講出嚟，清單唔變。`],
      steps: [['Type words to match.', '打要搵嘅字。'], ['For patterns, press .* and build or type one.', '要用模式就撳 .*，砌或者打一個。'], ['Clear the box to see everything again.', '清空個格就見返全部。']],
      example: { try: ['Type "^7" in the sample with pattern mode on.', '開咗模式喺樣本打「^7」。'], expect: ['Only names starting with 7.', '淨係 7 字頭嘅名。'] },
      play: { kind: 'text', label: ['Sample search (a leading / means a pattern)', '樣本搜尋（/ 開頭即係模式）'], sample: '/^7',
        result: (q) => {
          const s = String(q);
          let test;
          if (s.startsWith('/')) { try { const re = new RegExp(s.slice(1), 'i'); test = (x) => re.test(x); } catch (e) { return bad(`Pattern not valid: ${e.message}. The list stays as it was.`, `模式唔啱：${e.message}。清單唔變。`); } } else test = (x) => x.toLowerCase().includes(s.toLowerCase());
          const hit = items.filter(test);
          return ok(`${hit.length} of ${items.length}: ${hit.join(', ') || 'none'}`, `${items.length} 項中 ${hit.length} 項：${hit.join('、') || '冇'}`);
        } },
    };
  }
  const APPS = ['7-Zip', 'Notepad++', 'Office Tools', 'PuTTY', 'VLC media player'];

  Object.assign(G, {
    // ---------- Store ----------
    'store-add': {
      target: '#store-add', name: ['Add an app', '加程式'],
      what: ['Opens the Builder ready to package an installer and add it to this catalog.', '打開建立器，準備將安裝程式打包加入呢個目錄。'],
      steps: [['Press Add an app.', '撳「加程式」。'], ['Choose the installer folder in the Builder.', '喺建立器揀安裝程式資料夾。'], ['Publish; the app appears in the Store.', '發佈；程式就會出現喺商店。']],
      example: press('A sample note that the Builder would open.', '樣本話你知會打開建立器。'),
      play: sampleButton(['Add an app (sample)', '加程式（樣本）'], ok('Sample: Store open.', '樣本：商店打開咗。'), () => ok('Sample: the Builder would open on Publish. Nothing opened.', '樣本：會喺建立器嘅發佈頁打開。冇打開任何嘢。')),
    },
    'store-search': searchGuide('store-search', 'store-search', 'store-regex-btn', ['Search packages', '搜尋套件'], APPS, 'packages', '套件'),
    'lock-btn': {
      target: '#lock-btn', name: ['Lock', '鎖上'],
      what: ['Locks the catalog again and forgets the decrypted list in memory. Installed apps are not affected.', '再鎖返目錄，記憶入面解密咗嘅清單會清走。已裝程式唔受影響。'],
      steps: [['Press Lock.', '撳「鎖上」。'], ['Unlock again with the catalog password.', '再用目錄密碼解鎖。']],
      example: press('"Locked" in the sample.', '樣本寫「鎖咗」。'),
      play: sampleButton(['Lock (sample)', '鎖上（樣本）'], ok('Sample catalog: unlocked, 5 apps.', '樣本目錄：已解鎖，5 個程式。'), () => ok('Sample catalog: locked. The list is gone until you unlock it.', '樣本目錄：鎖咗。解鎖之前睇唔到清單。')),
    },
    'u-registry': {
      target: '#u-registry', name: ['Registry', '登記處'],
      what: ['The registry host that stores the catalog, such as docker.io. Only the host name, no https:// or path.', '存放目錄嘅登記處主機，例如 docker.io。淨係主機名，唔使 https:// 或路徑。'],
      steps: [['Type the registry host.', '打登記處主機。'], ['Fill in the repository and password.', '再填儲存庫同密碼。']],
      example: { try: ['Type "https://docker.io/".', '打「https://docker.io/」。'], expect: ['A note to drop https:// and the slash.', '提你刪走 https:// 同斜線。'] },
      play: { kind: 'text', label: ['Sample registry', '樣本登記處'], sample: 'docker.io',
        result: (v) => { const s = String(v).trim(); if (/^https?:\/\//i.test(s) || s.endsWith('/')) return bad('Use the host only, for example docker.io.', '淨係用主機名，例如 docker.io。'); return /^[a-z0-9.-]+(:\d+)?$/i.test(s) ? ok(`Host ${s}: accepted.`, `主機 ${s}：可以。`) : bad('A host is letters, digits, dots and dashes, with an optional :port.', '主機名係字母、數字、點同連字號，可以加 :port。'); } },
    },
    'u-repo': {
      target: '#u-repo', name: ['Repository', '儲存庫'],
      what: ['The repository that holds the catalog, written owner/name in lower case.', '放目錄嘅儲存庫，寫法係細楷 擁有者/名稱。'],
      steps: [['Type owner/name, or pick from the list.', '打 擁有者/名稱，或者喺清單揀。'], ['Unlock.', '解鎖。']],
      example: { try: ['Type "yourname/catalog".', '打「yourname/catalog」。'], expect: ['"Valid".', '「可以」。'] },
      play: { kind: 'text', label: ['Sample repository', '樣本儲存庫'], sample: 'yourname/catalog',
        result: (v) => (/^[a-z0-9]+(?:[._-][a-z0-9]+)*\/[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(String(v).trim()) ? ok('Valid.', '可以。') : bad('Use owner/name in lower case.', '用細楷 擁有者/名稱。')) },
    },
    'u-user': {
      target: '#u-user', name: ['Username', '用戶名'],
      what: ['Only for private catalogs: the registry account that may read it. Leave empty for a public catalog.', '私人目錄先要：可以讀佢嘅登記處帳戶。公開目錄留空。'],
      steps: [['Leave empty for public catalogs.', '公開目錄留空。'], ['For private ones, type the account name and its token below.', '私人目錄就打帳戶名同下面嘅權杖。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"Public catalog: no sign-in".', '「公開目錄：唔使登入」。'] },
      play: { kind: 'text', label: ['Sample username', '樣本用戶名'], sample: 'example-user',
        result: (v) => (String(v).trim() ? ok(`Private catalog read as ${String(v).trim()} (sample).`, `用 ${String(v).trim()} 讀私人目錄（樣本）。`) : ok('Public catalog: no sign-in.', '公開目錄：唔使登入。')) },
    },
    'u-token': {
      target: '#u-token', name: ['Access token', '存取權杖'],
      what: ['Only for private catalogs: a read token for the account above. It is stored encrypted and never shown again.', '私人目錄先要：上面帳戶嘅讀取權杖。會加密儲存，唔會再顯示。'],
      steps: [['Create a read-only token in your registry account.', '喺登記處帳戶整一個唯讀權杖。'], ['Paste it here.', '貼喺呢度。']],
      example: { try: ['Type any sample text.', '打任何樣本字。'], expect: ['Only its length is shown, never the text.', '淨係顯示長度，唔會顯示內容。'] },
      play: { kind: 'text', label: ['Sample token (never use a real one here)', '樣本權杖（唔好用真嘅）'], sample: 'sample-token-123',
        result: (v) => ok(String(v) ? 'A sample token is filled in; it would be stored encrypted.' : 'Empty: the catalog is read without a token.', String(v) ? '填咗樣本權杖；會加密儲存。' : '空白：唔用權杖讀目錄。') },
    },
    'u-password': {
      target: '#u-password', name: ['Catalog password', '目錄密碼'],
      what: ['The password that decrypts the catalog list and packages. Without it nothing can be read; it is never sent anywhere.', '解密目錄清單同套件嘅密碼。冇佢乜都讀唔到；佢唔會傳去任何地方。'],
      steps: [['Type the catalog password.', '打目錄密碼。'], ['Unlock.', '解鎖。']],
      example: { try: ['Type "wrong" in the sample.', '喺樣本打「wrong」。'], expect: ['"Wrong password" (sample check).', '「密碼錯」（樣本檢查）。'] },
      play: { kind: 'text', label: ['Sample password (the sample catalog uses "open sesame")', '樣本密碼（樣本目錄用「open sesame」）'], sample: 'open sesame',
        result: (v) => (String(v) === 'open sesame' ? ok('Sample catalog unlocked: 5 apps.', '樣本目錄解鎖咗：5 個程式。') : bad('Wrong password for the sample catalog. Nothing is unlocked.', '樣本目錄密碼錯，冇解鎖。')) },
    },
    'u-remember': {
      target: '#u-remember', name: ['Remember the password', '記住密碼'],
      what: ['Keeps the catalog password on this computer, encrypted by Windows, so the catalog unlocks without asking.', '將目錄密碼用 Windows 加密存喺呢部電腦，下次唔使問就解鎖。'],
      steps: [['Tick before unlocking.', '解鎖之前剔。'], ['Forget it later in Settings, Saved secrets.', '之後可以喺設定嘅「已存密碼」忘記佢。']],
      example: { try: ['Tick the sample box.', '剔樣本格。'], expect: ['"Unlocks by itself next time".', '「下次自己解鎖」。'] },
      play: { kind: 'switch', sample: false, result: (on) => (on ? ok('Sample: unlocks by itself next time.', '樣本：下次自己解鎖。') : ok('Sample: asks for the password each time.', '樣本：每次都問密碼。')) },
    },
    'unlock-submit': {
      target: '#unlock-form [type=submit]', name: ['Unlock catalog', '解鎖目錄'],
      what: ['Downloads the encrypted catalog list and decrypts it with the password. A wrong password or missing access is reported; nothing is installed.', '下載加密目錄清單再用密碼解密。密碼錯或者冇權限會講出嚟；唔會安裝任何嘢。'],
      steps: [['Fill in registry, repository and password.', '填登記處、儲存庫同密碼。'], ['Press Unlock catalog.', '撳「解鎖目錄」。'], ['The packages appear.', '套件會出現。']],
      example: press('"5 apps" on the first press.', '第一次撳會寫「5 個程式」。'),
      play: sampleButton(['Unlock (sample)', '解鎖（樣本）'], ok('Sample catalog locked.', '樣本目錄鎖咗。'), () => ok('Sample catalog unlocked: 5 apps. No network was used.', '樣本目錄解鎖咗：5 個程式。冇用網絡。')),
    },
    'store-tabs': {
      target: '#view-store [role=tablist]', name: ['Store tabs', '商店分頁'],
      what: ['Switches between every app, the apps installed on this computer, and those with an update. The number on Updates counts them.', '喺全部程式、已裝程式同有更新嘅程式之間轉。更新上面個數字就係數量。'],
      steps: [['Click a tab, or use Left and Right on the tabs.', '撳分頁，或者喺分頁用左右鍵。'], ['The list shows only that group.', '清單淨係顯示嗰組。']],
      example: { try: ['Pick Updates in the sample.', '喺樣本揀「更新」。'], expect: ['2 sample apps.', '2 個樣本程式。'] },
      play: { kind: 'select', label: ['Sample tab', '樣本分頁'], sample: 'all', options: [['all', ['All', '全部']], ['installed', ['Installed', '已安裝']], ['updates', ['Updates', '更新']]],
        result: (v) => (v === 'updates' ? ok('2 sample apps: Notepad++, VLC media player.', '2 個樣本程式：Notepad++、VLC media player。') : v === 'installed' ? ok('4 sample apps installed.', '已裝 4 個樣本程式。') : ok('5 sample apps.', '5 個樣本程式。')) },
    },
    'store-sort': {
      target: '#store-sort', name: ['Sort', '排序'],
      what: ['Orders the list by name, newest first, or largest first.', '按名稱、最新或最大排清單。'],
      steps: [['Open the list.', '打開清單。'], ['Pick an order.', '揀排法。']],
      example: { try: ['Pick Size.', '揀「大小」。'], expect: ['Office Tools first.', 'Office Tools 排第一。'] },
      play: { kind: 'select', label: ['Sample order', '樣本排序'], sample: 'name', options: [['name', ['Name', '名稱']], ['newest', ['Newest', '最新']], ['size', ['Size', '大小']]],
        result: (v) => { const a = [['7-Zip', 1.6, 3], ['Notepad++', 5.8, 5], ['Office Tools', 114.4, 1], ['PuTTY', 3.5, 2], ['VLC media player', 42, 4]]; const s = v === 'size' ? [...a].sort((x, y) => y[1] - x[1]) : v === 'newest' ? [...a].sort((x, y) => y[2] - x[2]) : a; return ok(s.map((x) => x[0]).join(', '), s.map((x) => x[0]).join('、')); } },
    },
    'refresh-btn': {
      target: '#refresh-btn', name: ['Refresh', '重新整理'],
      what: ['Downloads the catalog list again to pick up apps published since you unlocked.', '再下載一次目錄清單，攞返解鎖之後先發佈嘅程式。'],
      steps: [['Press Refresh.', '撳「重新整理」。'], ['New or updated apps appear.', '新程式或者更新會出現。']],
      example: press('"6 apps" after a sample refresh.', '樣本重新整理後變「6 個程式」。'),
      play: sampleButton(['Refresh (sample)', '重新整理（樣本）'], ok('Sample: 5 apps.', '樣本：5 個程式。'), () => ok('Sample: 6 apps, one new since unlocking. No network was used.', '樣本：6 個程式，解鎖後多咗一個。冇用網絡。')),
    },
    'store-bulk-clear': {
      target: '#store-bulk-clear', name: ['Clear selection', '清除選擇'],
      what: ['Unticks every selected app. Nothing is installed or removed.', '取消剔選所有程式。唔會安裝或者移除。'],
      steps: [['Press Clear selection.', '撳「清除選擇」。'], ['The selection count returns to 0 and the bulk buttons hide.', '選擇數目返做 0，批量掣會收埋。']],
      example: press('"0 selected".', '「揀咗 0 個」。'),
      play: sampleButton(['Clear (sample)', '清除（樣本）'], ok('Sample: 3 selected.', '樣本：揀咗 3 個。'), () => ok('Sample: 0 selected.', '樣本：揀咗 0 個。')),
    },
    'store-bulk-save': {
      target: '#store-bulk-save', name: ['Download only', '只下載'],
      what: ['Downloads and decrypts the selected installers to a folder you choose, without running them.', '下載同解密揀咗嘅安裝程式去你揀嘅資料夾，唔會執行。'],
      steps: [['Tick apps.', '剔程式。'], ['Press Download only and choose a folder.', '撳「只下載」再揀資料夾。']],
      example: press('A sample list of saved files.', '樣本檔案清單。'),
      play: sampleButton(['Download only (sample)', '只下載（樣本）'], ok('Sample: 7-Zip and PuTTY selected.', '樣本：揀咗 7-Zip 同 PuTTY。'), () => ok('Sample: would save 7z2409-x64.exe and putty-64bit-0.82-installer.msi. Nothing was downloaded.', '樣本：會儲存 7z2409-x64.exe 同 putty-64bit-0.82-installer.msi。冇下載任何嘢。')),
    },
    'store-bulk-install': {
      target: '#store-bulk-install', name: ['Install selected', '安裝已選'],
      what: ['Adds the selected apps to the queue, which installs them one at a time. Apps that need administrator rights ask Windows for consent.', '將揀咗嘅程式加入隊列，一個一個裝。需要管理員權限嘅會請 Windows 問你。'],
      steps: [['Tick apps.', '剔程式。'], ['Press Install selected.', '撳「安裝已選」。'], ['Watch the queue.', '睇住隊列。']],
      example: press('A sample queue of two.', '兩個嘅樣本隊列。'),
      play: sampleButton(['Install (sample)', '安裝（樣本）'], ok('Sample: 2 selected.', '樣本：揀咗 2 個。'), () => ok('Sample queue: 7-Zip, then PuTTY. Nothing was installed.', '樣本隊列：7-Zip，跟住 PuTTY。冇安裝任何嘢。')),
    },
    'queue-cancel': {
      target: '#queue-cancel', name: ['Cancel the rest', '取消其餘'],
      what: ['Cancels the apps still waiting in the queue. The one installing now finishes, so nothing is left half-installed.', '取消隊列入面仲等緊嘅程式。裝緊嗰個會裝完，唔會裝一半。'],
      steps: [['Press Cancel the rest.', '撳「取消其餘」。'], ['Waiting apps are marked cancelled.', '等緊嘅程式標示為已取消。']],
      example: press('"1 finishes, 2 cancelled".', '「1 個裝完，2 個取消」。'),
      play: sampleButton(['Cancel (sample)', '取消（樣本）'], ok('Sample queue: 1 installing, 2 waiting.', '樣本隊列：1 個裝緊，2 個等緊。'), () => ok('Sample: 1 finishes, 2 cancelled.', '樣本：1 個裝完，2 個取消。')),
    },

    // ---------- Builder ----------
    'builder-tabs': {
      target: '#view-builder [role=tablist]', name: ['Builder tabs', '建立器分頁'],
      what: ['Publish packages a new app, Catalog manages what is already published, and Web store makes a browser version of the store.', '「發佈」打包新程式，「目錄」管理已發佈嘅，「網上商店」整一個瀏覽器版本。'],
      steps: [['Click a tab, or use Left and Right.', '撳分頁，或者用左右鍵。'], ['Each tab keeps its own work while you switch.', '轉分頁嗰陣，每頁嘅嘢都會保留。']],
      example: { try: ['Pick Catalog.', '揀「目錄」。'], expect: ['"Edit, roll back or remove".', '「修改、還原或移除」。'] },
      play: { kind: 'select', label: ['Sample tab', '樣本分頁'], sample: 'publish', options: [['publish', ['Publish', '發佈']], ['catalog', ['Catalog', '目錄']], ['web', ['Web store', '網上商店']]],
        result: (v) => (v === 'catalog' ? ok('Catalog: edit, roll back or remove published apps.', '目錄：修改、還原或移除已發佈程式。') : v === 'web' ? ok('Web store: generate a signed-in browser store.', '網上商店：整一個要登入嘅瀏覽器商店。') : ok('Publish: choose an installer folder and publish it.', '發佈：揀安裝程式資料夾再發佈。')) },
    },
    'mgr-go-unlock': {
      target: '#mgr-go-unlock', name: ['Go to unlock', '去解鎖'],
      what: ['Takes you to the Store to unlock the catalog, which the Catalog tab needs.', '帶你去商店解鎖目錄，目錄分頁需要先解鎖。'],
      steps: [['Press Go to unlock.', '撳「去解鎖」。'], ['Unlock, then come back.', '解鎖完再返嚟。']],
      example: press('"Store opened" in the sample.', '樣本寫「打開咗商店」。'),
      play: sampleButton(['Go (sample)', '去（樣本）'], ok('Sample: Builder, catalog locked.', '樣本：建立器，目錄鎖咗。'), () => ok('Sample: the Store would open on the unlock form.', '樣本：會打開商店嘅解鎖表格。')),
    },
    'mgr-create': {
      target: '#mgr-create', name: ['Create a catalog', '建立目錄'],
      what: ['Starts the guided setup for a brand-new catalog, the same as in Settings.', '開始建立全新目錄嘅導覽，同設定嗰個一樣。'],
      steps: [['Press Create a catalog.', '撳「建立目錄」。'], ['Follow the steps.', '跟住步驟做。']],
      example: press('"Step 1 of 3" in the sample.', '樣本寫「第 1／3 步」。'),
      play: sampleButton(['Create (sample)', '建立（樣本）'], ok('Sample: no catalog yet.', '樣本：未有目錄。'), () => ok('Sample: setup would open at step 1 of 3. Nothing was created.', '樣本：導覽會喺第 1／3 步打開。冇建立任何嘢。')),
    },
    'mgr-signin': {
      target: '#mgr-signin', name: ['Docker sign-in', 'Docker 登入'],
      what: ['Opens the registry sign-in needed to change the catalog.', '打開修改目錄需要嘅登記處登入。'],
      steps: [['Press Docker sign-in.', '撳「Docker 登入」。'], ['Use the existing sign-in or a token with write access.', '用現有登入或者有寫入權嘅權杖。']],
      example: press('"Sign-in window" in the sample.', '樣本寫「登入視窗」。'),
      play: sampleButton(['Sign in (sample)', '登入（樣本）'], ok('Sample: not signed in.', '樣本：未登入。'), () => ok('Sample: the sign-in window would open. No sign-in happened.', '樣本：會打開登入視窗。冇真正登入。')),
    },
    'mgr-search': searchGuide('mgr-search', 'mgr-search', 'mgr-regex-btn', ['Search the catalog', '搜尋目錄'], APPS, 'catalog by name, ID, publisher or command', '目錄（名稱、ID、發行者或指令）'),
    'mgr-add': {
      target: '#mgr-add', name: ['Add an app', '加程式'],
      what: ['Opens Publish to package a new installer into this catalog.', '打開「發佈」，將新安裝程式打包入呢個目錄。'],
      steps: [['Press Add an app.', '撳「加程式」。'], ['Choose the installer folder.', '揀安裝程式資料夾。']],
      example: press('"Publish opened" in the sample.', '樣本寫「打開咗發佈」。'),
      play: sampleButton(['Add (sample)', '加（樣本）'], ok('Sample: Catalog tab.', '樣本：目錄分頁。'), () => ok('Sample: Publish would open. Nothing changed.', '樣本：會打開發佈。冇改動。')),
    },
    'mgr-export': {
      target: '#mgr-export', name: ['Export CSV', '匯出 CSV'],
      what: ['Saves the packages shown as a CSV file for a spreadsheet. Passwords and tokens are never included.', '將顯示緊嘅套件存做 CSV，畀試算表用。唔會包密碼或權杖。'],
      steps: [['Filter the list if you like.', '想嘅話先篩選。'], ['Press Export CSV and choose where to save.', '撳「匯出 CSV」再揀存去邊。']],
      example: press('The first sample CSV line.', '第一行樣本 CSV。'),
      play: sampleButton(['Export (sample)', '匯出（樣本）'], ok('Sample: 5 packages shown.', '樣本：顯示 5 個套件。'), () => ok('name,version,publisher → 7-Zip,24.09,Igor Pavlov … (5 rows, nothing saved)', 'name,version,publisher → 7-Zip,24.09,Igor Pavlov …（5 行，冇儲存）')),
    },
    'mgr-export-json': {
      target: '#mgr-export-json', name: ['Export JSON', '匯出 JSON'],
      what: ['Saves the packages shown as JSON for scripts. Passwords and tokens are never included.', '將顯示緊嘅套件存做 JSON，畀程式用。唔會包密碼或權杖。'],
      steps: [['Press Export JSON.', '撳「匯出 JSON」。'], ['Choose where to save.', '揀存去邊。']],
      example: press('A sample JSON entry.', '一項樣本 JSON。'),
      play: sampleButton(['Export (sample)', '匯出（樣本）'], ok('Sample: 5 packages shown.', '樣本：顯示 5 個套件。'), () => ok('[{"id":"7zip","version":"24.09"}, …] (5 entries, nothing saved)', '[{"id":"7zip","version":"24.09"}, …]（5 項，冇儲存）')),
    },
    'c-user': {
      target: '#c-user', name: ['Username (write access)', '用戶名（寫入權）'],
      what: ['The account used to change the catalog. Leave empty to use a saved access token.', '用嚟修改目錄嘅帳戶。留空就用已存嘅權杖。'],
      steps: [['Type the account, or leave empty.', '打帳戶，或者留空。'], ['Add its token below.', '喺下面加權杖。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"Saved token used".', '「用已存權杖」。'] },
      play: { kind: 'text', label: ['Sample username', '樣本用戶名'], sample: 'example-user', result: (v) => (String(v).trim() ? ok(`Changes made as ${String(v).trim()} (sample).`, `用 ${String(v).trim()} 改（樣本）。`) : ok('Empty: the saved token is used.', '空白：用已存權杖。')) },
    },
    'c-token': {
      target: '#c-token', name: ['Access token (write access)', '存取權杖（寫入權）'],
      what: ['A token that may write to the catalog repository. It is used for this change and kept encrypted.', '可以寫入目錄儲存庫嘅權杖。用嚟做呢次改動，會加密保存。'],
      steps: [['Create a token with write access.', '整一個有寫入權嘅權杖。'], ['Paste it here.', '貼喺呢度。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"Saved token used".', '「用已存權杖」。'] },
      play: { kind: 'text', label: ['Sample token (never use a real one here)', '樣本權杖（唔好用真嘅）'], sample: 'sample-write-token', result: (v) => ok(String(v) ? 'A sample token is filled in.' : 'Empty: the saved token is used.', String(v) ? '填咗樣本權杖。' : '空白：用已存權杖。') },
    },
    'mgr-bulk-clear': {
      target: '#mgr-bulk-clear', name: ['Clear selection', '清除選擇'],
      what: ['Unticks every selected package in the catalog list. Nothing is removed.', '取消剔選目錄清單所有套件。唔會移除。'],
      steps: [['Press Clear selection.', '撳「清除選擇」。'], ['The selection count returns to 0 and the bulk buttons hide.', '選擇數目返做 0，批量掣會收埋。']],
      example: press('"0 selected".', '「揀咗 0 個」。'),
      play: sampleButton(['Clear (sample)', '清除（樣本）'], ok('Sample: 2 selected.', '樣本：揀咗 2 個。'), () => ok('Sample: 0 selected.', '樣本：揀咗 0 個。')),
    },
    'mgr-bulk-remove': {
      target: '#mgr-bulk-remove', name: ['Remove selected', '移除已選'],
      what: ['Takes the selected packages out of the encrypted catalog list after a confirmation you must slide. Installed copies on computers stay.', '滑動確認後，將揀咗嘅套件從加密目錄清單移除。電腦上已裝嘅唔受影響。'],
      steps: [['Tick packages.', '剔套件。'], ['Press Remove selected.', '撳「移除已選」。'], ['Slide to confirm.', '滑動確認。']],
      example: press('A sample of the confirmation text.', '確認字句嘅樣本。'),
      play: sampleButton(['Remove (sample)', '移除（樣本）'], ok('Sample: PuTTY selected.', '樣本：揀咗 PuTTY。'), () => ok('Sample: "Remove 1 package: PuTTY" would need a slide to confirm. Nothing was removed.', '樣本：「移除 1 個套件：PuTTY」要滑動確認。冇移除任何嘢。')),
    },
    'mgr-all': {
      target: '#mgr-all', name: ['Select every package shown', '揀晒顯示嘅套件'],
      what: ['Ticks or unticks every package the current filter shows. Hidden packages are not touched.', '剔或者取消剔目前篩選顯示嘅所有套件。冇顯示嘅唔會郁。'],
      steps: [['Filter the list if you like.', '想嘅話先篩選。'], ['Tick the box.', '剔個格。']],
      example: { try: ['Tick the sample box.', '剔樣本格。'], expect: ['"3 of 3 shown selected".', '「顯示嘅 3 個全揀」。'] },
      play: { kind: 'switch', sample: false, result: (on) => (on ? ok('Sample: 3 of 3 shown selected; 2 hidden stay unticked.', '樣本：顯示嘅 3 個全揀；2 個隱藏嘅唔剔。') : ok('Sample: 0 selected.', '樣本：揀咗 0 個。')) },
    },

    // ---------- Notification centre ----------
    'settings-search': searchGuide('settings-search', 'settings-search', 'settings-regex-btn', ['Search settings', '搜尋設定'], ['Language', 'Theme', 'Automatic updates', 'Forget saved secrets'], 'settings', '設定'),
    'install-btn': {
      target: '#install-btn', name: ['Install this app', '安裝呢個程式'],
      what: ['Downloads the selected app from the catalog, checks it, and runs its installer on this computer. It says Update when a newer version is in the catalog and Reinstall when this version is already here.', '由目錄下載揀咗嘅程式、檢查，然後喺呢部電腦執行安裝程式。目錄有新版會寫「更新」，已經裝咗同一版會寫「重新安裝」。'],
      steps: [['Pick an app in the list.', '喺清單揀一個程式。'], ['Press Install; the queue shows progress and the result appears when it ends.', '撳「安裝」；佇列顯示進度，完咗會顯示結果。']],
      example: press('Sample: 7-Zip 24.09 installed, exit code 0.', '樣本：7-Zip 24.09 裝好咗，結束碼 0。'),
      play: sampleButton(['Install (sample)', '安裝（樣本）'], ok('Sample app: 7-Zip 24.09, not installed.', '樣本程式：7-Zip 24.09，未安裝。'), () => ok('Sample: downloaded, checked, installed with exit code 0. Nothing was installed.', '樣本：下載、檢查、安裝，結束碼 0。冇真係安裝任何嘢。')),
    },
    'save-btn': {
      target: '#save-btn', name: ['Download only', '只下載'],
      what: ['Downloads and checks the installer without running it, and saves it in the folder you chose, so you can install it later or on another computer.', '下載同檢查安裝程式但唔執行，儲存喺你揀嘅資料夾，之後或者喺第二部電腦先安裝。'],
      steps: [['Pick an app.', '揀一個程式。'], ['Press Download only and choose a folder if asked.', '撳「只下載」，有問就揀資料夾。']],
      example: press('Sample: 7z2409-x64.exe saved to Downloads.', '樣本：7z2409-x64.exe 儲存咗喺 Downloads。'),
      play: sampleButton(['Download only (sample)', '只下載（樣本）'], ok('Sample app: 7-Zip 24.09.', '樣本程式：7-Zip 24.09。'), () => ok('Sample: 7z2409-x64.exe saved and checked. Nothing was downloaded.', '樣本：7z2409-x64.exe 儲存同檢查咗。冇真係下載任何嘢。')),
    },
    'detail-edit': {
      target: '#detail-edit', name: ['Edit this app', '編輯呢個程式'],
      what: ['Opens the package editor for this app so you can change its name, publisher, description, command and install switches. Needs write access to the catalog.', '打開呢個程式嘅套件編輯器，改名、發行者、描述、指令同安裝開關。要有目錄寫入權限。'],
      steps: [['Press Edit app.', '撳「編輯程式」。'], ['Change the fields and press Save; the catalog is published again.', '改好欄位撳「儲存」；目錄會重新發佈。']],
      example: press('Sample: the editor opens for 7-Zip.', '樣本：7-Zip 嘅編輯器打開。'),
      play: sampleButton(['Edit app (sample)', '編輯程式（樣本）'], ok('Sample app: 7-Zip.', '樣本程式：7-Zip。'), () => ok('Sample: editor opened with Name 7-Zip and Publisher Igor Pavlov. Nothing changed.', '樣本：編輯器打開，名稱 7-Zip，發行者 Igor Pavlov。冇改任何嘢。')),
    },
    'detail-newver': {
      target: '#detail-newver', name: ['New version of this app', '呢個程式嘅新版本'],
      what: ['Opens the Builder with this app’s details already filled in, so you only pick the new installer and raise the version number.', '打開建立器，已經填好呢個程式嘅資料，你只需要揀新安裝程式同提高版本號。'],
      steps: [['Press New version.', '撳「新版本」。'], ['Pick the new installer folder, change the version and publish.', '揀新安裝程式資料夾，改版本號再發佈。']],
      example: press('Sample: Builder opens with 7-Zip 24.09 filled in.', '樣本：建立器打開，填好 7-Zip 24.09。'),
      play: sampleButton(['New version (sample)', '新版本（樣本）'], ok('Sample app: 7-Zip 24.09.', '樣本程式：7-Zip 24.09。'), () => ok('Sample: Builder filled with 7-Zip; version 24.09 ready to raise. Nothing was published.', '樣本：建立器填好 7-Zip；版本 24.09 等你提高。冇發佈任何嘢。')),
    },
    'nc-search': searchGuide('nc-search', 'nc-search', 'nc-regex-btn', ['Search notifications', '搜尋通知'], ['Installed 7-Zip', 'Install failed: Office Tools', 'Update ready', 'Catalog unlocked'], 'notifications', '通知'),
    'nc-kind': {
      target: '#nc-kind', name: ['Which notifications', '邊類通知'],
      what: ['Shows all notifications, only unread ones, or one kind: errors, warnings, successes or information.', '顯示全部、未讀，或者一類：錯誤、警告、成功或資訊。'],
      steps: [['Open the list.', '打開清單。'], ['Pick a kind.', '揀一類。']],
      example: { try: ['Pick Errors.', '揀「錯誤」。'], expect: ['1 sample error.', '1 個樣本錯誤。'] },
      play: { kind: 'select', label: ['Sample kind', '樣本類別'], sample: 'all', options: [['all', ['All', '全部']], ['unread', ['Unread', '未讀']], ['error', ['Errors', '錯誤']], ['success', ['Successes', '成功']]],
        result: (v) => ({ all: ok('4 sample notifications.', '4 個樣本通知。'), unread: ok('2 unread.', '2 個未讀。'), error: ok('1 error: Install failed: Office Tools.', '1 個錯誤：Office Tools 安裝失敗。'), success: ok('2 successes.', '2 個成功。') }[v]) },
    },
    'nc-readall': {
      target: '#nc-readall', name: ['Mark all read', '全部標為已讀'],
      what: ['Marks every notification as read and clears the unread count on the bell.', '將所有通知標為已讀，鈴上嘅未讀數字清零。'],
      steps: [['Press Mark all read.', '撳「全部標為已讀」。'], ['The bell badge disappears; the notifications stay.', '鈴上嘅數字消失；通知仍然喺度。']],
      example: press('"0 unread".', '「0 個未讀」。'),
      play: sampleButton(['Mark all read (sample)', '全部已讀（樣本）'], ok('Sample: 2 unread.', '樣本：2 個未讀。'), () => ok('Sample: 0 unread.', '樣本：0 個未讀。')),
    },
    'nc-all': {
      target: '#nc-all', name: ['Select every match', '揀晒符合嘅'],
      what: ['Selects every notification the current search and filter show, ready to mark read, delete or export.', '揀晒目前搜尋同篩選顯示嘅通知，可以標已讀、刪除或匯出。'],
      steps: [['Search or filter first.', '先搜尋或篩選。'], ['Press Select every match.', '撳「揀晒符合嘅」。']],
      example: press('"3 selected".', '「揀咗 3 個」。'),
      play: sampleButton(['Select (sample)', '揀（樣本）'], ok('Sample: 3 match, 0 selected.', '樣本：3 個符合，揀咗 0 個。'), () => ok('Sample: 3 selected.', '樣本：揀咗 3 個。')),
    },
    'nc-invert': {
      target: '#nc-invert', name: ['Invert selection', '反轉選擇'],
      what: ['Selects the matching notifications that were not selected, and unselects those that were.', '揀返未揀嘅符合通知，取消已揀嘅。'],
      steps: [['Search or filter first.', '先搜尋或篩選。'], ['Press Invert selection.', '撳「反轉選擇」。']],
      example: press('"2 selected" after inverting 1 of 3.', '3 個揀 1 反轉後「揀咗 2 個」。'),
      play: sampleButton(['Invert (sample)', '反轉（樣本）'], ok('Sample: 1 of 3 selected.', '樣本：3 個揀咗 1 個。'), (n) => ok(`Sample: ${n % 2 ? 2 : 1} of 3 selected.`, `樣本：3 個揀咗 ${n % 2 ? 2 : 1} 個。`)),
    },
    'nc-read': {
      target: '#nc-read', name: ['Mark read', '標為已讀'],
      what: ['Marks the selected notifications as read.', '將揀咗嘅通知標為已讀。'],
      steps: [['Select notifications.', '揀通知。'], ['Press Mark read.', '撳「標為已讀」。']],
      example: press('"Selected marked read".', '「揀咗嘅已標已讀」。'),
      play: sampleButton(['Mark read (sample)', '標已讀（樣本）'], ok('Sample: 2 selected, both unread.', '樣本：揀咗 2 個，都未讀。'), () => ok('Sample: both marked read.', '樣本：兩個都標咗已讀。')),
    },
    'nc-delete': {
      target: '#nc-delete', name: ['Delete notifications', '刪除通知'],
      what: ['Deletes the selected notifications after a confirmation you must slide. This cannot be undone.', '滑動確認後刪除揀咗嘅通知，刪咗就冇得返轉頭。'],
      steps: [['Select notifications.', '揀通知。'], ['Press Delete.', '撳「刪除」。'], ['Slide to confirm.', '滑動確認。']],
      example: press('A sample of the confirmation.', '確認嘅樣本。'),
      play: sampleButton(['Delete (sample)', '刪除（樣本）'], ok('Sample: 2 selected.', '樣本：揀咗 2 個。'), () => ok('Sample: "Delete 2 notifications" would need a slide to confirm. Nothing was deleted.', '樣本：「刪除 2 個通知」要滑動確認。冇刪除任何嘢。')),
    },
    'nc-csv': {
      target: '#nc-csv', name: ['Export notifications as CSV', '匯出通知做 CSV'],
      what: ['Saves the selected notifications, or all matching ones, as a CSV file.', '將揀咗或者符合嘅通知存做 CSV。'],
      steps: [['Select or filter.', '揀或者篩選。'], ['Press Export CSV and choose where to save.', '撳「匯出 CSV」再揀存去邊。']],
      example: press('The sample CSV header.', '樣本 CSV 標題行。'),
      play: sampleButton(['Export (sample)', '匯出（樣本）'], ok('Sample: 4 notifications.', '樣本：4 個通知。'), () => ok('time,kind,title → 4 rows (nothing saved)', 'time,kind,title → 4 行（冇儲存）')),
    },
    'nc-json': {
      target: '#nc-json', name: ['Export notifications as JSON', '匯出通知做 JSON'],
      what: ['Saves the selected notifications, or all matching ones, as JSON.', '將揀咗或者符合嘅通知存做 JSON。'],
      steps: [['Select or filter.', '揀或者篩選。'], ['Press Export JSON.', '撳「匯出 JSON」。']],
      example: press('A sample JSON entry.', '一項樣本 JSON。'),
      play: sampleButton(['Export (sample)', '匯出（樣本）'], ok('Sample: 4 notifications.', '樣本：4 個通知。'), () => ok('[{"kind":"success","title":"Installed 7-Zip"}, …] (nothing saved)', '[{"kind":"success","title":"Installed 7-Zip"}, …]（冇儲存）')),
    },

    // ---------- Changelog ----------
    'cl-search': searchGuide('cl-search', 'cl-search', 'cl-regex-btn', ['Search the changelog', '搜尋更新內容'], ['Fold away search bars', 'Use your own words', 'Rename the app', 'Info buttons'], 'changes', '改動'),
    'cl-preset': {
      target: '#cl-preset', name: ['Date range', '日子範圍'],
      what: ['Picks a ready-made range of dates, or Custom to type your own From and To.', '揀預設日子範圍，或者揀「自訂」自己打開始同結束。'],
      steps: [['Open the list.', '打開清單。'], ['Pick a range.', '揀範圍。']],
      example: { try: ['Pick Last 7 days.', '揀「過去 7 日」。'], expect: ['Sample dates 2026-12-01 to 2026-12-07.', '樣本日子 2026-12-01 至 2026-12-07。'] },
      play: { kind: 'select', label: ['Sample range (today is 2026-12-07)', '樣本範圍（今日係 2026-12-07）'], sample: 'all', options: [['all', ['All time', '全部時間']], ['7', ['Last 7 days', '過去 7 日']], ['month', ['This month', '今個月']]],
        result: (v) => (v === '7' ? ok('2026-12-01 to 2026-12-07.', '2026-12-01 至 2026-12-07。') : v === 'month' ? ok('2026-12-01 to 2026-12-31.', '2026-12-01 至 2026-12-31。') : ok('Every version.', '所有版本。')) },
    },
    'cl-from': {
      target: '#cl-from', name: ['From date', '開始日子'],
      what: ['The first day to include. Type a date such as 2026-12-01; a half-typed or impossible date is reported and kept for you to fix.', '包括嘅第一日。打日子例如 2026-12-01；打一半或者唔存在嘅日子會講出嚟，留返俾你改。'],
      steps: [['Type a date, or use the calendar.', '打日子，或者用日曆。'], ['The list updates when the date is complete.', '日子打完清單就更新。']],
      example: { try: ['Type 2026-02-30.', '打 2026-02-30。'], expect: ['"That day does not exist".', '「冇呢一日」。'] },
      play: { kind: 'text', label: ['Sample date', '樣本日子'], sample: '2026-12-01',
        result: (v) => { const C = window.Changelog; if (!C) return bad('Date checker not loaded.', '日子檢查器未載入。'); const r = C.parseDate(v, 'en-CA'); if (r.ok) return ok(`Reads as ${r.date}.`, `讀做 ${r.date}。`); return r.reason === 'invalid' ? bad('That day does not exist.', '冇呢一日。') : r.reason === 'empty' ? ok('Empty: no start limit.', '空白：冇開始限制。') : bad('Not a complete date yet, for example 2026-12-01.', '未打完日子，例如 2026-12-01。'); } },
    },
    'cl-to': {
      target: '#cl-to', name: ['To date', '結束日子'],
      what: ['The last day to include, typed the same way as From. A To before From is reported.', '包括嘅最後一日，打法同開始一樣。結束早過開始會講出嚟。'],
      steps: [['Type a date, or use the calendar.', '打日子，或者用日曆。'], ['Leave it empty for no end limit.', '留空即係冇結束限制。']],
      example: { try: ['Type 2026-11-01 with From 2026-12-01.', '開始 2026-12-01 嘅時候打 2026-11-01。'], expect: ['"To is before From".', '「結束早過開始」。'] },
      play: { kind: 'text', label: ['Sample To date (From is 2026-12-01)', '樣本結束日子（開始係 2026-12-01）'], sample: '2026-12-07',
        result: (v) => { const C = window.Changelog; if (!C) return bad('Date checker not loaded.', '日子檢查器未載入。'); const r = C.parseDate(v, 'en-CA'); if (!r.ok) return r.reason === 'empty' ? ok('Empty: no end limit.', '空白：冇結束限制。') : bad('Not a valid date yet.', '未係有效日子。'); return String(r.date) < '2026-12-01' ? bad('To is before From.', '結束早過開始。') : ok(`2026-12-01 to ${r.date}.`, `2026-12-01 至 ${r.date}。`); } },
    },
    'cl-cal-btn': {
      target: '#cl-cal-btn', name: ['Calendar', '日曆'],
      what: ['Opens a calendar to pick the first and last day. Days with changes are marked; it works fully from the keyboard.', '打開日曆揀第一日同最後一日。有改動嘅日子有標記；可以全程用鍵盤。'],
      steps: [['Press the calendar button.', '撳日曆掣。'], ['Pick the first day, then the last.', '揀第一日，再揀最後一日。'], ['Arrow keys move by day, Page Up and Down by month.', '方向鍵逐日郁，Page Up／Down 逐月。']],
      example: press('A sample range picked on the calendar.', '喺日曆揀嘅樣本範圍。'),
      play: sampleButton(['Pick two days (sample)', '揀兩日（樣本）'], ok('Sample: nothing picked.', '樣本：未揀。'), (n) => (n % 2 ? ok('Sample: first day 2026-12-03. Pick the last day.', '樣本：第一日 2026-12-03，再揀最後一日。') : ok('Sample: 2026-12-03 to 2026-12-07.', '樣本：2026-12-03 至 2026-12-07。'))),
    },
    'cl-clear': {
      target: '#cl-clear', name: ['Clear filters', '清除篩選'],
      what: ['Clears the search and date range so every version shows again.', '清除搜尋同日子範圍，再顯示晒所有版本。'],
      steps: [['Press Clear filters.', '撳「清除篩選」。'], ['The count shows every change again.', '數目返做所有改動。']],
      example: press('"Every version".', '「所有版本」。'),
      play: sampleButton(['Clear (sample)', '清除（樣本）'], ok('Sample: "fold", last 7 days: 1 change.', '樣本：「fold」，過去 7 日：1 項。'), () => ok('Sample: every version, 41 changes.', '樣本：所有版本，41 項。')),
    },
    'cl-copy': {
      target: '#cl-copy', name: ['Copy changelog', '複製更新內容'],
      what: ['Copies the changes shown as text, with full commit identifiers, to the clipboard.', '將顯示緊嘅改動連完整提交編號複製去剪貼簿。'],
      steps: [['Filter if you like.', '想嘅話先篩選。'], ['Press Copy.', '撳「複製」。']],
      example: press('The first sample line.', '第一行樣本。'),
      play: sampleButton(['Copy (sample)', '複製（樣本）'], ok('Sample: 1 version shown.', '樣本：顯示 1 個版本。'), () => ok('"0.2.22 · Added · Fold away search bars (eca9b4f…)" (the clipboard was not touched)', '「0.2.22 · 新增 · 收埋搜尋欄（eca9b4f…）」（剪貼簿冇郁）')),
    },
    'cl-export-md': {
      target: '#cl-export-md', name: ['Export Markdown', '匯出 Markdown'],
      what: ['Saves the changes shown as a Markdown file, with headings per version and full commit identifiers.', '將顯示緊嘅改動存做 Markdown，每個版本一個標題，連完整提交編號。'],
      steps: [['Press Export Markdown.', '撳「匯出 Markdown」。'], ['Choose where to save.', '揀存去邊。']],
      example: press('The sample first heading.', '樣本第一個標題。'),
      play: sampleButton(['Export (sample)', '匯出（樣本）'], ok('Sample: 1 version shown.', '樣本：顯示 1 個版本。'), () => ok('"## 0.2.22" … (nothing saved)', '「## 0.2.22」…（冇儲存）')),
    },
    'cl-export-txt': {
      target: '#cl-export-txt', name: ['Export text', '匯出純文字'],
      what: ['Saves the changes shown as a plain text file.', '將顯示緊嘅改動存做純文字檔。'],
      steps: [['Press Export text.', '撳「匯出純文字」。'], ['Choose where to save.', '揀存去邊。']],
      example: press('The sample first line.', '樣本第一行。'),
      play: sampleButton(['Export (sample)', '匯出（樣本）'], ok('Sample: 1 version shown.', '樣本：顯示 1 個版本。'), () => ok('"0.2.22 (2026-12-07)" … (nothing saved)', '「0.2.22（2026-12-07）」…（冇儲存）')),
    },
  });

  // Controls that deliberately have no info button, and why. The tests read this list too.
  window.GUIDE_EXEMPT = {
    'nc-close': ['A close button only closes its panel; an info button beside it would only repeat its name.', '關閉掣淨係關閉面板；加資訊掣只會重複佢個名。'],
    'cl-close': ['A close button only closes its dialog; an info button beside it would only repeat its name.', '關閉掣淨係關閉對話框；加資訊掣只會重複佢個名。'],
  };
})();
