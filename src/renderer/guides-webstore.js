'use strict';
// Shared info-button guides for the web store builder's repeated and script-built controls: the
// page and block lists, the block palette, every kind of inspector field, the FAQ rows, the host
// fields and the rows of Your web stores. Each guide is marked each: true, so one guide serves
// every control of its kind. Same shape as guides.js: [English, Cantonese] text and a playground
// that only works on sample values; nothing here calls the app or touches files.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  const press = (en, yue) => ({ try: ['Press the sample button.', '撳樣本按鈕。'], expect: [en, yue] });
  const sampleButton = (label, initial, after) => ({ kind: 'button', buttonText: label, initial, result: after });
  const gk = (k) => `[data-gk="${k}"]`;

  Object.assign(G, {
    // ---------- inspector tabs and the left panel ----------
    'wsb-itabs': {
      target: '#wsb-itabs', name: ['Inspector tabs', '檢查器分頁'],
      what: ['Switches the right-hand panel between the selected block, the current page, the whole site’s look and hosting.', '將右邊面板喺揀咗嘅區塊、目前頁面、成個網站外觀同寄存之間切換。'],
      steps: [['Press Block, Page, Site or Host.', '撳「區塊」、「頁面」、「網站」或者「寄存」。'], ['Use the arrow keys to move between the tabs.', '用方向鍵喺分頁之間移動。']],
      example: { try: ['Pick Site.', '揀「網站」。'], expect: ['The store name, logo, colour and font fields.', '商店名、標誌、顏色同字型欄位。'] },
      play: { kind: 'select', sample: 'block', options: [['block', ['Block', '區塊']], ['page', ['Page', '頁面']], ['site', ['Site', '網站']], ['host', ['Host', '寄存']]],
        result: (v) => ({ block: ok('Sample panel: the fields of the selected block.', '樣本面板：揀咗嘅區塊嘅欄位。'), page: ok('Sample panel: page name, address and menu switch.', '樣本面板：頁名、地址同選單開關。'), site: ok('Sample panel: store name, logo, colour, theme and font.', '樣本面板：商店名、標誌、顏色、主題同字型。'), host: ok('Sample panel: folder, port, passcode and the Docker controls.', '樣本面板：資料夾、連接埠、通行碼同 Docker 控制。') }[v]) },
    },
    'wsb-pages': {
      target: '#wsb-pages', name: ['Pages of the store', '商店嘅頁面'],
      what: ['Lists every page of the store; press one to open it in the preview and list its blocks, then rename it in the Page tab.', '列出商店每一頁；撳一頁就喺預覽打開佢同列出佢嘅區塊，再喺「頁面」分頁改名。'],
      steps: [['Press a page in the list.', '喺清單撳一頁。'], ['Edit its blocks, or open the Page tab to rename it.', '改佢嘅區塊，或者打開「頁面」分頁改名。']],
      example: { try: ['Press About.', '撳「關於」。'], expect: ['The preview shows /about and its blocks.', '預覽顯示 /about 同佢嘅區塊。'] },
      play: { kind: 'select', sample: 'home', options: [['home', ['Home', '主頁']], ['about', ['About', '關於']], ['help', ['Help', '幫助']]],
        result: (v) => ok(`Sample: showing ${v === 'home' ? '/' : `/${v}`} in the preview.`, `樣本：預覽顯示 ${v === 'home' ? '/' : `/${v}`}。`) },
    },
    'wsb-layers': {
      target: '#wsb-layers', name: ['Blocks on this page', '呢頁嘅區塊'],
      what: ['Lists the page’s blocks in order. Press a name to select it, the eye to hide or show it, the arrows or Alt with up or down to move it, or drag a row to a new place.', '按次序列出呢頁嘅區塊。撳個名揀佢，撳眼隱藏或者顯示，用箭咀或者 Alt 加上下鍵搬佢，或者拖一行去新位置。'],
      steps: [['Press a block’s name to edit it on the right.', '撳區塊個名，喺右邊改佢。'], ['Use the eye to hide it, or the arrows, Alt+Up, Alt+Down or dragging to reorder.', '用眼隱藏，或者用箭咀、Alt+上、Alt+下或者拖動重新排序。']],
      example: { try: ['Select the hero and press Alt+Down.', '揀主圖再撳 Alt+下。'], expect: ['It moves below the next block.', '佢搬到下一個區塊下面。'] },
      play: { kind: 'select', sample: 'down', options: [['select', ['Press the name', '撳個名']], ['hide', ['Press the eye', '撳眼']], ['down', ['Move down', '搬落']], ['up', ['Move the first block up', '將第一個區塊搬上']]],
        result: (v) => ({ select: ok('Sample: Hero selected, its fields are on the right.', '樣本：揀咗主圖，欄位喺右邊。'), hide: ok('Sample: Hero hidden from visitors, settings kept.', '樣本：主圖向訪客隱藏，設定保留。'), down: ok('Sample: Hero moved to position 2.', '樣本：主圖搬咗去第 2 位。'), up: bad('Sample: already first, nothing moves.', '樣本：已經係第一，唔會郁。') }[v]) },
    },
    'wsb-palette': {
      target: '#wsb-palette', name: ['Add a block', '加區塊'],
      what: ['The ten kinds of block you can add. Pressing one adds it to the end of the current page, already selected so you can fill it in.', '你可以加嘅十種區塊。撳一個就加到目前頁面最尾，已經揀好，等你即刻填。'],
      steps: [['Press a kind of block.', '撳一種區塊。'], ['Fill in its fields in the Block tab.', '喺「區塊」分頁填佢嘅欄位。']],
      example: { try: ['Add a FAQ.', '加一個常見問題。'], expect: ['A FAQ block with one question appears last.', '最尾出現一個有一條問題嘅常見問題區塊。'] },
      play: { kind: 'select', sample: 'faq', options: [['faq', ['FAQ', '常見問題']], ['text', ['Text', '文字']], ['gallery', ['Gallery', '圖庫']], ['cta', ['Call to action', '行動呼籲']]],
        result: (v) => ok(`Sample: a new ${v} block is block 6 and is selected.`, `樣本：新嘅 ${v} 區塊係第 6 個，已經揀咗。`) },
    },

    // ---------- inspector field kinds ----------
    'wsb-text': {
      target: gk('wsb-text'), each: true, name: ['Text field', '文字欄'],
      what: ['A one-line text field for a block, page or site setting; the preview changes as you type and each burst of typing is one undo step.', '區塊、頁面或者網站設定嘅單行文字欄；打字時預覽即時變，每輪打字係一步復原。'],
      steps: [['Type in the field.', '喺欄入面打字。'], ['Watch the preview; press Undo to go back one burst.', '睇住預覽；撳「復原」退返一輪。']],
      example: { try: ['Type a title of 12 letters.', '打一個 12 個字嘅標題。'], expect: ['The preview shows it at once.', '預覽即刻顯示。'] },
      play: { kind: 'text', label: ['Sample title', '樣本標題'], sample: 'Team apps',
        result: (v) => (v.length > 400 ? bad('Too long: 400 characters at most.', '太長：最多 400 個字。') : v.trim() ? ok(`Sample preview title: ${v}`, `樣本預覽標題：${v}`) : ok('Sample: empty, so the default text is used.', '樣本：空白，所以用預設文字。')) },
    },
    'wsb-textarea': {
      target: gk('wsb-textarea'), each: true, name: ['Paragraph field', '段落欄'],
      what: ['A multi-line field for longer text such as a subtitle, body or answer; a blank line starts a new paragraph.', '用嚟寫較長文字（副標題、內文、答案）嘅多行欄；空一行就開新段落。'],
      steps: [['Type the text.', '打文字。'], ['Leave an empty line between paragraphs.', '段落之間留一行空白。']],
      example: { try: ['Type two lines with a blank line between.', '打兩行，中間空一行。'], expect: ['Two paragraphs in the preview.', '預覽有兩段。'] },
      play: { kind: 'textarea', label: ['Sample text', '樣本文字'], sample: 'First paragraph.\n\nSecond paragraph.',
        result: (v) => { const n = v.split(/\n\s*\n/).filter((x) => x.trim()).length; return ok(`Sample: ${n} paragraph${n === 1 ? '' : 's'}.`, `樣本：${n} 段。`); } },
    },
    'wsb-seg': {
      target: gk('wsb-seg'), each: true, name: ['Choice buttons', '選擇按鈕'],
      what: ['A row of buttons where exactly one is chosen, such as alignment, height or theme; the chosen one is highlighted.', '一排按鈕，只可以揀一個，例如對齊、高度或者主題；揀咗嗰個會亮起。'],
      steps: [['Press one of the buttons.', '撳其中一個按鈕。'], ['The preview updates straight away.', '預覽即刻更新。']],
      example: { try: ['Press Centre for alignment.', '對齊揀「置中」。'], expect: ['The block’s text centres.', '區塊文字置中。'] },
      play: { kind: 'select', sample: 'left', options: [['left', ['Left', '靠左']], ['center', ['Centre', '置中']]],
        result: (v) => ok(`Sample: text aligned ${v === 'left' ? 'left' : 'centre'}.`, `樣本：文字${v === 'left' ? '靠左' : '置中'}。`) },
    },
    'wsb-switch': {
      target: gk('wsb-switch'), each: true, name: ['On or off switch', '開關'],
      what: ['Turns one option of the block, page, site or host on or off, such as showing the search box or allowing downloads.', '開或者關區塊、頁面、網站或者寄存嘅一個選項，例如顯示搜尋框或者容許下載。'],
      steps: [['Press the switch or its label.', '撳開關或者佢嘅標籤。'], ['Read the hint under it for what changes.', '睇下面嘅提示知道會變乜。']],
      example: { try: ['Turn off Show the search box.', '關掉「顯示搜尋框」。'], expect: ['The search box leaves the preview.', '搜尋框喺預覽消失。'] },
      play: { kind: 'switch', label: ['Sample: show the search box', '樣本：顯示搜尋框'], sample: true,
        result: (v) => (v ? ok('Sample: search box shown.', '樣本：顯示搜尋框。') : ok('Sample: search box hidden.', '樣本：隱藏搜尋框。')) },
    },
    'wsb-slider': {
      target: gk('wsb-slider'), each: true, name: ['Slider', '滑桿'],
      what: ['Sets a number by sliding, such as corner roundness, image darkening or how many images to show; the value is shown beside it.', '滑動設定數值，例如圓角、圖片變暗程度或者顯示幾多張圖；數值喺旁邊顯示。'],
      steps: [['Drag the slider, or focus it and use the arrow keys.', '拖滑桿，或者揀中佢再用方向鍵。'], ['Read the value beside it.', '睇旁邊嘅數值。']],
      example: { try: ['Set corner roundness to 24.', '將圓角設為 24。'], expect: ['"24 px" and rounder cards.', '「24 px」，卡片更圓。'] },
      play: { kind: 'range', label: ['Sample roundness', '樣本圓角'], sample: 12, min: 0, max: 32,
        result: (n) => ok(`Sample: ${n} px corners.`, `樣本：${n} px 圓角。`) },
    },
    'wsb-stepper': {
      target: gk('wsb-stepper'), each: true, name: ['Number with minus and plus', '有加減嘅數字'],
      what: ['A number field with minus and plus buttons that keeps the value inside its allowed range, such as the port or how many apps to show.', '有加減按鈕嘅數字欄，數值會保持喺容許範圍內，例如連接埠或者顯示幾多個程式。'],
      steps: [['Type a number or press − and +.', '打數字或者撳 − 同 +。'], ['A value outside the range is moved to the nearest allowed one.', '超出範圍嘅數值會變成最近嘅容許值。']],
      example: { try: ['Type port 80.', '打連接埠 80。'], expect: ['It becomes 1024, the lowest allowed.', '變成 1024，最細容許值。'] },
      play: { kind: 'text', label: ['Sample port (1024 to 65535)', '樣本連接埠（1024 至 65535）'], sample: '8080',
        result: (v) => { const n = Number(v) || 1024; const c = Math.max(1024, Math.min(65535, n)); return c === n ? ok(`Sample: port ${c}.`, `樣本：連接埠 ${c}。`) : bad(`Out of range, so it becomes ${c}.`, `超出範圍，所以變成 ${c}。`); } },
    },
    'wsb-select': {
      target: gk('wsb-select'), each: true, name: ['Drop-down list', '下拉清單'],
      what: ['Picks one item from a list, such as where a button goes, which app is featured or the font.', '喺清單揀一項，例如按鈕去邊度、精選邊個程式或者字型。'],
      steps: [['Open the list.', '打開清單。'], ['Choose an item; the preview follows.', '揀一項；預覽會跟住變。']],
      example: { try: ['Set Button goes to: Go to page: Help.', '「按鈕去」揀「去頁面：幫助」。'], expect: ['The button opens /help.', '按鈕會打開 /help。'] },
      play: { kind: 'select', sample: 'apps', options: [['apps', ['Scroll to the app grid', '捲去程式格']], ['help', ['Go to page: Help', '去頁面：幫助']]],
        result: (v) => ok(v === 'apps' ? 'Sample: the button scrolls to the apps.' : 'Sample: the button opens /help.', v === 'apps' ? '樣本：按鈕捲去程式。' : '樣本：按鈕打開 /help。') },
    },
    'wsb-colour': {
      target: gk('wsb-colour'), each: true, name: ['Accent colour', '強調色'],
      what: ['Sets the store’s accent colour with a colour picker or one of the ready swatches; buttons, links and highlights use it.', '用顏色選擇器或者現成色板設定商店嘅強調色；按鈕、連結同強調位都會用。'],
      steps: [['Press a swatch, or open the picker.', '撳一個色板，或者打開選擇器。'], ['Check the preview in light and dark.', '喺淺色同深色預覽檢查。']],
      example: { try: ['Press the green swatch.', '撳綠色色板。'], expect: ['Green buttons in the preview.', '預覽有綠色按鈕。'] },
      play: { kind: 'text', label: ['Sample colour', '樣本顏色'], sample: '#2e7d32',
        result: (v) => (/^#[0-9a-f]{6}$/i.test(v.trim()) ? ok(`Sample accent: ${v.trim().toLowerCase()}.`, `樣本強調色：${v.trim().toLowerCase()}。`) : bad('Use a colour like #2e7d32.', '請用 #2e7d32 呢類顏色。')) },
    },
    'wsb-image': {
      target: gk('wsb-image'), each: true, name: ['Image', '圖片'],
      what: ['Chooses, replaces or removes an image such as the logo or a hero background; it is resized and stored inside the design.', '揀、換或者移除圖片，例如標誌或者主圖背景；圖片會縮細再存入設計。'],
      steps: [['Press Choose image or Replace.', '撳「揀圖片」或者「換」。'], ['Press Remove to go back to no image.', '撳「移除」返去冇圖片。']],
      example: { try: ['Choose a 4000 pixel wide photo as the hero background.', '揀一張 4000 像素闊嘅相做主圖背景。'], expect: ['It is stored at 1920 pixels wide.', '存成 1920 像素闊。'] },
      play: { kind: 'range', label: ['Sample photo width (px)', '樣本相片闊度（像素）'], sample: 4000, min: 200, max: 6000, step: 100,
        result: (n) => ok(`Sample: stored at ${Math.min(n, 1920)} px wide.`, `樣本：存成 ${Math.min(n, 1920)} 像素闊。`) },
    },

    // ---------- FAQ rows and block or page buttons ----------
    'wsb-faq': {
      target: '[data-gk="wsb-faq"]', each: true, name: ['Questions and answers', '問題同答案'],
      what: ['The questions of a FAQ block. Type each question and answer, press Move up to reorder, Remove to delete one and Add a question for another; Undo reverses any of them.', '常見問題區塊嘅問題。逐條打問題同答案，撳「搬上」重新排序，撳「移除」刪除，撳「加一條問題」再加；「復原」可以還原。'],
      steps: [['Type the question and its answer.', '打問題同答案。'], ['Use Move up, Remove and Add a question to arrange them.', '用「搬上」、「移除」同「加一條問題」整理。']],
      example: { try: ['Add a question, then move it up.', '加一條問題，再搬上。'], expect: ['It becomes the second last.', '佢變成倒數第二條。'] },
      play: { kind: 'select', sample: 'add', options: [['add', ['Add a question', '加一條問題']], ['remove', ['Remove question 2', '移除第 2 條']], ['move', ['Move question 1 up', '將第 1 條搬上']]],
        result: (v) => ({ add: ok('Sample FAQ: 5 questions.', '樣本常見問題：5 條。'), remove: ok('Sample FAQ: 3 questions left.', '樣本常見問題：剩 3 條。'), move: bad('Sample: question 1 is already first.', '樣本：第 1 條已經係第一。') }[v]) },
    },
    'wsb-block-dup': {
      target: gk('wsb-block-dup'), each: true, name: ['Duplicate this block', '複製呢個區塊'],
      what: ['Copies the selected block with all its settings and puts the copy straight after it.', '複製揀咗嘅區塊同所有設定，副本放喺佢後面。'],
      steps: [['Select a block and press Duplicate.', '揀一個區塊再撳「複製」。'], ['Change the copy’s fields.', '改副本嘅欄位。']],
      example: press('A second Text block right after the first.', '第一個文字區塊後面多咗一個。'),
      play: sampleButton(['Duplicate (sample)', '複製（樣本）'], ok('Sample page: 4 blocks.', '樣本頁面：4 個區塊。'), (n) => ok(`Sample page: ${4 + n} blocks, the copy is selected.`, `樣本頁面：${4 + n} 個區塊，揀咗副本。`)),
    },
    'wsb-block-del': {
      target: gk('wsb-block-del'), each: true, name: ['Delete this block', '刪除呢個區塊'],
      what: ['Deletes the selected block from the page; Undo or Ctrl+Z brings it back while the builder is open.', '喺頁面刪除揀咗嘅區塊；建立器開住時「復原」或者 Ctrl+Z 可以攞返。'],
      steps: [['Select a block and press Delete.', '揀一個區塊再撳「刪除」。'], ['Press Undo to bring it back.', '撳「復原」攞返。']],
      example: press('3 blocks left; Undo shows 4 again.', '剩 3 個區塊；復原又變返 4 個。'),
      play: sampleButton(['Delete (sample)', '刪除（樣本）'], ok('Sample page: 4 blocks.', '樣本頁面：4 個區塊。'), (n) => ok(`Sample page: ${Math.max(0, 4 - n)} blocks. Undo would bring them back.`, `樣本頁面：${Math.max(0, 4 - n)} 個區塊。復原可以攞返。`)),
    },
    'wsb-page-dup': {
      target: gk('wsb-page-dup'), each: true, name: ['Duplicate this page', '複製呢一頁'],
      what: ['Copies the current page with all its blocks under a new address ending in -copy.', '複製目前頁面同所有區塊，用一個以 -copy 結尾嘅新地址。'],
      steps: [['Open the Page tab and press Duplicate page.', '打開「頁面」分頁再撳「複製頁面」。'], ['Rename the copy and change its address.', '改副本個名同地址。']],
      example: press('A page at /about-copy.', '一頁喺 /about-copy。'),
      play: sampleButton(['Duplicate page (sample)', '複製頁面（樣本）'], ok('Sample store: 3 pages.', '樣本商店：3 頁。'), (n) => ok(`Sample store: ${3 + n} pages, the newest at /about-copy${n > 1 ? `-${n}` : ''}.`, `樣本商店：${3 + n} 頁，最新嗰頁喺 /about-copy${n > 1 ? `-${n}` : ''}。`)),
    },
    'wsb-page-del': {
      target: gk('wsb-page-del'), each: true, name: ['Delete this page', '刪除呢一頁'],
      what: ['Deletes the current page and its blocks; the home page can never be deleted, and Undo brings a page back.', '刪除目前頁面同佢嘅區塊；主頁永遠唔可以刪，「復原」可以攞返頁面。'],
      steps: [['Open the page and the Page tab, then press Delete page.', '打開嗰頁同「頁面」分頁，再撳「刪除頁面」。'], ['Press Undo if you need it back.', '要返就撳「復原」。']],
      example: { try: ['Try it on Home.', '喺主頁試。'], expect: ['The button is off: the home page cannot be deleted.', '按鈕停用：主頁唔可以刪。'] },
      play: { kind: 'select', sample: 'about', options: [['about', ['About', '關於']], ['home', ['Home', '主頁']]],
        result: (v) => (v === 'home' ? bad('Refused: the home page cannot be deleted.', '拒絕：主頁唔可以刪。') : ok('Sample: About deleted. Undo would bring it back.', '樣本：刪咗「關於」。復原可以攞返。')) },
    },

    // ---------- host fields ----------
    'wsb-folder': {
      target: gk('wsb-folder'), each: true, name: ['Web store folder', '網上商店資料夾'],
      what: ['The folder the web store is written to: an empty folder for a new store, or the folder of a store you already made to update it.', '網上商店寫入嘅資料夾：新商店用空資料夾，要更新就用已經整好嘅商店資料夾。'],
      steps: [['Type a full path or press Browse.', '打完整路徑或者撳「瀏覽」。'], ['Press Generate or Update.', '撳「產生」或者「更新」。']],
      example: { try: ['Type a folder name without a drive.', '打一個冇磁碟機嘅資料夾名。'], expect: ['Asked for a full path.', '要求完整路徑。'] },
      play: { kind: 'text', label: ['Sample folder', '樣本資料夾'], sample: 'D:\\Stores\\team',
        result: (v) => (/^([a-zA-Z]:[\\/]|\/|\\\\)/.test(v.trim()) ? ok(`Sample: the store is written to ${v.trim()}.`, `樣本：商店會寫入 ${v.trim()}。`) : bad('Use a full path such as D:\\Stores\\team.', '請用完整路徑，例如 D:\\Stores\\team。')) },
    },
    'wsb-browse': {
      target: gk('wsb-browse'), each: true, name: ['Browse for the folder', '瀏覽揀資料夾'],
      what: ['Opens the system folder picker so you can choose or create the web store folder instead of typing it.', '打開系統資料夾選擇器，揀或者開網上商店資料夾，唔使自己打。'],
      steps: [['Press Browse.', '撳「瀏覽」。'], ['Pick or create a folder and confirm.', '揀或者開一個資料夾再確認。']],
      example: press('The folder field fills in.', '資料夾欄會填好。'),
      play: sampleButton(['Browse (sample)', '瀏覽（樣本）'], ok('Sample: no folder chosen.', '樣本：未揀資料夾。'), () => ok('Sample: D:\\Stores\\team chosen. No picker opened.', '樣本：揀咗 D:\\Stores\\team。冇打開選擇器。')),
    },
    'wsb-passcode': {
      target: gk('wsb-passcode'), each: true, name: ['Passcode for visitors', '訪客通行碼'],
      what: ['The passcode visitors type to see the store; leave it empty for a random one. Updating a store keeps its old passcode unless you type a new one.', '訪客要打嘅通行碼先睇到商店；留空就會隨機產生。更新商店會保留舊通行碼，除非你打新嘅。'],
      steps: [['Type a passcode or press New.', '打通行碼或者撳「新」。'], ['Share it with the people who should see the store.', '分享畀應該睇到商店嘅人。']],
      example: { try: ['Type abc.', '打 abc。'], expect: ['A warning that it is short.', '警告佢太短。'] },
      play: { kind: 'text', label: ['Sample passcode', '樣本通行碼'], sample: 'maple-river-428',
        result: (v) => (!v.trim() ? ok('Sample: a random passcode is made when you generate.', '樣本：產生時會隨機整一個通行碼。') : v.trim().length < 8 ? bad('Short: 8 characters or more is safer.', '太短：8 個字或以上比較安全。') : ok('Sample: visitors sign in with this passcode.', '樣本：訪客用呢個通行碼登入。')) },
    },
    'wsb-pass-new': {
      target: gk('wsb-pass-new'), each: true, name: ['New random passcode', '新嘅隨機通行碼'],
      what: ['Makes a new easy-to-say passcode from two words and a number and puts it in the field.', '用兩個字加一個數字整一個易讀嘅新通行碼，放入欄位。'],
      steps: [['Press New.', '撳「新」。'], ['Press Copy to share it.', '撳「複製」分享。']],
      example: press('Something like cedar-tide-731.', '類似 cedar-tide-731。'),
      play: sampleButton(['New (sample)', '新（樣本）'], ok('Sample passcode: maple-river-428.', '樣本通行碼：maple-river-428。'), (n) => { const w = ['amber', 'cedar', 'ember', 'grove', 'nova', 'sage']; const v = `${w[n % 6]}-${w[(n + 2) % 6]}-${300 + n}`; return ok(`Sample passcode: ${v}.`, `樣本通行碼：${v}。`); }),
    },
    'wsb-pass-copy': {
      target: gk('wsb-pass-copy'), each: true, name: ['Copy the passcode', '複製通行碼'],
      what: ['Copies the passcode to the clipboard so you can send it to the people who use the store.', '將通行碼複製到剪貼簿，方便你傳畀用商店嘅人。'],
      steps: [['Press Copy.', '撳「複製」。'], ['Paste it into your message.', '貼入你嘅訊息。']],
      example: press('"Passcode copied."', '「已複製通行碼。」'),
      play: sampleButton(['Copy (sample)', '複製（樣本）'], ok('Sample: nothing copied yet.', '樣本：未複製。'), () => ok('Sample: Passcode copied. The real clipboard was not touched.', '樣本：已複製通行碼。真正嘅剪貼簿冇郁過。')),
    },
    'wsb-stop': {
      target: gk('wsb-stop'), each: true, name: ['Stop the test', '停止測試'],
      what: ['Stops the test copy of the store that runs inside this app; the generated folder is left as it is.', '停止喺呢個程式入面運行嘅測試商店；產生咗嘅資料夾唔會郁。'],
      steps: [['Press Stop test while a test is running.', '測試運行時撳「停止測試」。'], ['Press Test it here to start it again.', '撳「喺呢度測試」再開。']],
      example: press('The test links stop answering.', '測試連結唔再回應。'),
      play: sampleButton(['Stop test (sample)', '停止測試（樣本）'], ok('Sample: test running at http://127.0.0.1:8080/.', '樣本：測試運行緊 http://127.0.0.1:8080/。'), () => ok('Sample: test stopped, folder kept.', '樣本：測試停咗，資料夾保留。')),
    },

    // ---------- Your web stores rows ----------
    'wsb-stores': {
      target: '#wsb-stores', name: ['Your web stores', '你嘅網上商店'],
      what: ['Every web store you generated, with whether it answers, its port and folder. Open or Copy a link of a running store, Work on this one to make it the current store, or Forget to drop it from the list while leaving its folder and container alone.', '你產生過嘅每間網上商店，顯示有冇回應、連接埠同資料夾。運行緊嘅商店可以「打開」或者「複製」連結，「處理呢間」設為目前商店，「忘記」只係喺清單移除，資料夾同容器唔郁。'],
      steps: [['Press Work on this one to update, restart or stop that store.', '撳「處理呢間」再更新、重新啟動或者停止嗰間商店。'], ['Press Open or Copy on a link to use or share it with the passcode.', '喺連結撳「打開」或者「複製」，連同通行碼使用或者分享。']],
      example: { try: ['Press Work on this one on the store at port 8081.', '喺連接埠 8081 嗰間撳「處理呢間」。'], expect: ['The port shows 8081 and the row says Selected.', '連接埠顯示 8081，嗰行寫住「已揀」。'] },
      play: { kind: 'select', sample: 'use', options: [['use', ['Work on this one', '處理呢間']], ['open', ['Open a link', '打開連結']], ['forget', ['Forget', '忘記']]],
        result: (v) => ({ use: ok('Sample: working on team, port 8081.', '樣本：處理緊 team，連接埠 8081。'), open: ok('Sample: would open http://office-pc.local:8081/. No browser started.', '樣本：會打開 http://office-pc.local:8081/。冇開瀏覽器。'), forget: ok('Sample list: 2 stores. The folder was left alone.', '樣本清單：2 間商店。資料夾冇郁。') }[v]) },
    },
  });
})();
