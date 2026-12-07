'use strict';
// Info-button guides for the data folders: the profile folder and save folder rows, the move
// dialog, the folder history, the remote backup and the lost-folder prompt. Same shape as
// guides.js: [English, Cantonese] text and a playground on sample values only.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  const btn = (en, yue) => ({ kind: 'button', label: ['Try it on a sample', '用樣本試吓'], result: () => ok(en, yue) });
  // The same checks the main process makes, on a typed sample path only.
  const checkPath = (v) => {
    const p = String(v || '').trim();
    if (!p) return bad('Empty: choose a folder first.', '空白：請先揀資料夾。');
    if (!/^[A-Za-z]:[\\/]/.test(p) && !p.startsWith('\\\\')) return bad('Not a full path: start with a drive letter, like D:\\Lockbox.', '唔係完整路徑：要由磁碟機代號開始，例如 D:\\Lockbox。');
    if (/^[A-Za-z]:[\\/]?$/.test(p)) return bad('The top of a drive is refused: make a folder on it instead.', '磁碟機最頂一層唔得：喺入面開個資料夾啦。');
    if (/^[A-Za-z]:[\\/](windows|program files|programdata)([\\/]|$)/i.test(p)) return bad('Inside a system folder: refused.', '喺系統資料夾入面：唔得。');
    return ok(`Looks usable. The app still checks it can write there and has space before anything moves: ${p}`, `睇落用得。搬之前 app 仲會檢查寫唔寫得入同夠唔夠位：${p}`);
  };

  Object.assign(G, {
    'profile-folder': {
      target: '#s-profile', name: ['Profile folder', '個人資料夾'], covers: ['s-profile-browse', 's-profile-move'],
      what: ['Chooses where the app keeps its own data: preferences, the installed list, store designs and the encrypted sign-in file. Browse, type or drop a folder; nothing moves until you confirm in the next step.', '揀 app 將自己啲資料擺喺邊：設定、已安裝清單、商店設計同加密登入檔。可以瀏覽、打字或者拖個資料夾入嚟；下一步確認之前乜都唔會搬。'],
      steps: [['Choose Browse, or drop a folder on the helper beside the box.', '撳「瀏覽」，或者將資料夾拖去格仔隔籬嘅區域。'], ['Check the result and pick move, copy or start fresh.', '睇吓檢查結果，再揀搬、複製定重新開始。'], ['Restart when asked; the move runs before anything in the folder is opened.', '叫你重開就重開；喺打開任何檔案之前會搬好。']],
      example: { try: ['Type C:\\Windows\\Lockbox in the sample.', '喺樣本打 C:\\Windows\\Lockbox。'], expect: ['Refused: it is inside a system folder.', '唔得：喺系統資料夾入面。'] },
      play: { kind: 'text', label: ['Sample folder path', '樣本資料夾路徑'], sample: 'D:\\Lockbox profile', result: checkPath },
    },
    'save-folder': {
      target: '#s-save', name: ['Save folder', '儲存資料夾'], covers: ['s-save-browse', 's-save-move'],
      what: ['Chooses where Save puts packages. The folder keeps a list of everything saved there and its own Git history. A change moves the files right away, with progress, after every byte is checked.', '揀「儲存」將軟件放喺邊。個資料夾會有一張儲存清單同自己嘅 Git 記錄。改咗會即刻搬，有進度顯示，逐個 byte 對過先算。'],
      steps: [['Choose Browse, type a path and press Enter, or drop a folder.', '撳「瀏覽」、打路徑再撳 Enter，或者拖個資料夾入嚟。'], ['Pick move, copy or start fresh, then confirm.', '揀搬、複製定重新開始，再確認。'], ['The next Save opens in the new folder.', '下次儲存就會喺新資料夾開。']],
      example: { try: ['Type D:\\ in the sample.', '喺樣本打 D:\\。'], expect: ['Refused: the top of a drive.', '唔得：磁碟機最頂一層。'] },
      play: { kind: 'text', label: ['Sample folder path', '樣本資料夾路徑'], sample: 'D:\\Packages', result: checkPath },
    },
    'folder-reset': {
      target: '#s-profile-reset', name: ['Reset to default', '重設返預設'], covers: ['s-save-reset'],
      what: ['Moves a folder back to its default place, shown beside "Default". If a move is waiting for the next restart, the same button cancels it instead.', '將資料夾搬返去預設位置，即係「預設」隔籬寫嗰個。如果有搬遷等緊下次重開，同一個掣就會取消佢。'],
      steps: [['Choose Reset to default.', '撳「重設返預設」。'], ['Pick move, copy or start fresh, as for any folder change.', '同其他改動一樣，揀搬、複製定重新開始。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['The move dialog opens with the default folder as the destination.', '搬遷視窗打開，目的地係預設資料夾。'] },
      play: btn('The move dialog would open with %APPDATA%\\Lockbox Store as the destination. Nothing moves until you confirm.', '搬遷視窗會打開，目的地係 %APPDATA%\\Lockbox Store。確認之前乜都唔會搬。'),
    },
    'folder-remove-old': {
      target: '#s-profile-remove-old', name: ['Remove the old folder', '刪走舊資料夾'], covers: ['s-save-remove-old'],
      what: ['Appears only after a move whose copy was checked byte for byte and whose history arrived intact. It deletes the copy left behind, after a confirmation that names the exact folder.', '淨係喺搬遷逐個 byte 對過、記錄完整搬到之後先會出現。佢會刪走留低嗰份，刪之前會確認，寫明係邊個資料夾。'],
      steps: [['Choose Remove the old folder.', '撳「刪走舊資料夾」。'], ['Read the folder named in the confirmation, then confirm or cancel.', '睇清楚確認入面寫嘅資料夾，再確認或者取消。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['A confirmation naming the old folder; nothing is deleted without it.', '一個寫明舊資料夾嘅確認；唔確認就乜都唔刪。'] },
      play: btn('Sample: "Remove the old folder D:\\Old profile?" appears. Cancel keeps it; only Remove deletes it.', '樣本：彈出「刪走舊資料夾 D:\\Old profile？」。取消就保留；撳「刪走」先會刪。'),
    },
    'profile-browse': {
      target: '#s-profile-browse', name: ['Browse for a profile folder', '瀏覽個人資料夾'],
      what: ['Opens the system folder picker so you can point at the new home for the app data without typing a path. The chosen folder is checked before anything else happens.', '打開系統嘅資料夾選擇器，唔使打路徑都可以揀 app 資料嘅新屋企。揀完會先檢查一次先做其他嘢。'],
      steps: [['Choose Browse.', '撳「瀏覽」。'], ['Pick or create a folder, then choose Select folder.', '揀或者開一個資料夾，再撳「選擇資料夾」。'], ['The move dialog shows the checks for that folder.', '搬遷視窗會顯示嗰個資料夾嘅檢查結果。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['The sample folder is filled in and checked.', '樣本資料夾會填好同檢查。'] },
      play: btn('Sample: you pick D:\\Lockbox profile; the box fills in and the move dialog checks it is empty, writable and has space.', '樣本：你揀咗 D:\\Lockbox profile；格仔會填好，搬遷視窗會檢查係咪空、寫唔寫得入同夠唔夠位。'),
    },
    'profile-move': {
      target: '#s-profile-move', name: ['Use this profile folder', '用呢個個人資料夾'],
      what: ['Takes the path typed or dropped in the profile box and opens the move dialog for it. The profile folder is in use while the app runs, so the move itself happens at the next restart.', '用你喺個人資料夾格仔打或者拖入嚟嘅路徑，打開搬遷視窗。app 開住嗰陣個人資料夾用緊，所以真正搬遷會喺下次重開先做。'],
      steps: [['Type or drop a folder in the box.', '喺格仔打或者拖個資料夾入嚟。'], ['Choose the button, then pick move, copy or start fresh.', '撳呢個掣，再揀搬、複製定重新開始。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['A restart is offered after you confirm.', '確認之後會問你重唔重開。'] },
      play: btn('Sample: D:\\Lockbox profile passes the checks; after you confirm, the app offers Restart now or Later.', '樣本：D:\\Lockbox profile 過咗檢查；確認之後 app 會問「而家重開」定「遲啲」。'),
    },
    'save-browse': {
      target: '#s-save-browse', name: ['Browse for a save folder', '瀏覽儲存資料夾'],
      what: ['Opens the folder picker for the place Save will use for packages from now on. Nothing is copied until you pick an option in the move dialog.', '打開資料夾選擇器，揀「儲存」以後放軟件嘅地方。喺搬遷視窗揀選項之前乜都唔會複製。'],
      steps: [['Choose Browse.', '撳「瀏覽」。'], ['Pick a folder; the move dialog opens with its checks.', '揀一個資料夾；搬遷視窗會連檢查結果打開。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['The sample folder is shown as the destination.', '樣本資料夾會顯示做目的地。'] },
      play: btn('Sample: you pick E:\\Packages; the dialog shows how many saved packages would move and the space they need.', '樣本：你揀咗 E:\\Packages；視窗會顯示有幾多個已儲存軟件要搬同需要幾多位。'),
    },
    'save-move': {
      target: '#s-save-move', name: ['Use this save folder', '用呢個儲存資料夾'],
      what: ['Opens the move dialog for the save folder typed or dropped in the box. Unlike the profile folder, this move runs straight away with a progress bar and a byte-for-byte check.', '用格仔入面打或者拖入嚟嘅儲存資料夾打開搬遷視窗。同個人資料夾唔同，呢個會即刻搬，有進度條同逐個 byte 檢查。'],
      steps: [['Type or drop a folder in the box.', '喺格仔打或者拖個資料夾入嚟。'], ['Choose the button and confirm; watch the progress.', '撳呢個掣再確認；睇住進度。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['Progress runs to 100% and the result says every file was checked.', '進度去到 100%，結果寫明每個檔案都對過。'] },
      play: btn('Sample: 12 packages, 840 MB, copied and checked; the save folder now points at E:\\Packages.', '樣本：12 個軟件，840 MB，複製兼對過；儲存資料夾而家係 E:\\Packages。'),
    },
    'save-reset': {
      target: '#s-save-reset', name: ['Reset the save folder', '重設儲存資料夾'],
      what: ['Moves the save folder back to Documents\\Lockbox Store, the default named beside the row, through the same checked move.', '經同一個有檢查嘅搬遷，將儲存資料夾搬返去 Documents\\Lockbox Store，即係行隔籬寫嘅預設位置。'],
      steps: [['Choose Reset to default on the save row.', '喺儲存嗰行撳「重設返預設」。'], ['Pick move, copy or start fresh, then confirm.', '揀搬、複製定重新開始，再確認。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['The destination is the Documents folder.', '目的地係「文件」資料夾。'] },
      play: btn('Sample: the dialog opens with Documents\\Lockbox Store as the destination; your packages stay put until you confirm.', '樣本：視窗打開，目的地係 Documents\\Lockbox Store；確認之前軟件唔會郁。'),
    },
    'save-remove-old': {
      target: '#s-save-remove-old', name: ['Remove the old save folder', '刪走舊儲存資料夾'],
      what: ['Shown after a save folder move that was fully checked. It deletes the copy of the packages left in the previous folder, after a confirmation naming that folder.', '儲存資料夾搬完兼完全對過之後先出現。佢會刪走舊資料夾入面留低嗰份軟件，刪之前確認，寫明係邊個資料夾。'],
      steps: [['Choose Remove the old folder on the save row.', '喺儲存嗰行撳「刪走舊資料夾」。'], ['Confirm the named folder, or cancel to keep it.', '確認寫明嘅資料夾，或者取消保留。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['Only the old copy goes; the new folder is untouched.', '淨係刪舊嗰份；新資料夾唔會郁。'] },
      play: btn('Sample: "Remove D:\\Old packages?" Remove deletes only that folder; E:\\Packages keeps every package.', '樣本：「刪走 D:\\Old packages？」撳「刪走」淨係刪嗰個資料夾；E:\\Packages 啲軟件全部保留。'),
    },
    'folder-history': {
      target: '#s-history', name: ['Folder history', '資料夾記錄'],
      what: ['Opens the list of recorded changes for the profile folder or the save folder, with the files each change touched. Any file can be restored, and the restore is itself recorded.', '打開個人資料夾或者儲存資料夾嘅改動記錄，每個改動改過邊啲檔案都睇到。任何檔案都可以還原，還原本身都會記低。'],
      steps: [['Choose History.', '撳「記錄」。'], ['Pick a folder and search the changes.', '揀資料夾，再搜尋改動。'], ['Choose Restore beside a file to put it back.', '撳檔案隔籬嘅「還原」放返佢。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['A list such as "Update settings.json, 21:04".', '一張清單，例如「Update settings.json，21:04」。'] },
      play: btn('Sample history: "Update settings.json" at 21:04, "Start the app" at 20:58. Restore settings.json from either one.', '樣本記錄：21:04「Update settings.json」，20:58「Start the app」。兩個都可以還原 settings.json。'),
    },
    'folder-commit-now': {
      target: '#s-commit-now', name: ['Record changes now', '即刻記低改動'],
      what: ['Records any settled change in the profile folder straight away instead of waiting for the next safe point. When nothing changed, no empty change is made.', '即刻將個人資料夾穩定落嚟嘅改動記低，唔使等下一個安全時間。冇改動就唔會整一個空記錄。'],
      steps: [['Change a setting.', '改一個設定。'], ['Choose Record changes now; the change id appears.', '撳「即刻記低改動」；會顯示改動編號。']],
      example: { try: ['Try it twice on a sample.', '用樣本試兩次。'], expect: ['The second time says there is nothing new.', '第二次會話冇新嘢。'] },
      play: btn('First try: "Recorded as change 3f2a9c1." Second try: "Nothing new to record."', '第一次：「記低咗，改動編號 3f2a9c1。」第二次：「冇新嘢要記。」'),
    },
    'folder-backup': {
      target: '#s-backup', name: ['Remote backup', '遠端備份'],
      what: ['Opens the optional backup of the profile folder to a private GitHub repository or to a GitLab on your own network. It is off until you set it up, and private by default.', '打開個人資料夾嘅備份設定，可以送去私人 GitHub repo 或者屋企網絡嘅 GitLab。未設定之前係關咗，預設係私人。'],
      steps: [['Choose Remote backup.', '撳「遠端備份」。'], ['Pick GitHub or GitLab and fill in the repository.', '揀 GitHub 或者 GitLab，再填 repo。'], ['Save, then Send now to check it works.', '儲存，再撳「即刻送」試吓得唔得。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['The state line shows where it last sent and when.', '狀態行會寫上次送咗去邊、幾時。'] },
      play: btn('Sample state: "Last sent to yourname/lockbox-profile at 21:10. Sends automatically after changes."', '樣本狀態：「21:10 上次送咗去 yourname/lockbox-profile。有改動會自動送。」'),
    },

    'fd-modes': {
      target: '#fd-modes', name: ['Move, copy or start fresh', '搬、複製定重新開始'], covers: ['fd-move', 'fd-copy', 'fd-fresh'],
      what: ['Decides what happens to the data already in the folder. Move and copy check every copied byte before switching; the old folder is never deleted here. Start fresh uses the new folder as it is.', '決定原本資料夾入面啲資料點處理。搬同複製都會逐個 byte 對過先轉；呢度永遠唔會刪舊資料夾。重新開始就直接用新資料夾。'],
      steps: [['Pick one of the three.', '三個揀一個。'], ['The check line updates for that choice.', '檢查行會跟住你揀嘅更新。']],
      example: { try: ['Pick "copy" in the sample.', '喺樣本揀「複製」。'], expect: ['The old folder is kept as a spare copy.', '舊資料夾當後備留住。'] },
      play: { kind: 'select', label: ['Sample choice', '樣本選擇'], options: [['move', 'Move it'], ['copy', 'Copy it'], ['fresh', 'Start fresh']], sample: 'move',
        result: (v) => (v === 'fresh' ? ok('Nothing is copied or deleted; the new folder is used as it is.', '乜都唔複製唔刪，直接用新資料夾。') : v === 'copy' ? ok('Everything is copied and checked; the old folder stays as a spare.', '全部複製兼對過；舊資料夾留低做後備。') : ok('Everything is copied and checked; later you can remove the old folder.', '全部複製兼對過；之後可以刪走舊資料夾。')) },
    },
    'fd-apply': {
      target: '#fd-apply', name: ['Confirm the move', '確認搬遷'], covers: ['fd-cancel'],
      what: ['Starts the chosen move once the folder passed its checks. Cancel closes the dialog without changing anything; during a copy the dialog stays open until the copy finishes or stops.', '資料夾檢查通過之後，開始你揀嘅搬遷。「取消」會關視窗，乜都唔改；複製緊嘅時候視窗會留住，直至複製完或者停咗。'],
      steps: [['Wait for the green check.', '等綠色剔出現。'], ['Choose Move, Copy or Use it.', '撳「搬」、「複製」或者「用佢」。']],
      example: { try: ['Try it on a sample that fails halfway.', '用一個半路失敗嘅樣本試吓。'], expect: ['It says how many files had copied and that the old folder stays in use.', '會講複製咗幾多個檔案，同埋繼續用舊資料夾。'] },
      play: btn('Sample failure: "The copy stopped: disk full. 3 of 9 files had copied and were removed again. Still using C:\\Old; nothing else changed."', '樣本失敗：「複製停咗：磁碟滿咗。9 個檔案入面複製咗 3 個，已經清返走。繼續用緊 C:\\Old，其他乜都冇變。」'),
    },
    'fd-restart': {
      target: '#fd-restart', name: ['Restart to finish the move', '重開完成搬遷'], covers: ['fd-later'],
      what: ['The profile folder moves at the next start, before any file in it is opened, so no locked file can leave half a move. Restart now does it at once; Restart later waits for your next restart.', '個人資料夾會喺下次開機、打開任何檔案之前搬，所以唔會因為檔案鎖住而搬咗一半。「即刻重開」即刻做；「遲啲先重開」就等你下次重開。'],
      steps: [['Choose Restart now, or Restart later.', '撳「即刻重開」或者「遲啲先重開」。'], ['After the restart, Settings shows the new folder and the result.', '重開之後，設定會顯示新資料夾同結果。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['After the restart: "Now: D:\\Lockbox profile".', '重開之後：「而家：D:\\Lockbox profile」。'] },
      play: btn('After the sample restart: "Now: D:\\Lockbox profile". The old folder is still there until you remove it.', '樣本重開之後：「而家：D:\\Lockbox profile」。舊資料夾會留住，直至你刪走佢。'),
    },
    'hd-which': {
      target: '#hd-which', name: ['Which folder', '邊個資料夾'],
      what: ['Switches the history list between the profile folder and the save folder; each keeps its own history.', '喺個人資料夾同儲存資料夾嘅記錄之間轉換；兩個各自有記錄。'],
      steps: [['Open the list.', '打開清單。'], ['Pick a folder; its changes load.', '揀一個資料夾；佢嘅改動會載入。']],
      example: { try: ['Pick the save folder in the sample.', '喺樣本揀儲存資料夾。'], expect: ['Changes such as "Save 7-Zip 24.08".', '改動例如「Save 7-Zip 24.08」。'] },
      play: { kind: 'select', label: ['Sample folder', '樣本資料夾'], options: [['profile', 'Profile folder'], ['save', 'Save folder']], sample: 'profile',
        result: (v) => (v === 'save' ? ok('Save folder history: "Save 7-Zip 24.08", "Start using this save folder".', '儲存資料夾記錄：「Save 7-Zip 24.08」、「Start using this save folder」。') : ok('Profile folder history: "Update settings.json", "Start the app".', '個人資料夾記錄：「Update settings.json」、「Start the app」。')) },
    },
    'hd-search': {
      target: '.search-wrap:has(> #hd-search)', name: ['Search the history', '搜尋記錄'], covers: ['hd-search', 'hd-regex-btn'],
      what: ['Filters the recorded changes by their description, file names and change id. Plain text by default; the .* button beside it opens the regular expression builder for this search only.', '用描述、檔名同改動編號篩選記錄。預設係普通文字；隔籬個 .* 掣會打開淨係用喺呢個搜尋嘅正規表達式工具。'],
      steps: [['Type a word, such as settings.', '打個字，例如 settings。'], ['Open .* for a pattern such as ^Restore.', '打開 .* 用模式，例如 ^Restore。']],
      example: { try: ['Type installed in the sample.', '喺樣本打 installed。'], expect: ['Only changes touching installed.json stay.', '淨係留低改過 installed.json 嘅改動。'] },
      play: { kind: 'text', label: ['Sample search', '樣本搜尋'], sample: 'settings',
        result: (v) => { const rows = ['Update settings.json', 'Update installed.json', 'Restore settings.json from 3f2a9c1']; const hit = rows.filter((r) => r.toLowerCase().includes(String(v).toLowerCase())); return ok(`${hit.length} of 3: ${hit.join('; ') || 'none'}`, `3 個入面 ${hit.length} 個：${hit.join('；') || '冇'}`); } },
    },
    'hd-close': {
      target: '#hd-close', name: ['Close the history', '關閉記錄'],
      what: ['Closes the folder history. Restores already made stay recorded.', '關閉資料夾記錄。已經做咗嘅還原會一直記住。'],
      steps: [['Choose Close, or press Escape.', '撳「關閉」或者撳 Escape。'], ['Focus returns to the History button.', '焦點會返去「記錄」掣。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['The dialog closes.', '視窗關咗。'] },
      play: btn('The history closes; nothing else changes.', '記錄關咗；其他乜都冇變。'),
    },
    'hd-list-rows': {
      target: '#hd-list', name: ['Recorded changes', '記低嘅改動'],
      what: ['Each row is one recorded change: its description, 24-hour time, short id and the files it touched, each with Restore. The encrypted sign-in file is never restored from here.', '每行係一個記低嘅改動：描述、24 小時制時間、短編號同改過嘅檔案，每個檔案都有「還原」。加密登入檔永遠唔會喺度還原。'],
      steps: [['Find the change you want.', '搵到你要嘅改動。'], ['Choose Restore beside a file; a new change records the restore.', '撳檔案隔籬嘅「還原」；會記低一個新改動。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['"settings.json is back as it was in 3f2a9c1, recorded as a new change."', '「settings.json 已經還原做 3f2a9c1 嗰陣嘅樣，當新改動記低咗。」'] },
      play: btn('settings.json is back as it was in 3f2a9c1, recorded as a new change. The history now has one more row.', 'settings.json 已經還原做 3f2a9c1 嗰陣嘅樣，當新改動記低咗。記錄多咗一行。'),
    },
    'bk-kind': {
      target: '#bk-kind', name: ['Where to back up', '備份去邊'], covers: ['bk-github', 'bk-gitlab'],
      what: ['Chooses GitHub (a private repository, never the sign-in file) or a GitLab you host on your own network (where you may include the encrypted sign-in file).', '揀 GitHub（私人 repo，永遠唔包登入檔）或者你自己喺屋企網絡搭嘅 GitLab（可以揀埋加密登入檔）。'],
      steps: [['Pick GitHub or GitLab.', '揀 GitHub 或者 GitLab。'], ['The matching settings appear below.', '下面會出相應嘅設定。']],
      example: { try: ['Pick GitLab in the sample.', '喺樣本揀 GitLab。'], expect: ['Address, project and token fields appear.', '出現地址、項目同 token 格仔。'] },
      play: { kind: 'select', label: ['Sample choice', '樣本選擇'], options: [['github', 'GitHub'], ['gitlab', 'GitLab']], sample: 'github',
        result: (v) => (v === 'gitlab' ? ok('GitLab: address, project, token and the option to include the sign-in file.', 'GitLab：地址、項目、token 同埋包唔包登入檔。') : ok('GitHub: sign in with the GitHub CLI, then a private repository.', 'GitHub：用 GitHub CLI 登入，再揀私人 repo。')) },
    },
    'bk-signin': {
      target: '#bk-signin', name: ['Sign in with GitHub', '用 GitHub 登入'], covers: ['bk-signin-cancel', 'bk-copy-code', 'bk-open-link'],
      what: ['Starts the GitHub CLI\u2019s own browser sign-in and shows its one-time code here, with Copy and a link to the GitHub page. The app never sees the resulting token.', '開始 GitHub CLI 自己嘅瀏覽器登入，喺度顯示一次性碼，有「複製」同 GitHub 頁面連結。app 永遠睇唔到登入之後嘅 token。'],
      steps: [['Choose Sign in with GitHub.', '撳「用 GitHub 登入」。'], ['Copy the code, open the link and approve.', '複製個碼，開連結，再批准。'], ['The state line says when you are signed in.', '狀態行會話你幾時登入咗。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['A code like AB12-CD34 and the github.com/login/device link.', '一個好似 AB12-CD34 嘅碼同 github.com/login/device 連結。'] },
      play: btn('Sample: code AB12-CD34, link github.com/login/device. After approval: "Signed in to GitHub."', '樣本：碼 AB12-CD34，連結 github.com/login/device。批准之後：「登入咗 GitHub。」'),
    },
    'bk-repo': {
      target: '#bk-repo', name: ['GitHub repository', 'GitHub repo'], covers: ['bk-create'],
      what: ['The private GitHub repository that receives the backup, as owner/name. Create private repository makes one and checks it is private and writable.', '收備份嘅私人 GitHub repo，格式係 擁有者/名。「開私人 repo」會開一個，再檢查係私人兼寫得入。'],
      steps: [['Type owner/name.', '打 擁有者/名。'], ['Choose Create private repository if it does not exist yet.', '如果未有，就撳「開私人 repo」。']],
      example: { try: ['Type "my repo" in the sample.', '喺樣本打「my repo」。'], expect: ['Refused: it needs owner/name.', '唔得：要 擁有者/名。'] },
      play: { kind: 'text', label: ['Sample repository', '樣本 repo'], sample: 'yourname/lockbox-profile',
        result: (v) => (/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(v) ? ok(`OK: ${v}`, `得：${v}`) : bad('Enter the repository as owner/name.', '請用 擁有者/名 嘅格式。')) },
    },
    'bk-gl-url': {
      target: '#bk-gl-url', name: ['GitLab address', 'GitLab 地址'], covers: ['bk-gl-project', 'bk-gl-token'],
      what: ['The address of a GitLab you host, the project as group/name and an access token with the api scope. The token is kept in Windows protected storage and never shown again.', '你自己搭嘅 GitLab 地址、項目（群組/名）同有 api 權限嘅 access token。token 會放喺 Windows 保護儲存，之後唔會再顯示。'],
      steps: [['Type the address, such as http://gitlab.local:8929.', '打地址，例如 http://gitlab.local:8929。'], ['Fill in the project and paste a token.', '填項目，再貼 token。']],
      example: { try: ['Type https://gitlab.com in the sample.', '喺樣本打 https://gitlab.com。'], expect: ['Usable, but not on your network, so the sign-in file cannot be included.', '用得，但唔係屋企網絡，所以唔可以包登入檔。'] },
      play: { kind: 'text', label: ['Sample address', '樣本地址'], sample: 'http://gitlab.local:8929',
        result: (v) => { let u; try { u = new URL(v); } catch { return bad('Start with http:// or https://.', '要由 http:// 或者 https:// 開始。'); } const lan = u.hostname === 'localhost' || /\.(local|lan|home\.arpa)$/.test(u.hostname) || /^[a-z0-9-]+$/i.test(u.hostname); return lan ? ok('On your network: the sign-in file may be included if you choose.', '喺屋企網絡：你想嘅話可以包埋登入檔。') : ok('Not on your network: the sign-in file always stays out.', '唔係屋企網絡：登入檔一定唔會送。'); } },
    },
    'bk-secrets': {
      target: '#bk-secrets', name: ['Include the sign-in file', '包埋登入檔'],
      what: ['Lets a GitLab on your own network also receive the encrypted sign-in file. It is refused for any other address, and GitHub never receives it.', '畀屋企網絡嘅 GitLab 都收埋加密登入檔。其他地址一律唔得，GitHub 永遠收唔到。'],
      steps: [['Turn it on only for your own GitLab.', '淨係自己嘅 GitLab 先開。'], ['Save; an address outside your network is refused with the reason.', '儲存；屋企網絡以外嘅地址會被拒絕，會寫原因。']],
      example: { try: ['Turn on the sample switch.', '開樣本開關。'], expect: ['Allowed only for an address on your network.', '淨係屋企網絡嘅地址先得。'] },
      play: { kind: 'switch', label: ['Sample switch', '樣本開關'], sample: false,
        result: (v) => (v ? ok('On: the sign-in file goes to your home GitLab, still encrypted by Windows.', '開：登入檔會送去屋企嘅 GitLab，仍然由 Windows 加密。') : ok('Off: the sign-in file stays on this computer.', '關：登入檔留喺呢部電腦。')) },
    },
    'bk-public': {
      target: '#bk-public', name: ['Allow a public repository', '容許公開 repo'],
      what: ['Off by default, so a public repository or project is refused. Turning it on asks for a confirmation that says anyone could then read this folder\u2019s settings.', '預設關咗，公開嘅 repo 或者項目會被拒絕。開嘅時候會先確認，講明任何人都可以睇到呢個資料夾嘅設定。'],
      steps: [['Leave it off unless you mean it.', '除非你真係想，否則留住關。'], ['Turning it on shows a confirmation first.', '開嘅時候會先彈確認。']],
      example: { try: ['Turn on the sample switch.', '開樣本開關。'], expect: ['A confirmation naming the folder appears first.', '會先彈一個寫明資料夾嘅確認。'] },
      play: { kind: 'switch', label: ['Sample switch', '樣本開關'], sample: false,
        result: (v) => (v ? ok('A confirmation appears: anyone could read the settings and installed list. The sign-in file still stays out.', '彈確認：任何人都睇到設定同已安裝清單。登入檔照樣唔會送。') : ok('Off: a public target is refused with the reason.', '關：公開目的地會被拒絕，寫埋原因。')) },
    },
    'bk-enabled': {
      target: '#bk-enabled', name: ['Send automatically', '自動送'],
      what: ['When on, about half a minute after each recorded change the latest state is sent and read back. When off, nothing leaves until you choose Send now.', '開咗嘅話，每次記低改動之後大約半分鐘會送最新狀態，再讀返轉頭核對。關咗就要撳「即刻送」先會送。'],
      steps: [['Turn it on.', '開佢。'], ['Save; the state line in Settings shows each send.', '儲存；設定入面嘅狀態行會顯示每次送。']],
      example: { try: ['Turn on the sample switch.', '開樣本開關。'], expect: ['"Sends automatically after changes."', '「有改動會自動送。」'] },
      play: { kind: 'switch', label: ['Sample switch', '樣本開關'], sample: true,
        result: (v) => (v ? ok('Sends automatically after changes.', '有改動會自動送。') : ok('Sends only when you choose Send now.', '淨係撳「即刻送」先會送。')) },
    },
    'bk-save': {
      target: '#bk-save', name: ['Save and send', '儲存同送'], covers: ['bk-send', 'bk-close'],
      what: ['Save keeps the backup settings. Send now saves them and sends the latest recorded change at once, then reads it back; an unchanged remote is reported as unchanged, not as a new send.', '「儲存」會儲存備份設定。「即刻送」會儲存兼即刻送最新改動，再讀返轉頭；遠端冇變就會話冇變，唔會當新送。'],
      steps: [['Choose Save.', '撳「儲存」。'], ['Choose Send now to check it works.', '撳「即刻送」試吓得唔得。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['"Sent and read back as 9c41e0b: .gitignore, settings.json."', '「送咗，讀返轉頭係 9c41e0b：.gitignore, settings.json。」'] },
      play: btn('Sent and read back as 9c41e0b: .gitignore, installed.json, settings.json. The sign-in file was not sent.', '送咗，讀返轉頭係 9c41e0b：.gitignore, installed.json, settings.json。登入檔冇送。'),
    },
    'lost-actions': {
      target: '#lost-browse', name: ['A profile folder that could not be found', '搵唔到嘅個人資料夾'], covers: ['lost-default', 'lost-close'],
      what: ['Shown at start when the chosen profile folder cannot be reached, for example an unplugged drive. Point to it again, keep using the default, or decide later; nothing is moved or replaced.', '開機嘅時候搵唔到你揀嘅個人資料夾就會出，例如隻磁碟拔咗。可以再揀過、繼續用預設，或者遲啲先決定；乜都唔會搬或者換。'],
      steps: [['Plug the drive back in, then choose Point to it again.', '插返隻磁碟，再撳「再揀過佢」。'], ['Or choose Keep using the default.', '或者撳「繼續用預設」。']],
      example: { try: ['Try it on a sample.', '用樣本試吓。'], expect: ['"The profile folder you chose, E:\\Profile, could not be reached at start."', '「你揀嘅個人資料夾 E:\\Profile，開機嗰陣去唔到。」'] },
      play: btn('The profile folder you chose, E:\\Profile, could not be reached at start. This start used the default folder instead.', '你揀嘅個人資料夾 E:\\Profile，開機嗰陣去唔到。今次開機用咗預設資料夾。'),
    },
  });
})();
