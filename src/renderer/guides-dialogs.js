'use strict';
// Info-button guides for the dialogs: first-run wizard, Docker sign-in, second destination,
// assisted catalog creation, repository picker, test confirmation, screenshot viewer, package
// editor and command palette. Same shape as guides.js; playgrounds only ever use sample values.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  const bad = (en, yue) => ({ ok: false, text: [en, yue] });
  const press = (en, yue) => ({ try: ['Press the sample button.', '撳樣本按鈕。'], expect: [en, yue] });
  const sampleButton = (label, initial, after) => ({ kind: 'button', buttonText: label, initial, result: after });
  const text = (label, sample, result) => ({ kind: 'text', label, sample, result });
  const sw = (sample, result) => ({ kind: 'switch', sample, result });
  const trimmed = (v) => String(v).trim();
  const REPO = /^[a-z0-9]+(?:[._-][a-z0-9]+)*\/[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
  const HOST = /^[a-z0-9.-]+(:\d+)?$/i;
  const GH_REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

  // Field guides that only differ in wording share these builders.
  const registryGuide = (target, where, whereYue) => ({
    target, name: ['Registry', '登記處'],
    what: [`The registry host ${where}, such as docker.io. Only the host name, no https:// or path.`, `${whereYue}嘅登記處主機，例如 docker.io。淨係主機名，唔使 https:// 或路徑。`],
    steps: [['Keep docker.io for Docker Hub, or type your own registry host.', 'Docker Hub 就用 docker.io，否則打你自己嘅登記處主機。'], ['Fill in the rest of the step.', '再填呢一步其餘嘅欄。']],
    example: { try: ['Type "https://docker.io/".', '打「https://docker.io/」。'], expect: ['A note to use the host only.', '提你淨係用主機名。'] },
    play: text(['Sample registry', '樣本登記處'], 'docker.io', (v) => (HOST.test(trimmed(v)) ? ok(`Host ${trimmed(v)}: accepted.`, `主機 ${trimmed(v)}：可以。`) : bad('Use the host only, for example docker.io.', '淨係用主機名，例如 docker.io。'))),
  });
  const repoGuide = (target, where, whereYue) => ({
    target, name: ['Repository', '儲存庫'],
    what: [`The repository ${where}, written owner/name in lower case. Browse lists the ones your sign-in can see.`, `${whereYue}嘅儲存庫，寫法係細楷 擁有者/名稱。「瀏覽」會列出你嘅登入睇到嘅。`],
    steps: [['Type owner/name, or press Browse beside it.', '打 擁有者/名稱，或者撳隔籬嘅「瀏覽」。'], ['Continue to the next step.', '繼續下一步。']],
    example: { try: ['Type "YourName/Catalog".', '打「YourName/Catalog」。'], expect: ['A note to use lower case.', '提你用細楷。'] },
    play: text(['Sample repository', '樣本儲存庫'], 'yourname/catalog', (v) => (REPO.test(trimmed(v)) ? ok('Valid repository.', '儲存庫可以。') : bad('Use owner/name in lower case.', '用細楷 擁有者/名稱。'))),
  });
  const userGuide = (target, where, whereYue) => ({
    target, name: ['Docker ID', 'Docker 帳戶 ID'],
    what: [`Your Docker Hub account name, used ${where}.`, `你嘅 Docker Hub 帳戶名，用嚟${whereYue}。`],
    steps: [['Type your Docker ID, not your email.', '打你嘅 Docker ID，唔係電郵。'], ['Add a personal access token beside it.', '喺隔籬加個人存取權杖。']],
    example: { try: ['Type an email address.', '打一個電郵地址。'], expect: ['A note that a Docker ID has no @.', '提你 Docker ID 冇 @。'] },
    play: text(['Sample Docker ID', '樣本 Docker ID'], 'example', (v) => { const s = trimmed(v); if (!s) return bad('A Docker ID is needed.', '要有 Docker ID。'); return s.includes('@') ? bad('Use the Docker ID, not the email address.', '用 Docker ID，唔好用電郵。') : ok(`Signs in as ${s} (sample).`, `用 ${s} 登入（樣本）。`); }),
  });
  const tokenGuide = (target, scopeEn, scopeYue) => ({
    target, name: ['Personal access token', '個人存取權杖'],
    what: [`A Docker Hub personal access token with ${scopeEn}. It is stored in Windows protected storage and never shown again.`, `有${scopeYue}嘅 Docker Hub 個人存取權杖。會存喺 Windows 受保護儲存，唔會再顯示。`],
    steps: [['Press Create a token on Docker Hub.', '撳「喺 Docker Hub 整權杖」。'], ['Copy the token and paste it here.', '複製權杖貼喺呢度。']],
    example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"A token is needed".', '「要有權杖」。'] },
    play: text(['Sample token (never use a real one here)', '樣本權杖（唔好用真嘅）'], 'dckr_pat_sample', (v) => (String(v) ? ok('A sample token is filled in; it would be stored encrypted.', '填咗樣本權杖；會加密儲存。') : bad('A token is needed.', '要有權杖。'))),
  });
  const makeTokenGuide = (target, forEn, forYue) => ({
    target, name: ['Create a token on Docker Hub', '喺 Docker Hub 整權杖'],
    what: [`Opens the Docker Hub page for personal access tokens in your browser, so you can make one ${forEn} and paste it back.`, `喺瀏覽器打開 Docker Hub 嘅個人存取權杖頁，整一個${forYue}再貼返嚟。`],
    steps: [['Press the link.', '撳條連結。'], ['Create a token with the access this step needs, then paste it.', '整一個有呢步所需權限嘅權杖，再貼返嚟。']],
    example: press('A sample note that the browser would open.', '樣本話你知會打開瀏覽器。'),
    play: sampleButton(['Create a token (sample)', '整權杖（樣本）'], ok('Sample: browser not opened.', '樣本：未打開瀏覽器。'), () => ok('Sample: the browser would open app.docker.com/settings/personal-access-tokens. Nothing opened.', '樣本：會喺瀏覽器打開 app.docker.com/settings/personal-access-tokens。冇打開任何嘢。')),
  });
  const backGuide = (target, where, whereYue) => ({
    target, name: ['Back', '返轉頭'],
    what: [`Goes back one step in ${where}. What you typed is kept.`, `${whereYue}返上一步。打咗嘅嘢會保留。`],
    steps: [['Press Back.', '撳「返轉頭」。'], ['Change the earlier step, then press Next again.', '改返上一步，再撳「下一步」。']],
    example: press('"Step 1 of 3" in the sample.', '樣本寫「3 步之第 1 步」。'),
    play: sampleButton(['Back (sample)', '返轉頭（樣本）'], ok('Sample: step 2 of 3.', '樣本：3 步之第 2 步。'), () => ok('Sample: step 1 of 3. Typed values kept.', '樣本：3 步之第 1 步。打咗嘅嘢保留。')),
  });

  Object.assign(G, {
    // ---------- First-run wizard ----------
    'wiz-roles': {
      target: '#wiz-roles', name: ['Choose a role', '揀角色'],
      what: ['Tells the first-run setup what you came to do: install software from a catalog, publish software to one, or create a new catalog.', '話畀首次設定知你想做咩：由目錄裝軟件、發佈軟件去目錄，或者整個新目錄。'],
      steps: [['Press the role that fits.', '撳啱你嘅角色。'], ['The next step asks only for what that role needs.', '下一步淨係問嗰個角色需要嘅嘢。']],
      example: { try: ['Pick Create a new catalog.', '揀「整個新目錄」。'], expect: ['"Opens the guided catalog creation".', '「打開引導式建立目錄」。'] },
      play: { kind: 'select', sample: 'store', options: [['store', ['Install software', '安裝軟件']], ['builder', ['Publish software', '發佈軟件']], ['create', ['Create a new catalog', '整個新目錄']]],
        result: (v) => (v === 'create' ? ok('Opens the guided catalog creation next.', '下一步打開引導式建立目錄。') : v === 'builder' ? ok('Next: the registry and repository to publish to; ends in the Builder.', '下一步：發佈去嘅登記處同儲存庫；最後去建立器。') : ok('Next: the registry and repository to install from; ends in the Store.', '下一步：由邊個登記處同儲存庫安裝；最後去商店。')) },
    },
    'w-registry': registryGuide('#w-registry', 'that holds your catalog', '放你目錄'),
    'w-repo': repoGuide('#w-repo', 'that holds your catalog', '放你目錄'),
    'wiz-skip': {
      target: '#wiz-skip', name: ['Skip setup', '跳過設定'],
      what: ['Closes the first-run setup without changing anything. You can set the catalog later in Settings or the Store.', '唔改任何嘢就關閉首次設定。之後可以喺設定或者商店設定目錄。'],
      steps: [['Press Skip.', '撳「跳過」。'], ['Open Settings later to connect a catalog.', '之後打開設定連接目錄。']],
      example: press('"Setup closed, nothing changed".', '「設定關咗，冇改任何嘢」。'),
      play: sampleButton(['Skip (sample)', '跳過（樣本）'], ok('Sample: setup open on step 1.', '樣本：設定喺第 1 步。'), () => ok('Sample: setup closed, nothing changed.', '樣本：設定關咗，冇改任何嘢。')),
    },
    'wiz-back': backGuide('#wiz-back', 'the first-run setup', '首次設定'),
    'wiz-next': {
      target: '#wiz-next', name: ['Next', '下一步'],
      what: ['Checks this step and moves to the next one. On the last step it saves your choices and opens the right page.', '檢查呢一步再去下一步。最後一步會儲存你嘅選擇，打開啱嘅頁。'],
      steps: [['Fill in the step.', '填好呢一步。'], ['Press Next; a problem is named before moving on.', '撳「下一步」；有問題會講明先繼續。']],
      example: { try: ['Leave the sample repository empty.', '樣本儲存庫留空。'], expect: ['"Repository is needed" and no move.', '「要有儲存庫」，唔會去下一步。'] },
      play: text(['Sample repository on step 2', '第 2 步嘅樣本儲存庫'], 'yourname/catalog', (v) => (REPO.test(trimmed(v)) ? ok('Moves to step 3: All set.', '去第 3 步：搞掂。') : bad('Repository is needed as owner/name; the step stays open.', '要有 擁有者/名稱 格式嘅儲存庫；留喺呢步。'))),
    },

    // ---------- Docker sign-in ----------
    'si-use': {
      target: '#si-use', name: ['Use this sign-in', '用呢個登入'],
      what: ['Uses the Docker sign-in already saved on this computer (Docker Desktop or docker login). The token stays in the background process and is never shown.', '用呢部電腦已經儲存嘅 Docker 登入（Docker Desktop 或 docker login）。權杖留喺背景程序，唔會顯示。'],
      steps: [['Check the account name and access shown above.', '睇清上面顯示嘅帳戶名同權限。'], ['Press Use this sign-in.', '撳「用呢個登入」。']],
      example: press('"Signed in as example" in the sample.', '樣本寫「用 example 登入咗」。'),
      play: sampleButton(['Use this sign-in (sample)', '用呢個登入（樣本）'], ok('Sample: found example in Docker Desktop.', '樣本：喺 Docker Desktop 搵到 example。'), () => ok('Sample: signed in as example; it can read and write example/catalog. Nothing was saved.', '樣本：用 example 登入咗；可以讀寫 example/catalog。冇儲存任何嘢。')),
    },
    'si-user': userGuide('#si-user', 'to sign in to Docker Hub', '登入 Docker Hub'),
    'si-token': tokenGuide('#si-token', 'read access for installing, or read and write for publishing', '讀取（安裝）或者讀寫（發佈）權限'),
    'si-repo': repoGuide('#si-repo', 'whose access is checked with this sign-in', '用呢個登入檢查權限'),
    'si-make-token': makeTokenGuide('#si-make-token', 'for signing in', '用嚟登入嘅權杖'),
    'si-check': {
      target: '#si-check', name: ['Check and save', '檢查並儲存'],
      what: ['Signs in with the Docker ID and token, checks what they can do with the repository, and saves them only if the check works.', '用 Docker ID 同權杖登入，檢查佢哋對儲存庫可以做咩，檢查成功先儲存。'],
      steps: [['Fill in Docker ID, token and repository.', '填好 Docker ID、權杖同儲存庫。'], ['Press Check and save; the result names the access found.', '撳「檢查並儲存」；結果會講搵到咩權限。']],
      example: press('A sample access result.', '樣本權限結果。'),
      play: sampleButton(['Check and save (sample)', '檢查並儲存（樣本）'], ok('Sample: not checked yet.', '樣本：未檢查。'), () => ok('Sample: example can read and write example/catalog. Nothing was contacted or saved.', '樣本：example 可以讀寫 example/catalog。冇聯絡亦冇儲存任何嘢。')),
    },

    // ---------- Second destination ----------
    'lfs-signin': {
      target: '#lfs-signin', name: ['Sign in with GitHub', '用 GitHub 登入'],
      what: ['Starts the GitHub CLI sign-in in your browser. The token stays in the background process; Lockbox never shows or saves it.', '喺瀏覽器開始 GitHub CLI 登入。權杖留喺背景程序；Lockbox 唔會顯示亦唔會儲存。'],
      steps: [['Press Sign in with GitHub.', '撳「用 GitHub 登入」。'], ['Enter the shown code on the GitHub page and approve.', '喺 GitHub 頁面輸入顯示嘅代碼再批准。'], ['Press Check sign-in.', '撳「檢查登入」。']],
      example: press('A sample one-time code.', '樣本一次性代碼。'),
      play: sampleButton(['Sign in (sample)', '登入（樣本）'], ok('Sample: not signed in.', '樣本：未登入。'), () => ok('Sample code ABCD-1234 would be shown with a link to github.com/login/device. Nothing opened.', '會顯示樣本代碼 ABCD-1234 同 github.com/login/device 連結。冇打開任何嘢。')),
    },
    'lfs-recheck': {
      target: '#lfs-recheck', name: ['Check sign-in', '檢查登入'],
      what: ['Asks the GitHub CLI who is signed in, after you finish signing in or switch accounts.', '登入完或者轉咗帳戶之後，問 GitHub CLI 而家邊個登入咗。'],
      steps: [['Finish signing in on GitHub.', '喺 GitHub 登入完。'], ['Press Check sign-in; the account name appears.', '撳「檢查登入」；會顯示帳戶名。']],
      example: press('"Signed in as example" in the sample.', '樣本寫「用 example 登入咗」。'),
      play: sampleButton(['Check sign-in (sample)', '檢查登入（樣本）'], ok('Sample: unknown.', '樣本：未知。'), () => ok('Sample: signed in to GitHub as example.', '樣本：用 example 登入咗 GitHub。')),
    },
    'lfs-get-gh': {
      target: '#lfs-get-gh', name: ['Get the GitHub CLI', '攞 GitHub CLI'],
      what: ['Shown only when the GitHub CLI is missing: opens its official download page so you can install it, then check again.', '冇 GitHub CLI 先會出現：打開官方下載頁畀你安裝，之後再檢查。'],
      steps: [['Press it and install the GitHub CLI.', '撳佢再安裝 GitHub CLI。'], ['Come back and press Check sign-in.', '返嚟撳「檢查登入」。']],
      example: press('A sample note that the browser would open.', '樣本話你知會打開瀏覽器。'),
      play: sampleButton(['Get the GitHub CLI (sample)', '攞 GitHub CLI（樣本）'], ok('Sample: GitHub CLI not found.', '樣本：搵唔到 GitHub CLI。'), () => ok('Sample: cli.github.com would open in the browser. Nothing opened.', '樣本：會喺瀏覽器打開 cli.github.com。冇打開任何嘢。')),
    },
    'lfs-repo': {
      target: '#lfs-repo', name: ['GitHub repository', 'GitHub 儲存庫'],
      what: ['The private GitHub repository whose release files hold the second copy, written owner/name.', '用嚟放第二份副本嘅私人 GitHub 儲存庫（喺佢嘅發佈檔案），寫法係 擁有者/名稱。'],
      steps: [['Type owner/name.', '打 擁有者/名稱。'], ['Press Check, or Create private repository if it does not exist.', '撳「檢查」；未有就撳「建立私人儲存庫」。']],
      example: { try: ['Type "lockbox-vault" without an owner.', '打「lockbox-vault」，唔加擁有者。'], expect: ['A note that owner/name is needed.', '提你要 擁有者/名稱。'] },
      play: text(['Sample GitHub repository', '樣本 GitHub 儲存庫'], 'yourname/lockbox-vault', (v) => (GH_REPO.test(trimmed(v)) ? ok('Valid GitHub repository name.', 'GitHub 儲存庫名可以。') : bad('Use owner/name, for example yourname/lockbox-vault.', '用 擁有者/名稱，例如 yourname/lockbox-vault。'))),
    },
    'lfs-check': {
      target: '#lfs-check', name: ['Check the repository', '檢查儲存庫'],
      what: ['Checks that the GitHub repository exists, is private, and that your sign-in can write releases to it. A public repository is refused.', '檢查 GitHub 儲存庫存在、係私人，同埋你嘅登入可以寫發佈。公開儲存庫會被拒絕。'],
      steps: [['Type the repository.', '打儲存庫。'], ['Press Check; the facts list shows what was found.', '撳「檢查」；事實清單會顯示搵到咩。']],
      example: { try: ['Turn "public" on in the sample.', '喺樣本開「公開」。'], expect: ['"Refused: the repository is public".', '「拒絕：儲存庫係公開」。'] },
      play: sw(false, (pub) => (pub ? bad('Refused: the repository is public. Only private repositories are used.', '拒絕：儲存庫係公開。淨係用私人儲存庫。') : ok('Private, you can write releases: ready (sample).', '私人，你可以寫發佈：準備好（樣本）。'))),
    },
    'lfs-create': {
      target: '#lfs-create', name: ['Create private repository', '建立私人儲存庫'],
      what: ['Creates the named repository on GitHub as private, through your GitHub CLI sign-in.', '用你嘅 GitHub CLI 登入，喺 GitHub 建立呢個名嘅私人儲存庫。'],
      steps: [['Type owner/name.', '打 擁有者/名稱。'], ['Press Create private repository and confirm.', '撳「建立私人儲存庫」再確認。']],
      example: press('A sample "created, private" result.', '樣本結果「建立咗，私人」。'),
      play: sampleButton(['Create (sample)', '建立（樣本）'], ok('Sample: yourname/lockbox-vault does not exist.', '樣本：yourname/lockbox-vault 未存在。'), () => ok('Sample: yourname/lockbox-vault would be created as private. Nothing was created.', '樣本：會建立私人嘅 yourname/lockbox-vault。冇建立任何嘢。')),
    },
    'lfs-enabled': {
      target: 'label:has(> #lfs-enabled)', covers: ['lfs-enabled'], name: ['Copy every new package here', '每個新套件都抄一份去呢度'],
      what: ['When on, publishing also uploads the encrypted package to the GitHub repository in parts of up to 1.5 GB, each checked by size and SHA-256.', '開咗之後，發佈都會將加密套件分成最多 1.5 GB 嘅部分上載去 GitHub 儲存庫，每部分都用大小同 SHA-256 檢查。'],
      steps: [['Check the repository first.', '先檢查儲存庫。'], ['Turn it on and press Save.', '開咗再撳「儲存」。']],
      example: { try: ['Turn the sample on.', '開樣本。'], expect: ['"A 3.2 GB package would go up in 3 parts".', '「3.2 GB 套件會分 3 部分上載」。'] },
      play: sw(false, (on) => (on ? ok('A 3.2 GB package would go up in 3 parts, each checked.', '3.2 GB 套件會分 3 部分上載，逐部分檢查。') : ok('Packages go to the registry only.', '套件淨係上載去登記處。'))),
    },
    'lfs-prefer': {
      target: 'label:has(> #lfs-prefer)', covers: ['lfs-prefer'], name: ['Download from here first', '優先由呢度下載'],
      what: ['When on, installs download from the GitHub copy first. Otherwise the registry is used first and this copy only when the registry copy is missing or unreachable.', '開咗之後，安裝會先由 GitHub 副本下載。否則先用登記處，登記處冇或者連唔到先用呢份。'],
      steps: [['Turn it on if GitHub is faster for you.', 'GitHub 對你快啲就開。'], ['Press Save.', '撳「儲存」。']],
      example: { try: ['Turn the sample on.', '開樣本。'], expect: ['"GitHub first, registry if that fails".', '「先 GitHub，唔得再用登記處」。'] },
      play: sw(false, (on) => (on ? ok('Download order: GitHub first, registry if that fails.', '下載次序：先 GitHub，唔得再用登記處。') : ok('Download order: registry first, GitHub if that fails.', '下載次序：先登記處，唔得再用 GitHub。'))),
    },
    'lfs-save': {
      target: '#lfs-save', name: ['Save the second destination', '儲存第二目的地'],
      what: ['Saves the repository and both switches. Nothing is uploaded until the next publish or Copy everything now.', '儲存儲存庫同兩個開關。要等下次發佈或者「即刻全部複製」先會上載。'],
      steps: [['Set the repository and switches.', '設定好儲存庫同開關。'], ['Press Save.', '撳「儲存」。']],
      example: press('"Saved" in the sample.', '樣本寫「儲存咗」。'),
      play: sampleButton(['Save (sample)', '儲存（樣本）'], ok('Sample: unsaved changes.', '樣本：有未儲存嘅改動。'), () => ok('Sample: saved yourname/lockbox-vault, copy on, GitHub second. Nothing was written.', '樣本：儲存咗 yourname/lockbox-vault，複製開咗，GitHub 排第二。冇寫入任何嘢。')),
    },
    'lfs-copy': {
      target: '#lfs-copy', name: ['Copy everything now', '即刻全部複製'],
      what: ['Copies every package already in the catalog to the GitHub repository now, showing progress and checking each part.', '即刻將目錄入面所有套件複製去 GitHub 儲存庫，顯示進度並逐部分檢查。'],
      steps: [['Save the settings first.', '先儲存設定。'], ['Press Copy everything now and confirm.', '撳「即刻全部複製」再確認。'], ['Watch the progress; each package gets a result line.', '睇住進度；每個套件都有結果。']],
      example: press('A sample copy summary.', '樣本複製摘要。'),
      play: sampleButton(['Copy everything (sample)', '全部複製（樣本）'], ok('Sample catalog: 5 packages.', '樣本目錄：5 個套件。'), () => ok('Sample: 5 packages, 7 parts, all checked by SHA-256. Nothing was uploaded.', '樣本：5 個套件，7 部分，全部用 SHA-256 檢查。冇上載任何嘢。')),
    },

    // ---------- Assisted creation ----------
    'cr-user': userGuide('#cr-user', 'to create the repository and upload the catalog', '建立儲存庫同上載目錄'),
    'cr-token': tokenGuide('#cr-token', 'read, write and delete access', '讀、寫同刪除權限'),
    'cr-registry': registryGuide('#cr-registry', 'where the new catalog is created', '建立新目錄'),
    'cr-make-token': makeTokenGuide('#cr-make-token', 'with read, write and delete access for the new catalog', '有讀、寫同刪除權限、用嚟建立新目錄嘅權杖'),
    'cr-ns': {
      target: '#cr-ns', name: ['Namespace', '命名空間'],
      what: ['The account or organisation that owns the new repository, usually your Docker ID.', '擁有新儲存庫嘅帳戶或者組織，通常係你嘅 Docker ID。'],
      steps: [['Keep your Docker ID, or type an organisation you belong to.', '用你嘅 Docker ID，或者打你所屬嘅組織。'], ['Pick the repository name beside it.', '喺隔籬揀儲存庫名。']],
      example: { try: ['Type "Example".', '打「Example」。'], expect: ['A note to use lower case.', '提你用細楷。'] },
      play: text(['Sample namespace', '樣本命名空間'], 'example', (v) => (/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(trimmed(v)) ? ok(`Owner: ${trimmed(v)}.`, `擁有者：${trimmed(v)}。`) : bad('Use lower-case letters and digits.', '用細楷字母同數字。'))),
    },
    'cr-name': {
      target: '#cr-name', name: ['Repository name', '儲存庫名'],
      what: ['The name of the new repository. Together with the namespace it makes owner/name.', '新儲存庫嘅名。同命名空間一齊組成 擁有者/名稱。'],
      steps: [['Keep "catalog" or type a name.', '用「catalog」或者自己打名。'], ['Check the full name shown.', '睇清顯示嘅完整名。']],
      example: { try: ['Type "Family Apps".', '打「Family Apps」。'], expect: ['A note about capitals and spaces.', '提你唔可以有大楷同空格。'] },
      play: text(['Sample name (namespace: example)', '樣本名（命名空間：example）'], 'catalog', (v) => (/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/.test(trimmed(v)) ? ok(`Full name: example/${trimmed(v)}.`, `完整名：example/${trimmed(v)}。`) : bad('Use lower-case letters, digits, dots, dashes or underscores.', '用細楷字母、數字、點、破折號或者底線。'))),
    },
    'cr-title': {
      target: '#cr-title', name: ['Catalog name', '目錄名'],
      what: ['The friendly name shown at the top of the Store, such as Family apps. It is stored inside the encrypted catalog.', '喺商店頂部顯示嘅名，例如「屋企程式」。會存喺加密目錄入面。'],
      steps: [['Type a name people will recognise.', '打一個大家認得嘅名。'], ['Rename it later in the Builder.', '之後可以喺建立器改名。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"The repository name is used instead".', '「會用儲存庫名代替」。'] },
      play: text(['Sample catalog name', '樣本目錄名'], 'Family apps', (v) => (trimmed(v) ? ok(`The Store heading reads "${trimmed(v)}".`, `商店標題會寫「${trimmed(v)}」。`) : ok('Empty: the repository name is used instead.', '空白：會用儲存庫名代替。'))),
    },
    'cr-vis': {
      target: '#cr-vis', covers: ['cr-vis'], name: ['Visibility', '可見度'],
      what: ['Private means only accounts you add can download the encrypted data. Public means anyone can download it, but only the password opens it.', '私人即係淨係你加嘅帳戶可以下載加密資料。公開即係人人都可以下載，但要密碼先打得開。'],
      steps: [['Pick Private or Public.', '揀「私人」或者「公開」。'], ['For Public, use a long password.', '揀公開就用長密碼。']],
      example: { try: ['Pick Public.', '揀「公開」。'], expect: ['"Anyone can download; only the password opens it".', '「人人都可以下載；要密碼先打得開」。'] },
      play: { kind: 'select', sample: 'private', options: [['private', ['Private', '私人']], ['public', ['Public', '公開']]],
        result: (v) => (v === 'public' ? ok('Anyone can download the encrypted data; only the password opens it. Installers need no sign-in.', '人人都可以下載加密資料；要密碼先打得開。安裝唔使登入。') : ok('Only accounts you add can download; installers sign in with a read token.', '淨係你加嘅帳戶可以下載；安裝要用讀取權杖登入。')) },
    },
    'cr-pw': {
      target: '#cr-pw', name: ['Catalog password', '目錄密碼'],
      what: ['The password that encrypts the new catalog. At least 8 characters; nobody can recover it for you.', '加密新目錄嘅密碼。最少 8 個字；冇人可以幫你搵返。'],
      steps: [['Type a long password or a phrase.', '打一個長密碼或者一句說話。'], ['Type it again below.', '喺下面再打一次。']],
      example: { try: ['Type "short".', '打「short」。'], expect: ['"Too short".', '「太短」。'] },
      play: text(['Sample password (never use a real one here)', '樣本密碼（唔好用真嘅）'], 'Correct horse 42!', (v) => (String(v).length >= 8 ? ok(`${String(v).length} characters: long enough.`, `${String(v).length} 個字：夠長。`) : bad('Too short: at least 8 characters.', '太短：最少 8 個字。'))),
    },
    'cr-pw2': {
      target: '#cr-pw2', name: ['Type the password again', '再打一次密碼'],
      what: ['The same password again, so a typing mistake does not lock you out of your own catalog.', '再打一次同一個密碼，免得打錯字鎖住自己嘅目錄。'],
      steps: [['Type the password again.', '再打一次密碼。'], ['Next stays blocked until both match.', '兩個一樣之前唔可以去下一步。']],
      example: { try: ['Change one letter in the sample.', '改樣本入面一個字母。'], expect: ['"The passwords do not match".', '「兩個密碼唔一樣」。'] },
      play: text(['Sample second entry (first: Correct horse 42!)', '樣本第二次（第一次：Correct horse 42!）'], 'Correct horse 42!', (v) => (String(v) === 'Correct horse 42!' ? ok('Both match.', '兩個一樣。') : bad('The passwords do not match.', '兩個密碼唔一樣。'))),
    },
    'cr-remember': {
      target: 'label.check:has(> #cr-remember)', covers: ['cr-remember'], name: ['Remember the password and token', '記住密碼同權杖'],
      what: ['Keeps the catalog password and token in Windows protected storage on this computer, so the Store unlocks without asking.', '將目錄密碼同權杖存喺呢部電腦嘅 Windows 受保護儲存，商店唔使問就可以解鎖。'],
      steps: [['Tick it on a computer only you use.', '淨係你自己用嘅電腦先剔。'], ['Forget them later in Settings, Saved secrets.', '之後可以喺設定「已儲存嘅密碼」忘記佢哋。']],
      example: { try: ['Turn the sample on.', '開樣本。'], expect: ['"Unlocks without asking on this computer".', '「呢部電腦唔使問就解鎖」。'] },
      play: sw(false, (on) => (on ? ok('Unlocks without asking on this computer; stored encrypted.', '呢部電腦唔使問就解鎖；加密儲存。') : ok('You type the password each time you unlock.', '每次解鎖都要打密碼。'))),
    },
    'cr-back': backGuide('#cr-back', 'catalog creation', '建立目錄'),
    'cr-next': {
      target: '#cr-next', name: ['Next or Create', '下一步或建立'],
      what: ['Checks this step and moves on. On the last step it creates the repository, writes the encrypted catalog and reads it back, one stage at a time.', '檢查呢一步再繼續。最後一步會建立儲存庫、寫入加密目錄再讀返，逐個階段做。'],
      steps: [['Fill in the step.', '填好呢一步。'], ['Press Next; on the summary press Create and watch the stages.', '撳「下一步」；喺摘要撳「建立」再睇各階段。']],
      example: press('The sample stages finish one by one.', '樣本階段逐個完成。'),
      play: sampleButton(['Create (sample)', '建立（樣本）'], ok('Sample summary: example/catalog, private.', '樣本摘要：example/catalog，私人。'), () => ok('Sample stages: repository ✓ access ✓ write and read back ✓. Nothing was created.', '樣本階段：儲存庫 ✓ 權限 ✓ 寫入同讀返 ✓。冇建立任何嘢。')),
    },

    // ---------- Repository picker ----------
    'rp-refresh': {
      target: '#rp-refresh', name: ['Refresh the repository list', '重新載入儲存庫清單'],
      what: ['Asks the registry again for the repositories your sign-in can see.', '再問登記處你嘅登入睇到邊啲儲存庫。'],
      steps: [['Press Refresh.', '撳「重新載入」。'], ['Pick from the updated list.', '喺更新咗嘅清單揀。']],
      example: press('A sample count of repositories.', '樣本儲存庫數目。'),
      play: sampleButton(['Refresh (sample)', '重新載入（樣本）'], ok('Sample: 2 repositories.', '樣本：2 個儲存庫。'), () => ok('Sample: 3 repositories, including the one made a minute ago.', '樣本：3 個儲存庫，包括一分鐘前整嗰個。')),
    },
    'rp-search': (() => {
      const items = ['example/catalog', 'example/created', 'example/tools'];
      return {
        target: '.search-wrap:has(> #rp-search)', covers: ['rp-search', 'rp-regex-btn'], name: ['Search repositories', '搜尋儲存庫'],
        what: ['Filters the repository list as you type. The .* button opens a pattern builder for regular expressions.', '一路打一路篩儲存庫清單。.* 掣會打開正規表達式建立器。'],
        steps: [['Type part of a name.', '打名嘅一部分。'], ['For patterns, press .* and build one.', '要用模式就撳 .* 砌一個。']],
        example: { try: ['Type "/^example\\/c" in the sample.', '喺樣本打「/^example\\/c」。'], expect: ['Only the names starting example/c.', '淨係 example/c 開頭嘅名。'] },
        play: text(['Sample search (a leading / means a pattern)', '樣本搜尋（/ 開頭即係模式）'], 'tools', (q) => {
          const s = String(q); let test;
          if (s.startsWith('/')) { try { const re = new RegExp(s.slice(1), 'i'); test = (x) => re.test(x); } catch (e) { return bad(`Pattern not valid: ${e.message}.`, `模式唔啱：${e.message}。`); } } else test = (x) => x.includes(s.toLowerCase());
          const hit = items.filter(test);
          return ok(`${hit.length} of ${items.length}: ${hit.join(', ') || 'none'}`, `${items.length} 個中 ${hit.length} 個：${hit.join('、') || '冇'}`);
        }),
      };
    })(),
    'rp-tabs': {
      target: '#rp-tabs', covers: ['tabs-in-repo-dlg'], name: ['Repository lists', '儲存庫清單'],
      what: ['Switches between the repositories your sign-in can see and the ones you used recently on this computer.', '喺你登入睇到嘅儲存庫同呢部電腦最近用過嘅之間切換。'],
      steps: [['Press Your repositories or Recent.', '撳「你嘅儲存庫」或者「最近」。'], ['Arrow keys move between the tabs.', '方向鍵可以喺分頁之間移動。']],
      example: { try: ['Pick Recent.', '揀「最近」。'], expect: ['"example/catalog, used today".', '「example/catalog，今日用過」。'] },
      play: { kind: 'select', sample: 'all', options: [['all', ['Your repositories', '你嘅儲存庫']], ['recent', ['Recent', '最近']]],
        result: (v) => (v === 'recent' ? ok('Sample: example/catalog, used today.', '樣本：example/catalog，今日用過。') : ok('Sample: example/catalog, example/created, example/tools.', '樣本：example/catalog、example/created、example/tools。')) },
    },
    'rp-typed': repoGuide('#rp-typed', 'to use when it is not in the list', '清單冇嗰陣用'),
    'rp-new': {
      target: '#rp-new', name: ['Create a catalog', '建立目錄'],
      what: ['Closes the picker and opens the guided catalog creation, for when the repository you want does not exist yet.', '關閉選擇器，打開引導式建立目錄，適合想要嘅儲存庫仲未存在嗰陣。'],
      steps: [['Press Create a catalog.', '撳「建立目錄」。'], ['Follow the four steps.', '跟住四個步驟做。']],
      example: press('A sample note that creation would open.', '樣本話你知會打開建立目錄。'),
      play: sampleButton(['Create a catalog (sample)', '建立目錄（樣本）'], ok('Sample: picker open.', '樣本：選擇器打開咗。'), () => ok('Sample: the guided creation would open on Sign in. Nothing opened.', '樣本：會喺「登入」打開引導式建立。冇打開任何嘢。')),
    },
    'rp-ok': {
      target: '#rp-ok', name: ['Use this repository', '用呢個儲存庫'],
      what: ['Puts the chosen or typed repository into the field that opened the picker.', '將揀咗或者打咗嘅儲存庫填入打開選擇器嗰個欄。'],
      steps: [['Pick a repository or type one.', '揀或者打一個儲存庫。'], ['Press Use this repository.', '撳「用呢個儲存庫」。']],
      example: press('A sample field filled in.', '樣本欄填好咗。'),
      play: sampleButton(['Use this repository (sample)', '用呢個儲存庫（樣本）'], ok('Sample choice: example/created.', '樣本選擇：example/created。'), () => ok('Sample field now reads example/created.', '樣本欄而家係 example/created。')),
    },

    // ---------- Test confirmation ----------
    'td-go': {
      target: '#td-go', name: ['Run the test', '執行測試'],
      what: ['Starts the test install on this computer with the command shown above. It really installs, so use it on a computer where that is fine.', '用上面顯示嘅指令喺呢部電腦開始測試安裝。真係會安裝，要喺可以裝嘅電腦先用。'],
      steps: [['Read the command shown.', '睇清顯示嘅指令。'], ['Press Run the test; the Builder shows its output.', '撳「執行測試」；建立器會顯示輸出。']],
      example: press('A sample started test.', '樣本測試開始咗。'),
      play: sampleButton(['Run the test (sample)', '執行測試（樣本）'], ok('Sample command: npp.8.7.4.Installer.x64.exe /S', '樣本指令：npp.8.7.4.Installer.x64.exe /S'), () => ok('Sample: test started, exit code shown when it ends. Nothing ran.', '樣本：測試開始，完咗會顯示結束碼。冇執行任何嘢。')),
    },

    // ---------- Screenshot viewer ----------
    'shot-prev': {
      target: '#shot-prev', name: ['Previous screenshot', '上一張截圖'],
      what: ['Shows the previous screenshot of this app. The Left arrow key does the same.', '顯示呢個程式嘅上一張截圖。左方向鍵一樣。'],
      steps: [['Press ‹ or the Left arrow key.', '撳 ‹ 或者左方向鍵。'], ['The counter shows which one you are on.', '計數會顯示而家第幾張。']],
      example: press('"1 of 3" in the sample.', '樣本寫「3 張之第 1 張」。'),
      play: sampleButton(['Previous (sample)', '上一張（樣本）'], ok('Sample: 2 of 3.', '樣本：3 張之第 2 張。'), () => ok('Sample: 1 of 3.', '樣本：3 張之第 1 張。')),
    },
    'shot-next': {
      target: '#shot-next', name: ['Next screenshot', '下一張截圖'],
      what: ['Shows the next screenshot of this app. The Right arrow key does the same; after the last it wraps to the first.', '顯示呢個程式嘅下一張截圖。右方向鍵一樣；最後一張之後會返去第一張。'],
      steps: [['Press › or the Right arrow key.', '撳 › 或者右方向鍵。'], ['Close with Escape.', '用 Escape 關閉。']],
      example: press('"1 of 3" again after the last.', '最後一張之後再係「3 張之第 1 張」。'),
      play: sampleButton(['Next (sample)', '下一張（樣本）'], ok('Sample: 3 of 3.', '樣本：3 張之第 3 張。'), () => ok('Sample: 1 of 3 (wrapped round).', '樣本：3 張之第 1 張（轉返頭）。')),
    },

    // ---------- Package editor ----------
    'e-name': {
      target: '#e-name', name: ['Package name', '套件名稱'],
      what: ['The name shown in the Store. Changing it here only edits the catalog entry; nothing is uploaded again.', '喺商店顯示嘅名。喺度改只會改目錄記錄；唔會再上載。'],
      steps: [['Edit the name.', '改名。'], ['Press Save changes.', '撳「儲存改動」。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"A name is needed".', '「要有名」。'] },
      play: text(['Sample name', '樣本名稱'], 'Notepad++', (v) => (trimmed(v) ? ok(`Shown in the Store as "${trimmed(v)}".`, `商店會顯示「${trimmed(v)}」。`) : bad('A name is needed.', '要有名。'))),
    },
    'e-publisher': {
      target: '#e-publisher', name: ['Publisher', '發行商'],
      what: ['Who makes the app, shown under its name. Optional; editing it does not upload anything again.', '邊個整呢個程式，喺名下面顯示。可以唔填；改佢唔會再上載。'],
      steps: [['Edit or clear the publisher.', '改或者清空發行商。'], ['Press Save changes.', '撳「儲存改動」。']],
      example: { try: ['Clear the sample.', '清空樣本。'], expect: ['"No publisher shown".', '「唔顯示發行商」。'] },
      play: text(['Sample publisher', '樣本發行商'], 'Don Ho', (v) => (trimmed(v) ? ok(`Shown as "Notepad++ · ${trimmed(v)}".`, `會顯示「Notepad++ · ${trimmed(v)}」。`) : ok('No publisher shown.', '唔顯示發行商。'))),
    },
    'e-desc': {
      target: '#e-desc', name: ['Description', '描述'],
      what: ['The short description in the app details. Keep it to a sentence or two; saved into the encrypted catalog list.', '程式詳情入面嘅簡短描述。一兩句就夠；會存入加密目錄清單。'],
      steps: [['Edit the description.', '改描述。'], ['Press Save changes.', '撳「儲存改動」。']],
      example: { try: ['Type a very long paragraph.', '打一段好長嘅字。'], expect: ['A note when it passes 300 characters.', '超過 300 字會提你。'] },
      play: { kind: 'textarea', label: ['Sample description', '樣本描述'], sample: 'Source code editor.', result: (v) => { const n = String(v).length; return n > 300 ? bad(`${n} characters: shorten it to 300 or fewer.`, `${n} 個字：減到 300 或以下。`) : ok(`${n} characters: fine.`, `${n} 個字：可以。`); } },
    },
    'e-command': {
      target: '#e-command', name: ['Command to run', '要執行嘅指令'],
      what: ['The file the Store starts after decrypting, relative to the package folder. It must exist in the package that was uploaded.', '解密之後商店啟動嘅檔案，相對於套件資料夾。一定要喺已上載嘅套件入面。'],
      steps: [['Fix the command if it was typed wrongly.', '指令打錯就改返。'], ['To change the files, use New version instead.', '要改檔案就用「新版本」。']],
      example: { try: ['Type "C:\\setup.exe".', '打「C:\\setup.exe」。'], expect: ['A note that the path must be inside the package.', '提你路徑要喺套件入面。'] },
      play: text(['Sample command', '樣本指令'], 'npp.8.7.4.Installer.x64.exe', (v) => { const s = trimmed(v); if (!s) return bad('A command is needed.', '要有指令。'); return /^[a-z]:\\|^\\\\|\.\.\\/i.test(s) ? bad('Use a path inside the package, not a full or parent path.', '用套件入面嘅路徑，唔好用完整或者上層路徑。') : ok(`Runs ${s} after decrypting (sample).`, `解密之後執行 ${s}（樣本）。`); }),
    },
    'e-args': {
      target: '#e-args', name: ['Arguments', '參數'],
      what: ['The silent arguments passed to the command, as one line. Values with spaces need quotes.', '傳畀指令嘅靜默參數，寫成一行。有空格嘅值要加引號。'],
      steps: [['Edit the line.', '改嗰行。'], ['Press Save changes.', '撳「儲存改動」。']],
      example: { try: ['Type a line with an open quote.', '打一行冇閂引號嘅字。'], expect: ['A note that a quote is not closed.', '提你有引號冇閂。'] },
      play: text(['Sample arguments', '樣本參數'], '/S /D="C:\\Program Files\\App"', (v) => { const s = String(v); if ((s.match(/"/g) || []).length % 2) return bad('A quote is not closed.', '有個引號冇閂。'); const parts = s.match(/(?:[^\s"]+|"[^"]*")+/g) || []; return ok(`${parts.length} argument(s): ${parts.join(' · ') || 'none'}`, `${parts.length} 個參數：${parts.join(' · ') || '冇'}`); }),
    },
    'e-codes': {
      target: '#e-codes', name: ['Success exit codes', '成功結束碼'],
      what: ['The exit codes that count as a successful install, separated by spaces.', '算係安裝成功嘅結束碼，用空格分隔。'],
      steps: [['Add a code the vendor documents as success.', '加廠商寫明係成功嘅碼。'], ['Press Save changes.', '撳「儲存改動」。']],
      example: { try: ['Type "0 x".', '打「0 x」。'], expect: ['A note that "x" is not a number.', '提你「x」唔係數字。'] },
      play: text(['Sample exit codes', '樣本結束碼'], '0 3010', (v) => { const parts = trimmed(v).split(/[\s,]+/).filter(Boolean); if (!parts.length) return bad('List at least one code, usually 0.', '最少寫一個碼，通常係 0。'); const b = parts.find((p) => !/^-?\d+$/.test(p)); return b ? bad(`"${b}" is not a whole number.`, `「${b}」唔係整數。`) : ok(`Exit codes ${parts.join(', ')} count as success.`, `結束碼 ${parts.join('、')} 算成功。`); }),
    },
    'e-admin': {
      target: 'label.check:has(> #e-admin)', covers: ['e-admin'], name: ['Requires administrator', '需要管理員權限'],
      what: ['Marks an existing package as needing administrator rights, so the Store warns before installing it.', '將已有套件標記為需要管理員權限，商店安裝前會提你。'],
      steps: [['Tick or untick it.', '剔或者唔剔。'], ['Press Save changes.', '撳「儲存改動」。']],
      example: { try: ['Turn the sample off.', '熄樣本。'], expect: ['"No administrator warning".', '「冇管理員提示」。'] },
      play: sw(true, (on) => (on ? ok('The Store shows an Admin tag and a consent warning.', '商店會顯示「管理員」標籤同同意提示。') : ok('No administrator warning before installing.', '安裝前冇管理員提示。'))),
    },
    'e-nolaunch': {
      target: 'label.check:has(> #e-nolaunch)', covers: ['e-nolaunch'], name: ['Install only', '淨係安裝'],
      what: ['For an existing package: close anything the installer starts when it finishes.', '已有套件用：安裝完之後關閉安裝程式開咗嘅嘢。'],
      steps: [['Tick it if the app opens itself after installing.', '程式裝完會自己開就剔。'], ['Press Save changes.', '撳「儲存改動」。']],
      example: { try: ['Turn the sample on.', '開樣本。'], expect: ['"Closed after install".', '「裝完關咗」。'] },
      play: sw(false, (on) => (on ? ok('Sample: the app started by the installer is closed after install.', '樣本：安裝程式開咗嘅程式裝完會關。') : ok('Sample: the app stays open after install.', '樣本：裝完程式仍然開住。'))),
    },
    'e-save': {
      target: '#e-save', name: ['Save changes', '儲存改動'],
      what: ['Saves the edits into the encrypted catalog list. The package itself is not uploaded again.', '將改動存入加密目錄清單。套件本身唔會再上載。'],
      steps: [['Make your edits.', '改好。'], ['Press Save changes; the catalog is written and read back.', '撳「儲存改動」；目錄會寫入再讀返。']],
      example: press('"Saved, read back" in the sample.', '樣本寫「儲存咗，讀返咗」。'),
      play: sampleButton(['Save changes (sample)', '儲存改動（樣本）'], ok('Sample: 2 edits.', '樣本：2 個改動。'), () => ok('Sample: catalog saved and read back. Nothing was written.', '樣本：目錄儲存咗並讀返。冇寫入任何嘢。')),
    },

    // ---------- Command palette ----------
    'palette-input': {
      target: '#palette-input', name: ['Command palette', '指令面板'],
      what: ['Finds any command by typing part of its name, then runs it with Enter. Ctrl+K or Ctrl+Shift+P opens it.', '打指令名嘅一部分就搵到，撳 Enter 執行。Ctrl+K 或者 Ctrl+Shift+P 打開。'],
      steps: [['Open it with Ctrl+K.', '用 Ctrl+K 打開。'], ['Type, move with the arrow keys, press Enter.', '打字、用方向鍵揀、撳 Enter。']],
      example: { try: ['Type "lock" in the sample.', '喺樣本打「lock」。'], expect: ['"Lock the catalog".', '「鎖上目錄」。'] },
      play: text(['Sample command search', '樣本指令搜尋'], 'lock', (q) => {
        const cmds = ['Lock the catalog', 'Open Settings', 'Open the Builder', 'Check for updates', 'Open notifications'];
        const hit = cmds.filter((c) => c.toLowerCase().includes(trimmed(q).toLowerCase()));
        return ok(`${hit.length}: ${hit.join(', ') || 'no command matches'}`, `${hit.length} 個：${hit.join('、') || '冇指令符合'}`);
      }),
    },
  });

  // Close and Cancel buttons only leave their dialog; a guide beside them would only repeat
  // their name. Listed here with the reason, and read by the tests.
  const leave = (what, whatYue) => [`This button only ${what}; an info button beside it would only repeat its name.`, `呢個掣淨係${whatYue}；加資訊掣只會重複佢個名。`];
  Object.assign(window.GUIDE_EXEMPT = window.GUIDE_EXEMPT || {}, {
    'si-close': leave('closes the sign-in dialog', '關閉登入對話框'),
    'lfs-close': leave('closes the second destination dialog', '關閉第二目的地對話框'),
    'cr-cancel': leave('cancels catalog creation without creating anything', '取消建立目錄，乜都唔會建立'),
    'rp-cancel': leave('closes the picker without changing the field', '關閉選擇器，唔改個欄'),
    'td-cancel': leave('closes the question without running the test', '關閉問題，唔執行測試'),
    'shot-close': leave('closes the screenshot viewer', '關閉截圖檢視器'),
    'edit-cancel': leave('closes the editor without saving', '關閉編輯器，唔儲存'),
    'to-close': leave('closes the install result', '關閉安裝結果'),
  });
})();
