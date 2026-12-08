'use strict';
// Info-button guides for the shared classroom mode tile and its dialog. The text never uses the
// mode's shipped name or names what the mode hides, because these guides are also shown while the
// mode is on and after it has been renamed. Playgrounds use sample values only; nothing here reads
// or changes the real setting, the shared record or Credential Manager.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  const btn = (en, yue) => ({ kind: 'button', label: ['Try it on a sample', '用樣本試吓'], result: () => ok(en, yue) });
  const bytes = (s) => unescape(encodeURIComponent(s)).length;
  const nameSample = (v) => {
    const n = String(v || '').trim();
    if (!n) return bad('Refused: the name cannot be empty.', '唔得：名唔可以空白。');
    if (bytes(n) > 128) return bad(`Too long: ${bytes(n)} of 128 bytes.`, `太長：${bytes(n)}／128 位元組。`);
    if (/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/.test(n)) return bad('Refused: control and text-direction characters are not allowed.', '唔得：唔可以用控制字元或者文字方向字元。');
    return ok(`Every app would show "${n}" on the switch, in its help and in notifications.`, `所有 App 嘅掣、說明同通知都會顯示「${n}」。`);
  };
  const pinSample = (v) => {
    const p = String(v || '');
    return /^\d{4,32}$/.test(p) ? ok(`Accepted: a ${p.length}-digit PIN.`, `接受：${p.length} 位數 PIN。`) : bad('A PIN is 4 to 32 digits and nothing else.', 'PIN 係 4 至 32 個數字，唔可以有其他字。');
  };
  const passwordSample = (v) => {
    const n = bytes(String(v || ''));
    return n >= 8 && n <= 1024 ? ok(`Accepted: ${n} bytes.`, `接受：${n} 位元組。`) : bad('A password is 8 to 1,024 bytes.', '密碼要 8 至 1,024 位元組。');
  };
  const waitSample = (v) => {
    const n = Number(v);
    if (n < 5) return ok(`${n} wrong in a row: no wait yet. The fifth wrong answer starts a 30 second wait.`, `連續錯 ${n} 次：未使等。第五次錯開始要等 30 秒。`);
    const s = Math.min(900, 30 * 2 ** (n - 5));
    return ok(`${n} wrong in a row: wait ${s >= 60 ? `${s / 60} minutes` : `${s} seconds`} before the next try.`, `連續錯 ${n} 次：要等 ${s >= 60 ? `${s / 60} 分鐘` : `${s} 秒`} 先可以再試。`);
  };

  Object.assign(G, {
    'school-on': {
      target: '#school-on', name: ['Turn the mode on', '開呢個模式'], covers: ['school-tile'],
      what: ['Turns the shared classroom switch on in this app and in every other Ding Ding Projects app at the same moment. The app then shows English with plain messages. If no PIN or password is set yet, you are asked to choose one first, because one is needed to turn it off again.', '即刻喺呢個 App 同所有其他 Ding Ding Projects App 一齊開共用嘅課室掣。App 之後會用英文同正經訊息。未設 PIN 或者密碼嘅話會先叫你揀一個，因為熄返要用。'],
      steps: [['Choose the button with the mode\'s name.', '撳有模式名嘅掣。'], ['Set a PIN or password if asked; the mode turns on straight after.', '如果叫你設 PIN 或者密碼就設，設好即刻開。']],
      example: { try: ['Try the sample.', '試吓樣本。'], expect: ['Every Ding Ding Projects app switches at once.', '所有 Ding Ding Projects App 一齊轉。'] },
      play: btn('The shared record would be written with "enabled": true and a new revision. Every running Ding Ding Projects app watching it would switch within half a second.', '共用記錄會寫入 "enabled": true 同新版本號。所有睇緊佢嘅 Ding Ding Projects App 半秒內就會轉。'),
    },
    'school-off': {
      target: '#school-off', name: ['Turn the mode off', '熄呢個模式'],
      what: ['Asks for the shared PIN or password, checks it on this computer against the salted value in Windows Credential Manager, then turns the mode off everywhere. Your earlier choices come straight back. After five wrong answers in a row each try waits longer, up to 15 minutes.', '問你共用嘅 PIN 或者密碼，喺呢部電腦用 Windows 認證管理員入面嘅加鹽值檢查，然後喺所有地方熄咗佢。你之前嘅選擇即刻返嚟。連續錯五次之後，每次要等耐啲，最多 15 分鐘。'],
      steps: [['Choose Turn off and type the PIN or password.', '撳「熄」，輸入 PIN 或者密碼。'], ['A wrong answer says so and keeps the mode on.', '錯咗會講明，模式保持開住。']],
      example: { try: ['Set the sample to 6 wrong answers.', '將樣本設做錯 6 次。'], expect: ['A 60 second wait.', '要等 60 秒。'] },
      play: { kind: 'range', label: ['Wrong answers in a row', '連續錯嘅次數'], sample: 3, min: 0, max: 10, step: 1, result: waitSample },
    },
    'school-rename': {
      target: '#school-rename', name: ['Rename the mode', '幫模式改名'],
      what: ['Gives the mode your own name. Every Ding Ding Projects app then uses only that name on its switch, help, search and notifications. While the mode is on the PIN or password is needed to rename it.', '幫模式改你自己嘅名。所有 Ding Ding Projects App 嘅掣、說明、搜尋同通知之後都淨係用呢個名。開住嘅時候改名要輸入 PIN 或者密碼。'],
      steps: [['Choose Rename and type the new name.', '撳「改名」，打新名。'], ['Save; every app changes its wording at once.', '儲存；所有 App 即刻改字。']],
      example: { try: ['Type an empty name.', '打個空白名。'], expect: ['Refused: the name cannot be empty.', '唔得：名唔可以空白。'] },
      play: { kind: 'text', label: ['Sample name', '樣本名'], sample: 'Class time', result: nameSample },
    },
    'school-answer': {
      target: '#school-answer', name: ['Set or change the PIN or password', '設定或者改 PIN、密碼'],
      what: ['Chooses the one PIN or password shared by every Ding Ding Projects app for turning the mode off. Only a salted check value is kept, in Windows Credential Manager; the answer itself is never stored, logged or shown. Changing it needs the current one.', '揀所有 Ding Ding Projects App 共用、用嚟熄模式嘅 PIN 或者密碼。淨係喺 Windows 認證管理員存加鹽檢查值；答案本身永遠唔會儲存、記錄或者顯示。改要輸入而家嗰個。'],
      steps: [['Choose PIN or password and type it twice.', '揀 PIN 或者密碼，輸入兩次。'], ['Type the current one too when changing it.', '改嘅時候仲要輸入而家嗰個。']],
      example: { try: ['Type 123 as a PIN.', '打 123 做 PIN。'], expect: ['Refused: 4 to 32 digits.', '唔得：要 4 至 32 個數字。'] },
      play: { kind: 'text', label: ['Sample PIN', '樣本 PIN'], sample: '2468', result: pinSample },
    },
    'school-forget': {
      target: '#school-forget', name: ['Remove the PIN or password', '刪除 PIN 或者密碼'],
      what: ['Removes the shared PIN or password from this computer after checking it. Only offered while the mode is off; without one the mode cannot be turned on until a new one is set.', '檢查之後喺呢部電腦刪除共用嘅 PIN 或者密碼。淨係模式熄咗先有得揀；冇咗嘅話，要設過新嘅先可以開模式。'],
      steps: [['Choose Remove and type the PIN or password.', '撳「刪除」，輸入 PIN 或者密碼。'], ['Set a new one any time.', '隨時設過新嘅。']],
      example: { try: ['Try the sample.', '試吓樣本。'], expect: ['The check value is erased.', '檢查值會刪除。'] },
      play: btn('The Credential Manager entry would be erased. The shared record is left as it is.', '認證管理員入面嗰項會刪除。共用記錄唔變。'),
    },
    'school-kind-pin': {
      target: '#school-kind-set', name: ['PIN or password', 'PIN 定密碼'], covers: ['school-kind-pin', 'school-kind-password'],
      what: ['Picks the kind of answer: a PIN of 4 to 32 digits, or a password of 8 to 1,024 bytes. Passkeys are not available in this app yet.', '揀答案種類：4 至 32 個數字嘅 PIN，或者 8 至 1,024 位元組嘅密碼。呢個 App 暫時未有通行密鑰。'],
      steps: [['Pick PIN or Password.', '揀 PIN 或者密碼。'], ['Type the answer in the boxes below.', '喺下面輸入答案。']],
      example: { try: ['Pick Password in the sample.', '喺樣本揀密碼。'], expect: ['At least 8 characters.', '最少 8 個字元。'] },
      play: { kind: 'select', label: ['Sample kind', '樣本種類'], sample: 'pin', options: [['pin', ['PIN', 'PIN']], ['password', ['Password', '密碼']]], result: (v) => (v === 'pin' ? ok('4 to 32 digits, typed on a number pad.', '4 至 32 個數字，用數字鍵盤打。') : ok('8 to 1,024 bytes; any characters.', '8 至 1,024 位元組；乜字元都得。')) },
    },
    'school-name': {
      target: '#school-name', name: ['New name', '新名'],
      what: ['The name every Ding Ding Projects app will show for the mode, 1 to 128 bytes of visible text.', '所有 Ding Ding Projects App 會顯示嘅模式名，1 至 128 位元組嘅可見文字。'],
      steps: [['Type the name.', '打名。'], ['Save.', '儲存。']],
      example: { try: ['Type a name with a hidden direction mark.', '打個有隱藏方向符號嘅名。'], expect: ['Refused.', '唔得。'] },
      play: { kind: 'text', label: ['Sample name', '樣本名'], sample: 'Focus time', result: nameSample },
    },
    'school-current': {
      target: '#school-current', name: ['Current PIN or password', '而家嘅 PIN 或者密碼'],
      what: ['The answer that is set now. It is checked only on this computer and is never stored or shown; wrong answers count toward the wait.', '而家設定咗嘅答案。淨係喺呢部電腦檢查，永遠唔會儲存或者顯示；錯咗會計入等候。'],
      steps: [['Type it exactly.', '準確輸入。'], ['Choose the button at the bottom.', '撳底下個掣。']],
      example: { try: ['Set the sample to 5.', '將樣本設做 5。'], expect: ['A 30 second wait.', '要等 30 秒。'] },
      play: { kind: 'range', label: ['Wrong answers in a row', '連續錯嘅次數'], sample: 5, min: 0, max: 10, step: 1, result: waitSample },
    },
    'school-new': {
      target: '#school-new', name: ['New PIN or password', '新 PIN 或者密碼'],
      what: ['The new answer. It becomes a salted PBKDF2 check value with 600,000 rounds before it is saved, the same layout every Ding Ding Projects app reads.', '新答案。儲存之前會變成 600,000 輪嘅加鹽 PBKDF2 檢查值，所有 Ding Ding Projects App 都讀同一個格式。'],
      steps: [['Type the new answer.', '輸入新答案。'], ['Type it again in the next box.', '喺下一格再輸入一次。']],
      example: { try: ['Type "short" as a password.', '打 "short" 做密碼。'], expect: ['Refused: 8 to 1,024 bytes.', '唔得：要 8 至 1,024 位元組。'] },
      play: { kind: 'text', label: ['Sample password', '樣本密碼'], sample: 'correct horse', result: passwordSample },
    },
    'school-again': {
      target: '#school-again', name: ['Type it again', '再輸入一次'],
      what: ['The same answer once more, so a typing slip cannot lock you out. Nothing is saved unless both boxes match.', '再輸入同一個答案，咁打錯字都唔會鎖死你。兩格一樣先會儲存。'],
      steps: [['Type the same answer.', '輸入同一個答案。'], ['Save.', '儲存。']],
      example: { try: ['Type 2469 against 2468.', '同 2468 比，打 2469。'], expect: ['Not the same; nothing is saved.', '唔一樣；乜都唔儲存。'] },
      play: { kind: 'text', label: ['Sample second entry (first is 2468)', '樣本第二次（第一次係 2468）'], sample: '2468', result: (v) => (String(v) === '2468' ? ok('Both match; it would be saved.', '兩次一樣；會儲存。') : bad('The two entries are not the same.', '兩次輸入唔一樣。')) },
    },
    'school-go': {
      target: '#school-dlg-actions', name: ['Confirm or cancel', '確認或者取消'], covers: ['school-go', 'school-cancel'],
      what: ['Carries out what the dialog is for: saving the answer, turning the mode off, renaming it or removing the answer. Cancel closes the dialog and changes nothing.', '做個對話框要做嘅事：儲存答案、熄模式、改名或者刪除答案。取消就關咗對話框，乜都唔改。'],
      steps: [['Check what the dialog says it will do.', '睇清楚對話框話會做乜。'], ['Choose the button, or Cancel.', '撳個掣，或者取消。']],
      example: { try: ['Try the sample.', '試吓樣本。'], expect: ['A clear result either way.', '點都有清楚結果。'] },
      play: btn('A success closes the dialog and shows a short note; a refusal stays in the dialog and says why.', '成功會關對話框同顯示短訊；拒絕會留喺對話框講原因。'),
    },
  });
})();
