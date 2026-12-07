'use strict';
// Info-button guides for the voice settings: the two funny-level sliders, their reset buttons and
// the dialog emoji switch. Same shape as guides.js: [English, Cantonese] text and a playground on
// sample values only. The playgrounds use the same voice layer the app uses, when it is loaded.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const SAMPLE_EN = '7-Zip installed.';
  const SAMPLE_YUE = '7-Zip 裝好咗。';
  const styled = (lang, level) => {
    const V = window.Voice;
    if (!V) return lang === 'yue' ? SAMPLE_YUE : SAMPLE_EN;
    return lang === 'yue' ? V.style(SAMPLE_YUE, { kind: 'success', lang: 'yue', yue: level }) : V.style(SAMPLE_EN, { kind: 'success', lang: 'en', en: level });
  };

  Object.assign(G, {
    'funny-en': {
      target: '#s-funny-en', name: ['English funny level', '英文搞笑程度'],
      what: ['Sets how playful English messages sound, from 1 (fully serious) to 5 (most playful). The message itself never changes: only an opening and a closing are added.', '設定英文訊息有幾搞笑，由 1（完全認真）到 5（最搞笑）。訊息本身唔會變，只係前後加一句。'],
      steps: [['Drag the slider, or use the arrow keys.', '拉個滑桿，或者用方向鍵。'], ['The sample line above updates as you move it.', '移動嗰陣上面個樣本即刻變。'], ['Let go to save; the next message uses the new level.', '放手就儲存；下一個訊息就用新程度。']],
      example: { try: ['Set the sample slider to 1.', '將樣本滑桿較到 1。'], expect: ['"7-Zip installed." with nothing added.', '「7-Zip installed.」，冇加任何嘢。'] },
      play: { kind: 'range', label: ['Sample English level', '樣本英文程度'], min: 1, max: 5, sample: 5,
        result: (v) => ok(`Level ${v}: "${styled('en', v)}"`, `程度 ${v}：「${styled('en', v)}」`) },
    },
    'funny-yue': {
      target: '#s-funny-yue', name: ['Cantonese funny level', '廣東話搞笑程度'],
      what: ['Sets how playful Cantonese messages sound, separately from English, from 1 (fully serious) to 5 (most playful). The facts in each message stay word for word.', '設定廣東話訊息有幾搞笑，同英文分開，由 1（完全認真）到 5（最搞笑）。每個訊息入面嘅事實一字不改。'],
      steps: [['Drag the slider, or use the arrow keys.', '拉個滑桿，或者用方向鍵。'], ['With English + 廣東話 on, the Cantonese level adds its own closing after the English line.', '揀咗 English + 廣東話，廣東話程度會喺英文句後面加自己嘅結尾。'], ['Let go to save.', '放手就儲存。']],
      example: { try: ['Set the sample slider to 4.', '將樣本滑桿較到 4。'], expect: ['"搞掂！7-Zip 裝好咗。 做得好。"', '「搞掂！7-Zip 裝好咗。 做得好。」'] },
      play: { kind: 'range', label: ['Sample Cantonese level', '樣本廣東話程度'], min: 1, max: 5, sample: 5,
        result: (v) => ok(`Level ${v}: "${styled('yue', v)}"`, `程度 ${v}：「${styled('yue', v)}」`) },
    },
    'funny-en-reset': {
      target: '#s-funny-en-reset', name: ['Reset English funny level', '重設英文搞笑程度'],
      what: ['Puts only the English funny level back to its default of 5. The Cantonese level is left alone.', '只係將英文搞笑程度還原做預設嘅 5。廣東話程度唔郁。'],
      steps: [['Press the button.', '撳個掣。'], ['The English slider jumps to 5 and a short message confirms it.', '英文滑桿跳返去 5，有個短訊息確認。']],
      example: { try: ['Press the sample button with English at 2.', '英文喺 2 嗰陣撳樣本掣。'], expect: ['English back at 5, Cantonese unchanged.', '英文返去 5，廣東話唔變。'] },
      play: { kind: 'button', buttonText: ['Reset English', '重設英文'], result: () => ok('Sample: English level is now 5; Cantonese stays where it was.', '樣本：英文程度而家係 5；廣東話保持原狀。') },
    },
    'funny-yue-reset': {
      target: '#s-funny-yue-reset', name: ['Reset Cantonese funny level', '重設廣東話搞笑程度'],
      what: ['Puts only the Cantonese funny level back to its default of 5. The English level is left alone.', '只係將廣東話搞笑程度還原做預設嘅 5。英文程度唔郁。'],
      steps: [['Press the button.', '撳個掣。'], ['The Cantonese slider jumps to 5 and a short message confirms it.', '廣東話滑桿跳返去 5，有個短訊息確認。']],
      example: { try: ['Press the sample button with Cantonese at 1.', '廣東話喺 1 嗰陣撳樣本掣。'], expect: ['Cantonese back at 5, English unchanged.', '廣東話返去 5，英文唔變。'] },
      play: { kind: 'button', buttonText: ['Reset Cantonese', '重設廣東話'], result: () => ok('Sample: Cantonese level is now 5; English stays where it was.', '樣本：廣東話程度而家係 5；英文保持原狀。') },
    },
    'dialog-emoji': {
      target: '#s-dialog-emoji', name: ['Emoji in dialog titles', '對話框標題 emoji'],
      what: ['Shows one small emoji beside each dialog title, such as the setup wizard or the sign-in dialog. It is decoration only: the title text says everything.', '喺每個對話框標題旁邊顯示一個細 emoji，例如設定精靈或者登入框。純粹裝飾：標題文字已經講晒。'],
      steps: [['Turn the switch on or off.', '撳開關。'], ['The next dialog you open shows its emoji, or not.', '下一個打開嘅對話框就會有或者冇 emoji。']],
      example: { try: ['Turn the sample switch off.', '閂咗個樣本開關。'], expect: ['"Sign in to Docker" with no emoji.', '「Sign in to Docker」，冇 emoji。'] },
      play: { kind: 'switch', sample: true, result: (on) => (on ? ok('Sample title: "🐳 Sign in to Docker".', '樣本標題：「🐳 登入 Docker」。') : ok('Sample title: "Sign in to Docker".', '樣本標題：「登入 Docker」。')) },
    },
  });
})();

