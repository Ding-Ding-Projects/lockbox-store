'use strict';
// Info-button guides for schedules: the Schedules tile in Settings and the schedule editor.
// Same shape as guides.js: [English, Cantonese] text and a playground on sample values only;
// nothing here reads or changes real settings, tokens or addresses.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  const btn = (en, yue) => ({ kind: 'button', label: ['Try it on a sample', '用樣本試吓'], result: () => ok(en, yue) });
  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  // A sample window from "HH:MM-HH:MM", checked at 23:30 and at 06:00, with the same rules as the app.
  const windowSample = (v) => {
    const m = String(v || '').trim().match(/^(\S+)\s*[-–]\s*(\S+)$/);
    if (!m || !TIME.test(m[1]) || !TIME.test(m[2])) return bad('Write it as two 24-hour times, like 21:00-07:00.', '要寫成兩個 24 小時制時間，例如 21:00-07:00。');
    const s = mins(m[1]); const e = mins(m[2]);
    if (s === e) return ok('The same start and end: the whole day, every chosen day.', '開始同結束一樣：揀咗嘅日子成日都係。');
    const at = (x) => (s < e ? x >= s && x < e : x >= s || x < e);
    const yes = (x) => (at(x) ? ['on', '套用'] : ['off', '唔套用']);
    const a = yes(23 * 60 + 30); const b = yes(6 * 60);
    const cross = e < s ? [' It runs past midnight, so it belongs to the day it starts.', '佢會過半夜，所以算係開始嗰日。'] : ['', ''];
    return ok(`At 23:30 it is ${a[0]}; at 06:00 it is ${b[0]}.${cross[0]}`, `23:30 ${a[1]}；06:00 ${b[1]}。${cross[1]}`);
  };
  const dateSample = (v) => {
    const p = String(v || '').trim();
    if (!p) return ok('Empty: no limit on that side.', '空白：嗰邊冇限制。');
    const m = p.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return bad('Use a date like 2026-12-24.', '要用 2026-12-24 咁嘅日期。');
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d.getMonth() !== Number(m[2]) - 1) return bad('That is not a real date.', '冇呢日。');
    return ok(`Counts ${p} itself. A window that starts that evening and ends the next morning still counts as ${p}.`, `包埋 ${p} 嗰日。嗰晚開始、第二朝完嘅時段都算 ${p}。`);
  };
  const urlSample = (v) => {
    let u;
    try { u = new URL(String(v || '').trim()); } catch { return bad('Not a full address: start with https://.', '唔係完整網址：要由 https:// 開始。'); }
    if (u.username || u.password) return bad('Refused: user names or passwords in the address are not allowed.', '唔得：網址入面唔可以有用戶名或者密碼。');
    if (u.hash) return bad('Refused: remove the part after #.', '唔得：刪咗 # 後面嗰段。');
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    if (u.protocol === 'http:' && !local) return bad('Refused: plain http is only allowed for this computer. Use https.', '唔得：普通 http 淨係呢部電腦先用得。請用 https。');
    if (!['http:', 'https:'].includes(u.protocol)) return bad('Only https addresses work.', '淨係 https 網址用得。');
    return ok(`Accepted: ${u.origin}. Redirects are not followed and answers over 64 KB are refused.`, `接受：${u.origin}。唔會跟轉址，超過 64 KB 嘅回應會拒絕。`);
  };
  const entitySample = (v) => {
    const p = String(v || '').trim();
    if (/^(binary_sensor|input_boolean)\.[a-z0-9_]{1,80}$/.test(p)) return ok(`Accepted. The schedule applies only while ${p} reports "on".`, `接受。淨係 ${p} 報「on」先會套用。`);
    if (/^[a-z_]+\./.test(p)) return bad('Only binary_sensor and input_boolean entities are accepted, so the answer is always on or off.', '淨係接受 binary_sensor 同 input_boolean，咁答案一定係 on 或 off。');
    return bad('Write it as domain.name in lower case, like input_boolean.night_mode.', '要用細楷寫成 domain.name，例如 input_boolean.night_mode。');
  };
  const apiSample = (v) => {
    let body;
    try { body = JSON.parse(String(v || '')); } catch { return bad('Not valid JSON.', '唔係有效嘅 JSON。'); }
    if (!body || body.version !== 1 || !body.settings || typeof body.settings !== 'object') return bad('Needs {"version": 1, "settings": {...}}.', '要有 {"version": 1, "settings": {...}}。');
    const allowed = { language: ['en', 'yue', 'both'], theme: ['system', 'light', 'dark'] };
    const okKeys = []; const badKeys = [];
    for (const [k, x] of Object.entries(body.settings)) {
      const fine = allowed[k] ? allowed[k].includes(x)
        : ['motion', 'sounds', 'dialogEmoji'].includes(k) ? typeof x === 'boolean'
          : ['funnyEn', 'funnyYue'].includes(k) ? Number.isInteger(x) && x >= 1 && x <= 5
            : k === 'accent' ? /^#[0-9a-f]{6}$/i.test(String(x))
              : k === 'displayName' ? typeof x === 'string' && x.trim().length > 0 && x.length <= 60 : false;
      (fine ? okKeys : badKeys).push(k);
    }
    if (badKeys.length) return bad(`Refused as a whole: invalid ${badKeys.join(', ')}. The last good answer stays.`, `成個拒絕：${badKeys.join('、')} 唔啱。保留上次正確嘅答案。`);
    if (!okKeys.length) return bad('The answer sets nothing.', '個答案乜都冇設定。');
    return ok(`Accepted: ${okKeys.join(', ')}.`, `接受：${okKeys.join('、')}。`);
  };
  const keep = (name, yue) => ({ kind: 'select', label: [`Sample ${name}`, `樣本${yue}`], sample: '', options: [['', ['Keep', '保持']], ['on', ['On', '開']], ['off', ['Off', '關']]], result: (v) => (v ? ok(`During the schedule ${name} is ${v}; afterwards your own choice comes back.`, `排程期間${yue}${v === 'on' ? '開' : '關'}；完咗就返你自己嘅選擇。`) : ok(`Keep: the schedule leaves ${name} alone.`, `保持：排程唔郁${yue}。`)) });

  Object.assign(G, {
    'sc-list': {
      target: '#sc-list', name: ['Your schedules', '你嘅排程'], covers: ['sc-tile'],
      what: ['Lists every schedule with its times, days and source, whether it is applying now and when it next starts or ends. Each row has an on/off switch, Edit, Move up, Move down and Remove. When two schedules set the same setting at once, the lower one wins.', '列出每個排程嘅時間、日子同來源，而家有冇套用，同下次幾時開始或者完。每行有開關、改、向上、向下同刪除。兩個排程同時設定同一樣嘢，下面嗰個優先。'],
      steps: [['Read the status line under a schedule to see what it is doing.', '睇排程下面嗰行狀態就知佢做緊乜。'], ['Use the arrows to put the schedule that should win lower down.', '用箭咀將應該優先嘅排程擺低啲。']],
      example: { try: ['A night schedule sets dark; a weekend one below it sets light. Try the sample.', '夜晚排程設深色，下面週末排程設淺色。試吓樣本。'], expect: ['On a Saturday night, light wins because it is lower.', '星期六晚，淺色優先，因為佢喺下面。'] },
      play: btn('Saturday 23:00: both apply, so the theme is light (the lower schedule) and the language from the night schedule stays, because the weekend one does not set it.', '星期六 23:00：兩個都套用，主題係淺色（下面嗰個），語言就用夜晚排程嘅，因為週末嗰個冇設。'),
    },
    'sc-add': {
      target: '#sc-add', name: ['Add a schedule', '加排程'],
      what: ['Opens the schedule editor with a sample night window (21:00 until 07:00, every day). Up to 50 schedules can be kept.', '打開排程編輯器，預設夜晚時段（21:00 到 07:00，每日）。最多可以有 50 個排程。'],
      steps: [['Choose Add a schedule.', '撳「加排程」。'], ['Name it, set the times, choose what changes, then Save.', '改名、設時間、揀要改乜，然後儲存。']],
      example: { try: ['Try the sample.', '試吓樣本。'], expect: ['The editor opens with 21:00 until 07:00.', '編輯器打開，時間係 21:00 到 07:00。'] },
      play: btn('The editor would open with a new night window. Nothing is saved until you choose Save.', '編輯器會打開一個新夜晚時段。撳「儲存」之前乜都唔會儲存。'),
    },
    'sc-refresh': {
      target: '#sc-refresh', name: ['Check sources now', '即刻檢查來源'],
      what: ['Asks every Home Assistant switch and settings address at once instead of waiting for the next regular check, then updates which schedules apply.', '即刻問每個 Home Assistant 開關同設定網址，唔使等下次定時檢查，然後更新邊個排程套用。'],
      steps: [['Choose Check sources now.', '撳「即刻檢查來源」。'], ['Read each schedule\'s status line for the answer or the reason it failed.', '睇每個排程嘅狀態行，知道答案或者失敗原因。']],
      example: { try: ['Try the sample.', '試吓樣本。'], expect: ['Each source is asked once.', '每個來源問一次。'] },
      play: btn('Each source would be asked once. A failed one keeps its last good answer, except a refused token, which stops that schedule until it is fixed.', '每個來源會問一次。失敗嘅會保留上次正確答案，除非權杖被拒，咁嗰個排程會停到修好為止。'),
    },
    'sc-every': {
      target: '#sc-every', name: ['Check sources every', '檢查來源嘅間隔'],
      what: ['Sets how often Home Assistant switches and settings addresses are asked, from 1 to 60 minutes. Time windows themselves are checked every 20 seconds whatever this says.', '設定幾耐問一次 Home Assistant 開關同設定網址，1 至 60 分鐘。時段本身唔理呢個設定，每 20 秒檢查一次。'],
      steps: [['Pick an interval.', '揀間隔。'], ['It takes effect at once and is saved with your settings.', '即刻生效，同設定一齊儲存。']],
      example: { try: ['Pick 1 minute in the sample.', '喺樣本揀 1 分鐘。'], expect: ['Sources are asked every minute.', '每分鐘問一次來源。'] },
      play: { kind: 'select', label: ['Sample interval', '樣本間隔'], sample: '5', options: [['1', ['1 min', '1 分鐘']], ['5', ['5 min', '5 分鐘']], ['60', ['60 min', '60 分鐘']]], result: (v) => ok(`Sources would be asked every ${v} minute${v === '1' ? '' : 's'}; about ${Math.round(1440 / Number(v))} checks a day per source.`, `每 ${v} 分鐘問一次來源；每個來源每日大約 ${Math.round(1440 / Number(v))} 次。`) },
    },
    'sc-label': {
      target: '#sc-label', name: ['Schedule name', '排程名'],
      what: ['The name shown in the list, in notifications and in the "Applying now" line. Required, up to 60 characters.', '喺清單、通知同「而家套用緊」嗰行顯示嘅名。一定要填，最多 60 個字。'],
      steps: [['Type a short name, like Night mode.', '打個短名，例如「夜晚模式」。'], ['Save the schedule.', '儲存排程。']],
      example: { try: ['Leave the sample empty.', '樣本留空。'], expect: ['Refused: a name is required.', '唔得：一定要有名。'] },
      play: { kind: 'text', label: ['Sample name', '樣本名'], sample: 'Night mode', result: (v) => { const n = String(v || '').trim(); return !n ? bad('Refused: give the schedule a name.', '唔得：要幫排程改名。') : n.length > 60 ? bad(`Too long: ${n.length} of 60.`, `太長：${n.length}／60。`) : ok(`Shown as "${n}".`, `會顯示做「${n}」。`); } },
    },
    'sc-enabled': {
      target: '#sc-enabled', name: ['Schedule on or off', '排程開關'],
      what: ['Turns one schedule off without deleting it. An off schedule never applies, and the list says so. The switch on each row of the list does the same.', '關咗一個排程但唔刪佢。關咗嘅排程唔會套用，清單會寫明。清單每行嘅開關都係一樣。'],
      steps: [['Switch it off to pause the schedule.', '關咗就暫停排程。'], ['Switch it back on any time.', '隨時再開返。']],
      example: { try: ['Switch the sample off.', '將樣本關咗。'], expect: ['The schedule is kept but never applies.', '排程保留，但唔會套用。'] },
      play: { kind: 'switch', label: ['Sample switch', '樣本開關'], sample: true, result: (v) => (v ? ok('On: applies in its window.', '開：喺時段入面套用。') : ok('Off: kept, never applied.', '關：保留，唔會套用。')) },
    },
    'sc-start-time': {
      target: '#sc-time-pair', name: ['From and until', '由同到'], covers: ['sc-start-time', 'sc-end-time'],
      what: ['The daily time window in this computer\'s time zone, in 24-hour time. An end before the start runs past midnight; the same start and end means the whole day.', '每日時段，跟呢部電腦時區，24 小時制。結束早過開始就會過半夜；開始同結束一樣即係成日。'],
      steps: [['Set From.', '設「由」。'], ['Set Until; it may be earlier than From for a window that crosses midnight.', '設「到」；跨半夜嘅時段可以早過「由」。']],
      example: { try: ['Type 21:00-07:00 in the sample.', '喺樣本打 21:00-07:00。'], expect: ['On at 23:30 and at 06:00; it belongs to the day it starts.', '23:30 同 06:00 都套用；算係開始嗰日。'] },
      play: { kind: 'text', label: ['Sample window', '樣本時段'], sample: '21:00-07:00', result: windowSample },
    },
    'sc-start-date': {
      target: '#sc-date-pair', name: ['First and last day', '第一日同最後一日'], covers: ['sc-start-date', 'sc-end-date'],
      what: ['Optional dates that limit the schedule, both included. A window that crosses midnight counts as the day it starts. Leave both empty for no limit.', '可以唔填嘅日期，限制排程，兩日都包埋。跨半夜嘅時段算開始嗰日。兩個都留空就冇限制。'],
      steps: [['Pick a first day, a last day, both or neither.', '揀第一日、最後一日、兩個或者都唔揀。'], ['The last day cannot be before the first.', '最後一日唔可以早過第一日。']],
      example: { try: ['Type 2026-02-30 in the sample.', '喺樣本打 2026-02-30。'], expect: ['Refused: not a real date.', '唔得：冇呢日。'] },
      play: { kind: 'text', label: ['Sample date', '樣本日期'], sample: '2026-12-24', result: dateSample },
    },
    'sc-every-day': {
      target: '#sc-days', name: ['Every day or some days', '每日定某啲日子'], covers: ['sc-every-day', 'sc-some-days', 'sc-day-0', 'sc-day-1', 'sc-day-2', 'sc-day-3', 'sc-day-4', 'sc-day-5', 'sc-day-6'],
      what: ['Chooses which weekdays a window may start on. Pick Every day, or Only these days and tick at least one. Ticking all seven is the same as Every day.', '揀時段可以喺星期幾開始。揀「每日」，或者「淨係呢啲日子」再剔最少一日。七日都剔即係「每日」。'],
      steps: [['Choose Every day or Only these days.', '揀「每日」或者「淨係呢啲日子」。'], ['Tick the days; a Friday night window ending Saturday morning needs only Friday.', '剔日子；星期五晚到星期六朝嘅時段淨係要剔星期五。']],
      example: { try: ['Choose weekends in the sample.', '喺樣本揀週末。'], expect: ['Applies on Saturday and Sunday windows only.', '淨係星期六同日嘅時段套用。'] },
      play: { kind: 'select', label: ['Sample days', '樣本日子'], sample: 'all', options: [['all', ['Every day', '每日']], ['weekend', ['Sat and Sun', '六同日']], ['none', ['No day ticked', '冇剔日子']]], result: (v) => (v === 'none' ? bad('Refused: choose every day or at least one weekday.', '唔得：揀每日或者最少一日。') : v === 'weekend' ? ok('Starts only on Saturday and Sunday.', '淨係星期六同日開始。') : ok('Starts every day.', '每日開始。')) },
    },
    'sc-src-local': {
      target: '#sc-src', name: ['Where the settings come from', '設定由邊度嚟'], covers: ['sc-src-local', 'sc-src-ha', 'sc-src-api'],
      what: ['Chosen here applies the settings below in the window. Home Assistant switch applies them only while a switch is on. A settings address takes the settings from your own JSON address instead.', '「喺呢度揀」喺時段入面套用下面嘅設定。「Home Assistant 開關」淨係開關開住先套用。「設定網址」就由你自己嘅 JSON 網址攞設定。'],
      steps: [['Pick a source.', '揀來源。'], ['Fill in the box that appears for Home Assistant or an address.', '填 Home Assistant 或者網址出現嘅格。']],
      example: { try: ['Pick Home Assistant in the sample.', '喺樣本揀 Home Assistant。'], expect: ['It waits for the switch before applying.', '佢會等開關先套用。'] },
      play: { kind: 'select', label: ['Sample source', '樣本來源'], sample: 'local', options: [['local', ['Chosen here', '喺呢度揀']], ['ha', ['Home Assistant', 'Home Assistant']], ['api', ['Settings address', '設定網址']]], result: (v) => (v === 'ha' ? ok('In the window, applies only after Home Assistant says the switch is on.', '時段入面，Home Assistant 話開關開咗先套用。') : v === 'api' ? ok('In the window, applies whatever the address last answered, if it was valid.', '時段入面，套用網址上次有效嘅答案。') : ok('Applies the chosen settings for the whole window.', '成個時段套用揀咗嘅設定。')) },
    },
    'sc-ha-url': {
      target: '#sc-ha-url', name: ['Home Assistant address', 'Home Assistant 網址'],
      what: ['The address of your Home Assistant, like https://homeassistant.local:8123. Plain http is allowed only for this computer; the token is sent only to this exact address.', '你嘅 Home Assistant 網址，例如 https://homeassistant.local:8123。普通 http 淨係呢部電腦先用得；權杖淨係會傳去呢個網址。'],
      steps: [['Paste the address you open Home Assistant with.', '貼你打開 Home Assistant 用嘅網址。'], ['Save; the first check runs straight away.', '儲存；第一次檢查即刻進行。']],
      example: { try: ['Type http://homeassistant.lan:8123 in the sample.', '喺樣本打 http://homeassistant.lan:8123。'], expect: ['Refused: use https on the network.', '唔得：網絡上要用 https。'] },
      play: { kind: 'text', label: ['Sample address', '樣本網址'], sample: 'https://homeassistant.local:8123', result: urlSample },
    },
    'sc-ha-entity': {
      target: '#sc-ha-entity', name: ['Entity', '實體'],
      what: ['The Home Assistant switch to follow: a binary_sensor or input_boolean, such as input_boolean.night_mode. Its state is read; nothing is ever changed in Home Assistant.', '要跟嘅 Home Assistant 開關：binary_sensor 或者 input_boolean，例如 input_boolean.night_mode。只會讀佢嘅狀態，唔會改 Home Assistant 任何嘢。'],
      steps: [['Copy the entity ID from Home Assistant.', '由 Home Assistant 複製實體 ID。'], ['Paste it here.', '貼喺呢度。']],
      example: { try: ['Type light.kitchen in the sample.', '喺樣本打 light.kitchen。'], expect: ['Refused: only on/off helper entities.', '唔得：淨係開關類實體。'] },
      play: { kind: 'text', label: ['Sample entity', '樣本實體'], sample: 'input_boolean.night_mode', result: entitySample },
    },
    'sc-ha-token': {
      target: '#sc-ha-token', name: ['Long-lived access token', '長期存取權杖'], covers: ['sc-ha-forget'],
      what: ['A token you create in your Home Assistant profile. It is kept encrypted on this computer for that address only, never shown again, never logged. Leave the box empty to keep a saved one; Forget deletes it.', '喺 Home Assistant 個人資料整嘅權杖。佢淨係為嗰個網址喺呢部電腦加密保存，唔會再顯示，唔會記錄。留空就保留已儲存嘅；「刪除」會刪咗佢。'],
      steps: [['In Home Assistant, open your profile, then Security, then create a long-lived token.', '喺 Home Assistant 打開個人資料，再去安全，建立長期權杖。'], ['Paste it here and Save.', '貼喺呢度再儲存。']],
      example: { try: ['Try the sample.', '試吓樣本。'], expect: ['A sample token is never sent anywhere.', '樣本權杖唔會傳去任何地方。'] },
      play: btn('In the real editor the token would be encrypted and saved for that address only. A refused token stops the schedule and says so; this sample sends nothing.', '真正編輯器會將權杖加密，淨係為嗰個網址儲存。權杖被拒就會停咗排程並講明；呢個樣本乜都冇傳出去。'),
    },
    'sc-api-url': {
      target: '#sc-api-url', name: ['Settings address', '設定網址'],
      what: ['An address you run that answers with JSON naming the settings to use. Every value is checked against the same fixed list as the editor; one invalid value refuses the whole answer.', '你自己嘅網址，用 JSON 答要用嘅設定。每個值都會對住同編輯器一樣嘅固定清單檢查；有一個唔啱就成個答案拒絕。'],
      steps: [['Paste the address.', '貼網址。'], ['Make it answer {"version": 1, "settings": {...}}.', '令佢答 {"version": 1, "settings": {...}}。']],
      example: { try: ['Type {"version":1,"settings":{"theme":"dark","volume":9}} in the sample.', '喺樣本打 {"version":1,"settings":{"theme":"dark","volume":9}}。'], expect: ['Refused as a whole because volume is not allowed.', '成個拒絕，因為 volume 唔准。'] },
      play: { kind: 'textarea', label: ['Sample answer', '樣本答案'], sample: '{"version": 1, "settings": {"theme": "dark", "language": "yue"}}', rows: 3, result: apiSample },
    },
    'sc-v-language': {
      target: '#sc-v-language', name: ['Scheduled language', '排程語言'],
      what: ['The language during the schedule: English, Cantonese or both, or Keep. Settings keeps showing your own choice; the window title and screens follow the schedule.', '排程期間嘅語言：英文、廣東話、兩樣，或者保持。設定頁照樣顯示你自己嘅選擇；視窗標題同畫面跟排程。'],
      steps: [['Pick a language or Keep.', '揀語言或者保持。'], ['Save.', '儲存。']],
      example: { try: ['Pick Cantonese.', '揀廣東話。'], expect: ['Screens switch to Cantonese in the window.', '時段入面畫面轉廣東話。'] },
      play: { kind: 'select', label: ['Sample language', '樣本語言'], sample: 'yue', options: [['', ['Keep', '保持']], ['en', ['English', '英文']], ['yue', ['Cantonese', '廣東話']], ['both', ['Both', '兩樣']]], result: (v) => (v ? ok(`In the window the app shows ${v === 'yue' ? 'Cantonese' : v === 'en' ? 'English' : 'both languages'}.`, `時段入面 app 會顯示${v === 'yue' ? '廣東話' : v === 'en' ? '英文' : '兩種語言'}。`) : ok('Keep: language is not touched.', '保持：唔改語言。')) },
    },
    'sc-v-theme': {
      target: '#sc-v-theme', name: ['Scheduled theme', '排程主題'],
      what: ['The theme during the schedule: System, Light or Dark, or Keep. A favourite for a night schedule.', '排程期間嘅主題：跟系統、淺色、深色，或者保持。夜晚排程最啱用。'],
      steps: [['Pick a theme or Keep.', '揀主題或者保持。'], ['Save.', '儲存。']],
      example: { try: ['Pick Dark.', '揀深色。'], expect: ['Dark in the window, your own theme afterwards.', '時段入面深色，之後返你自己嘅主題。'] },
      play: { kind: 'select', label: ['Sample theme', '樣本主題'], sample: 'dark', options: [['', ['Keep', '保持']], ['light', ['Light', '淺色']], ['dark', ['Dark', '深色']]], result: (v) => (v ? ok(`The ${v} theme in the window.`, `時段入面用${v === 'dark' ? '深色' : '淺色'}。`) : ok('Keep: theme is not touched.', '保持：唔改主題。')) },
    },
    'sc-v-motion': { target: '#sc-v-motion', name: ['Scheduled motion', '排程動畫'], what: ['Turns animations on or off during the schedule. Your system\'s reduce-motion setting always wins.', '排程期間開或者關動畫。系統嘅減少動畫設定永遠優先。'], steps: [['Pick On, Off or Keep.', '揀開、關或者保持。'], ['Save.', '儲存。']], example: { try: ['Pick Off.', '揀關。'], expect: ['No animations in the window.', '時段入面冇動畫。'] }, play: keep('motion', '動畫') },
    'sc-v-sounds': { target: '#sc-v-sounds', name: ['Scheduled sounds', '排程聲效'], what: ['Turns action sounds on or off during the schedule, for example silent at night.', '排程期間開或者關動作聲效，例如夜晚靜音。'], steps: [['Pick On, Off or Keep.', '揀開、關或者保持。'], ['Save.', '儲存。']], example: { try: ['Pick Off.', '揀關。'], expect: ['Silent in the window.', '時段入面冇聲。'] }, play: keep('sounds', '聲效') },
    'sc-v-dialogEmoji': { target: '#sc-v-dialogEmoji', name: ['Scheduled dialog emoji', '排程對話框表情'], what: ['Shows or hides the emoji on dialog titles during the schedule.', '排程期間顯示或者隱藏對話框標題嘅表情。'], steps: [['Pick On, Off or Keep.', '揀開、關或者保持。'], ['Save.', '儲存。']], example: { try: ['Pick Off.', '揀關。'], expect: ['Plain dialog titles in the window.', '時段入面對話框標題冇表情。'] }, play: keep('dialog emoji', '對話框表情') },
    'sc-v-funnyEn': {
      target: '#sc-v-funnyEn', name: ['Scheduled funny levels', '排程搞笑程度'], covers: ['sc-v-funnyYue'],
      what: ['Sets how playful messages are during the schedule, 1 (serious) to 5, separately for English and Cantonese. Facts in messages are never changed.', '排程期間訊息有幾搞笑，1（認真）到 5，英文同廣東話分開。訊息入面嘅事實唔會改。'],
      steps: [['Pick a level or Keep for each language.', '每種語言揀程度或者保持。'], ['Save.', '儲存。']],
      example: { try: ['Pick 1.', '揀 1。'], expect: ['Serious messages in the window.', '時段入面訊息認真。'] },
      play: { kind: 'range', label: ['Sample level', '樣本程度'], sample: 1, min: 1, max: 5, result: (v) => ok(v === 1 ? 'Level 1: plain, serious wording.' : `Level ${v}: more playful wording, same facts.`, v === 1 ? '程度 1：平實認真。' : `程度 ${v}：搞笑啲，事實一樣。`) },
    },
    'sc-v-accent-on': {
      target: '#sc-v-accent-on', name: ['Scheduled accent colour', '排程主題顏色'], covers: ['sc-v-accent'],
      what: ['Turn the switch on to use a different accent colour during the schedule, then pick the colour. Off leaves your accent alone.', '開咗個開關，排程期間就用另一個主題顏色，再揀顏色。關咗就唔改。'],
      steps: [['Switch it on.', '開咗佢。'], ['Pick a colour.', '揀顏色。']],
      example: { try: ['Type #ff6f00 in the sample.', '喺樣本打 #ff6f00。'], expect: ['An orange accent in the window.', '時段入面橙色主題。'] },
      play: { kind: 'text', label: ['Sample colour', '樣本顏色'], sample: '#ff6f00', result: (v) => (/^#[0-9a-f]{6}$/i.test(String(v).trim()) ? ok(`Accent ${String(v).trim().toLowerCase()} in the window.`, `時段入面主題顏色 ${String(v).trim().toLowerCase()}。`) : bad('Use a colour like #ff6f00.', '要用 #ff6f00 咁嘅顏色。')) },
    },
    'sc-v-name': {
      target: '#sc-v-name', name: ['Scheduled app name', '排程 App 名'],
      what: ['A different app name for the window title and screens during the schedule. Leave empty to keep your own name.', '排程期間視窗標題同畫面用另一個 App 名。留空就保持你自己嘅名。'],
      steps: [['Type a name, up to 60 characters.', '打個名，最多 60 個字。'], ['Save.', '儲存。']],
      example: { try: ['Type Night Store.', '打 Night Store。'], expect: ['The title reads Night Store in the window.', '時段入面標題係 Night Store。'] },
      play: { kind: 'text', label: ['Sample name', '樣本名'], sample: 'Night Store', result: (v) => { const n = String(v || '').trim(); return !n ? ok('Empty: your own name stays.', '空白：保持你自己嘅名。') : n.length > 60 ? bad(`Too long: ${n.length} of 60.`, `太長：${n.length}／60。`) : ok(`The title would read "${n}".`, `標題會係「${n}」。`); } },
    },
    'sc-save': {
      target: '#sc-save', name: ['Save schedule', '儲存排程'], covers: ['sc-cancel'],
      what: ['Checks the whole schedule and saves it, or names the field that needs fixing and puts the cursor there. Cancel closes without saving. Your own settings are never changed by saving a schedule.', '檢查成個排程再儲存，或者講明邊格要改，將游標擺過去。「取消」唔儲存就關。儲存排程唔會改你自己嘅設定。'],
      steps: [['Choose Save.', '撳「儲存」。'], ['Fix any field it points to, then Save again.', '改好佢指出嘅格，再儲存。']],
      example: { try: ['Save with nothing chosen to change.', '乜都冇揀就儲存。'], expect: ['Refused: choose at least one setting.', '唔得：最少揀一樣設定。'] },
      play: btn('With every setting on Keep and the source Chosen here, saving is refused with "Choose at least one setting for this schedule to change."', '全部設定都係保持、來源係喺呢度揀，儲存會被拒：「最少揀一樣設定俾呢個排程改。」'),
    },
  });
})();
