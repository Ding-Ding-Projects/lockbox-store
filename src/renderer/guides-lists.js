'use strict';
// Info-button guides for lists whose rows are built at run time: the catalog and installed tables,
// the notification list, the repository list, the installer files, the detected installer, the
// install options, the argument chips and the two screenshot editors. One guide sits on each list
// and explains every button its rows carry, so a long list does not grow an info button per row.
// Same shape as guides.js: [English, Cantonese] text and a playground on sample values only.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });

  Object.assign(G, {
    'mgr-list': {
      target: '.tblwrap:has(> table > #mgr-rows)', name: ['Apps in the catalog', '目錄入面嘅程式'],
      what: ['Every app in the catalog, one row each. Tick rows for the bulk buttons, press Edit to change an app’s details, Download to save its installer without running it, or Remove to take it out of the catalog after a confirmation.', '目錄每個程式一行。剔選幾行用批量按鈕，撳「修改」改程式資料，「下載」淨係儲存安裝程式唔執行，「移除」確認之後喺目錄拎走。'],
      steps: [['Find the app’s row; use the search above to narrow the list.', '搵程式嗰行；用上面嘅搜尋收窄清單。'], ['Press Edit, Download or Remove on that row, or tick several rows for the bulk buttons.', '喺嗰行撳「修改」、「下載」或者「移除」，或者剔幾行用批量按鈕。']],
      example: { try: ['Press Remove on 7-Zip.', '喺 7-Zip 撳「移除」。'], expect: ['A confirmation that names 7-Zip before anything is removed.', '移除之前會有確認，寫明 7-Zip。'] },
      play: { kind: 'select', label: ['Sample row action', '樣本行動作'], sample: 'edit', options: [['edit', ['Edit', '修改']], ['download', ['Download', '下載']], ['remove', ['Remove', '移除']]],
        result: (v) => ({ edit: ok('Sample: the editor opens with 7-Zip’s name, version and screenshots.', '樣本：編輯器打開，有 7-Zip 嘅名、版本同截圖。'), download: ok('Sample: 7-Zip’s installer would be saved, not run.', '樣本：會儲存 7-Zip 嘅安裝程式，唔會執行。'), remove: bad('Sample: asks first, then removes 7-Zip from the catalog only.', '樣本：會先問，之後淨係喺目錄移除 7-Zip。') }[v]) },
    },
    'installed-list': {
      target: '.tblwrap:has(> table > #installed-rows)', name: ['Installed apps', '已安裝嘅程式'],
      what: ['Apps this computer installed from the catalog, with the version you have. A row offers Update when the catalog has a newer version, or Reinstall when it has the same one.', '呢部電腦由目錄安裝咗嘅程式，同你有嘅版本。目錄有新版本嗰行會有「更新」，版本一樣就有「重新安裝」。'],
      steps: [['Look for rows with Update.', '搵有「更新」嘅行。'], ['Press Update or Reinstall; the install queue shows the progress.', '撳「更新」或者「重新安裝」；安裝佇列會顯示進度。']],
      example: { try: ['Have 7-Zip 23.01 while the catalog has 24.08.', '你有 7-Zip 23.01，目錄有 24.08。'], expect: ['That row offers Update.', '嗰行會有「更新」。'] },
      play: { kind: 'select', label: ['Sample installed version', '樣本已裝版本'], sample: 'old', options: [['old', ['23.01 (catalog has 24.08)', '23.01（目錄有 24.08）']], ['same', ['24.08 (same as the catalog)', '24.08（同目錄一樣）']]],
        result: (v) => (v === 'old' ? ok('Sample row: Update to 24.08.', '樣本行：更新到 24.08。') : ok('Sample row: Reinstall 24.08.', '樣本行：重新安裝 24.08。')) },
    },
    'nc-list-rows': {
      target: '#nc-list', name: ['Notifications', '通知'],
      what: ['Every message the app showed, newest first. Unread ones are marked; press Mark read on one, or tick several for the buttons above. Toast buttons such as Retry or Open act on the same message while it is on screen.', '程式顯示過嘅每個訊息，最新喺最上。未讀嘅有標記；撳其中一個「當睇咗」，或者剔幾個用上面嘅按鈕。彈出通知上嘅按鈕（例如「再試」或者「打開」）喺佢顯示時對同一個訊息起作用。'],
      steps: [['Read the message; unread ones are highlighted.', '睇訊息；未讀嘅會亮起。'], ['Press Mark read, or tick several and use the buttons above.', '撳「當睇咗」，或者剔幾個再用上面嘅按鈕。']],
      example: { try: ['Press Mark read on an unread error.', '喺一個未讀錯誤撳「當睇咗」。'], expect: ['It loses its highlight and the unread count drops by one.', '佢唔再亮，未讀數目減一。'] },
      play: { kind: 'range', label: ['Sample unread messages', '樣本未讀訊息'], sample: 3, min: 0, max: 9,
        result: (n) => (n === 0 ? ok('Sample: nothing unread, Mark read buttons are gone.', '樣本：冇未讀，「當睇咗」按鈕冇咗。') : ok(`Sample: after one Mark read, ${n - 1} unread.`, `樣本：撳一次「當睇咗」之後，剩 ${n - 1} 個未讀。`)) },
    },
    'rp-list-rows': {
      target: '#rp-list', name: ['Repositories you can use', '你用得嘅儲存庫'],
      what: ['The repositories found for your Docker account. Pick one with the mouse or the arrow keys; Check reads whether you can pull and push it before you choose.', '你 Docker 帳戶搵到嘅儲存庫。用滑鼠或者方向鍵揀；「檢查」會喺你揀之前讀出你可唔可以拉取同推送。'],
      steps: [['Move through the list with the arrow keys or the mouse.', '用方向鍵或者滑鼠喺清單移動。'], ['Press Check on a row, then OK to use the selected one.', '喺一行撳「檢查」，再撳「確定」用揀咗嗰個。']],
      example: { try: ['Press Check on example/catalog.', '喺 example/catalog 撳「檢查」。'], expect: ['"Pull and push" or "Pull only" beside it.', '旁邊顯示「拉取同推送」或者「淨係拉取」。'] },
      play: { kind: 'select', label: ['Sample access', '樣本權限'], sample: 'rw', options: [['rw', ['Read and write token', '讀寫權杖']], ['r', ['Read-only token', '唯讀權杖']]],
        result: (v) => (v === 'rw' ? ok('Sample check: pull and push.', '樣本檢查：拉取同推送。') : bad('Sample check: pull only, so publishing would fail.', '樣本檢查：淨係拉取，所以發佈會失敗。')) },
    },
    'vb-files': {
      target: '#vb-files', name: ['Runnable files in the folder', '資料夾入面可以執行嘅檔案'],
      what: ['The installers and scripts found in the chosen folder, with their size and detected kind; the recommended one is marked. Choosing a file sets the command and suggests silent arguments.', '喺揀咗嘅資料夾搵到嘅安裝程式同腳本，顯示大小同偵測到嘅類型；建議嘅會有標記。揀一個檔案會設定指令同建議靜默參數。'],
      steps: [['Press a file, or move with the arrow keys.', '撳一個檔案，或者用方向鍵移動。'], ['Check the detected kind and arguments below.', '睇下面偵測到嘅類型同參數。']],
      example: { try: ['Pick setup.exe detected as NSIS.', '揀偵測為 NSIS 嘅 setup.exe。'], expect: ['The arguments become /S.', '參數變成 /S。'] },
      play: { kind: 'select', label: ['Sample file', '樣本檔案'], sample: 'setup.exe', options: [['setup.exe', ['setup.exe (NSIS)', 'setup.exe（NSIS）']], ['app.msi', ['app.msi (MSI)', 'app.msi（MSI）']], ['install.ps1', ['install.ps1 (script)', 'install.ps1（腳本）']]],
        result: (v) => ok(`Sample command: ${v}, arguments ${({ 'setup.exe': '/S', 'app.msi': '/qn /norestart', 'install.ps1': '(none)' })[v]}.`, `樣本指令：${v}，參數 ${({ 'setup.exe': '/S', 'app.msi': '/qn /norestart', 'install.ps1': '（冇）' })[v]}。`) },
    },
    'vb-detect': {
      target: '#vb-detect', name: ['Detected installer', '偵測到嘅安裝程式'],
      what: ['What the chosen file turned out to be, how sure the check is, whether it needs administrator rights and the silent arguments it suggests; the other buttons apply alternative arguments.', '揀咗嘅檔案原來係乜、檢查有幾肯定、使唔使管理員權限同建議嘅靜默參數；其他按鈕會套用替代參數。'],
      steps: [['Read the kind and the suggested arguments.', '睇類型同建議參數。'], ['Press an alternative if the suggestion does not suit the app.', '建議唔啱就撳一個替代參數。']],
      example: { try: ['Press the alternative /VERYSILENT for an Inno Setup file.', 'Inno Setup 檔案撳替代參數 /VERYSILENT。'], expect: ['"Arguments applied: /VERYSILENT".', '「已套用參數：/VERYSILENT」。'] },
      play: { kind: 'select', label: ['Sample alternative', '樣本替代參數'], sample: '/VERYSILENT', options: [['/VERYSILENT', ['/VERYSILENT', '/VERYSILENT']], ['/SILENT', ['/SILENT', '/SILENT']]],
        result: (v) => ok(`Sample: arguments applied: ${v}.`, `樣本：已套用參數：${v}。`) },
    },
    'vb-opts-body': {
      target: '#vb-opts-body', name: ['Install options', '安裝選項'],
      what: ['The options this kind of installer understands, as real fields: install folder, components, shortcuts and so on. Each field writes the matching switch into the arguments, and a quick-pick chip fills in a common value.', '呢種安裝程式識得嘅選項，變成真正嘅欄位：安裝資料夾、元件、捷徑等等。每個欄位會將對應開關寫入參數，快速選擇晶片會填常用值。'],
      steps: [['Fill in the options you need; leave the rest empty.', '填你要嘅選項；其他留空。'], ['Watch the arguments and the preview line change.', '睇住參數同預覽行變。']],
      example: { try: ['Set the install folder of an NSIS installer to C:\\Apps\\Tool.', 'NSIS 安裝程式嘅安裝資料夾設為 C:\\Apps\\Tool。'], expect: ['/D=C:\\Apps\\Tool is added last.', '最後加咗 /D=C:\\Apps\\Tool。'] },
      play: { kind: 'text', label: ['Sample install folder', '樣本安裝資料夾'], sample: 'C:\\Apps\\Tool',
        result: (v) => (v.trim() ? ok(`Sample arguments: /S /D=${v.trim()}`, `樣本參數：/S /D=${v.trim()}`) : ok('Sample arguments: /S', '樣本參數：/S')) },
    },
    'vb-args': {
      target: '#vb-args', name: ['Argument chips', '參數晶片'],
      what: ['Each argument as a chip in the order it is passed. Move a chip left or right to change the order, or remove it; switch to text to edit the whole line by hand.', '每個參數係一粒晶片，按傳入次序排。將晶片向左或者向右搬改次序，或者移除；轉做文字就可以自己改成行。'],
      steps: [['Use a chip’s move buttons to reorder it.', '用晶片嘅搬動按鈕重新排序。'], ['Use its remove button to drop it.', '用佢嘅移除按鈕拎走。']],
      example: { try: ['Move /NORESTART before /S.', '將 /NORESTART 搬去 /S 前面。'], expect: ['The preview reads /NORESTART /S.', '預覽變成 /NORESTART /S。'] },
      play: { kind: 'select', label: ['Sample chip action', '樣本晶片動作'], sample: 'left', options: [['left', ['Move /NORESTART left', '將 /NORESTART 向左搬']], ['remove', ['Remove /NORESTART', '移除 /NORESTART']]],
        result: (v) => (v === 'left' ? ok('Sample arguments: /NORESTART /S', '樣本參數：/NORESTART /S') : ok('Sample arguments: /S', '樣本參數：/S')) },
    },
    'b-shots': {
      target: '#b-shots', name: ['Screenshots for the app', '程式嘅截圖'],
      what: ['Up to eight screenshots for the app, shown in the Store in this order. Drop or pick images, type a caption, move one earlier or later, view it large, or remove it.', '程式最多八張截圖，喺商店按呢個次序顯示。拖入或者揀圖片，打說明，搬前或者搬後，放大睇，或者移除。'],
      steps: [['Drop images on the box or press it to pick some.', '將圖片拖入框，或者撳佢揀。'], ['Use each screenshot’s ‹ › and ✕ buttons to order or remove it.', '用每張截圖嘅 ‹ › 同 ✕ 按鈕排序或者移除。']],
      example: { try: ['Add ten images.', '加十張圖。'], expect: ['The first eight are kept.', '保留頭八張。'] },
      play: { kind: 'range', label: ['Sample images picked', '樣本揀咗幾多張圖'], sample: 10, min: 1, max: 12,
        result: (n) => (n > 8 ? bad(`Sample: 8 kept, ${n - 8} left out (eight at most).`, `樣本：保留 8 張，${n - 8} 張冇加（最多八張）。`) : ok(`Sample: ${n} screenshots.`, `樣本：${n} 張截圖。`)) },
    },
    'e-shots': {
      target: '#e-shots', name: ['Screenshots in the editor', '編輯器入面嘅截圖'],
      what: ['The screenshots of the app you are editing. Add new ones, reorder or remove them and change captions; nothing changes in the catalog until you save the edit.', '你改緊嘅程式嘅截圖。加新嘅、重新排序、移除同改說明；儲存修改之前目錄唔會變。'],
      steps: [['Change, reorder or remove screenshots.', '改、排序或者移除截圖。'], ['Press Save in the editor to keep the changes.', '喺編輯器撳「儲存」保留改動。']],
      example: { try: ['Remove a screenshot and close without saving.', '移除一張截圖再唔儲存就關閉。'], expect: ['The catalog still has it.', '目錄仲有嗰張。'] },
      play: { kind: 'switch', label: ['Sample: saved after removing one', '樣本：移除一張之後儲存'], sample: false,
        result: (v) => (v ? ok('Sample: the catalog now has 3 screenshots.', '樣本：目錄而家有 3 張截圖。') : ok('Sample: not saved, the catalog still has 4.', '樣本：未儲存，目錄仍然有 4 張。')) },
    },
  });
})();