// The same two levels as quick entries on the last page of the first-run guide.
(function () {
  const G = window.GUIDES;
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const quick = (lang) => ({
    target: `#wiz-funny-${lang}`, name: lang === 'en' ? ['English level, right here', '英文程度，喺度改'] : ['Cantonese level, right here', '廣東話程度，喺度改'],
    what: lang === 'en'
      ? ['A quick entry for the English funny level, so you can set it without leaving the first-run guide. It is the same setting as the English slider in Settings.', '英文搞笑程度嘅快速輸入，唔使離開首次設定精靈就改到。同設定入面英文滑桿係同一個設定。']
      : ['A quick entry for the Cantonese funny level, so you can set it without leaving the first-run guide. It is the same setting as the Cantonese slider in Settings.', '廣東話搞笑程度嘅快速輸入，唔使離開首次設定精靈就改到。同設定入面廣東話滑桿係同一個設定。'],
    steps: [['Drag the slider or use the arrow keys.', '拉滑桿或者用方向鍵。'], ['Let go: it is saved and a short message confirms it.', '放手就儲存，有個短訊息確認。']],
    example: { try: ['Set the sample to 2.', '將樣本較到 2。'], expect: ['Settings shows 2 for this language too.', '設定入面呢個語言都會顯示 2。'] },
    play: { kind: 'range', label: ['Sample level', '樣本程度'], min: 1, max: 5, sample: 5, result: (v) => ok(`Saved as level ${v}; the Settings slider moves to ${v} as well.`, `儲存做程度 ${v}；設定入面嘅滑桿都會變 ${v}。`) },
  });
  G['wiz-funny-en'] = quick('en');
  G['wiz-funny-yue'] = quick('yue');
})();

// Browse beside the work folder box, and the drop helpers beside every path box.
(function () {
  const G = window.GUIDES;
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  G['work-browse'] = {
    target: '#s-work-browse', name: ['Browse for the work folder', '瀏覽工作資料夾'],
    what: ['Opens the Windows folder picker so you can choose the work folder instead of typing it. Dropping a folder on the box below it does the same.', '打開 Windows 資料夾選擇器，揀工作資料夾，唔使打字。將資料夾拖落下面個格都得。'],
    steps: [['Press Browse.', '撳「瀏覽」。'], ['Pick a folder and confirm.', '揀一個資料夾再確認。'], ['The box fills in and the setting is saved.', '個格會填好，設定會儲存。']],
    example: { try: ['Press the sample button.', '撳樣本掣。'], expect: ['A sample folder fills the box.', '樣本資料夾填入個格。'] },
    play: { kind: 'button', buttonText: ['Browse', '瀏覽'], result: () => ok('Sample: D:\Lockbox chosen; the work folder is saved.', '樣本：揀咗 D:\Lockbox；工作資料夾已儲存。') },
  };
  G['path-drop'] = {
    target: '.path-drop', each: true, name: ['Drop helper', '拖放位'],
    what: ['Drop one folder (or one file, for a file box) here to fill the path beside it. The wrong kind, several items or a path that does not exist are refused with the reason, and the box keeps its value.', '將一個資料夾（檔案格就係一個檔案）拖落嚟，就會填好旁邊嘅路徑。拖錯類型、拖幾樣嘢或者路徑唔存在都會被拒絕，講埋原因，個格保持原狀。'],
    steps: [['Drag a folder or file from File Explorer over the dashed box.', '由檔案總管拖個資料夾或檔案去虛線框。'], ['It lights up; let go.', '佢會亮起；放手。'], ['Green means the path is set; red says why it was not.', '綠色即係填好；紅色會講點解冇填。']],
    example: { try: ['Pick "a file" in the sample on a folder box.', '喺資料夾格嘅樣本揀「一個檔案」。'], expect: ['"This box takes a folder, not a file."', '「呢個格要資料夾，唔係檔案。」'] },
    play: { kind: 'select', label: ['Sample drop on a folder box', '樣本：拖落資料夾格'], sample: 'folder', options: [['folder', ['One folder', '一個資料夾']], ['file', ['A file', '一個檔案']], ['two', ['Two folders', '兩個資料夾']]],
      result: (v) => (v === 'folder' ? ok('Path set: D:\Installers\Tool', '路徑已填：D:\Installers\Tool') : v === 'file' ? bad('Not used: This box takes a folder, not a file. The box was not changed.', '冇用到：呢個格要資料夾，唔係檔案。個格冇改。') : bad('Not used: Drop only one item. The box was not changed.', '冇用到：一次淨係拖一樣嘢。個格冇改。')) },
  };
})();
