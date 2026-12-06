'use strict';
(() => {
// English and Cantonese strings. "both" shows them side by side.
const STRINGS = {
  skip: ['Skip to content', '跳到內容'],
  workspaces: ['Workspaces', '工作區'],
  store: ['Store', '商店'],
  builder: ['Builder', '打包工具'],
  settings: ['Settings', '設定'],
  commands: ['Commands', '指令'],
  locked: ['Catalog locked', '目錄已上鎖'],
  searchPackages: ['Search packages', '搜尋軟件'],
  searchSettings: ['Search settings', '搜尋設定'],
  lock: ['Lock', '上鎖'],
  connectCatalog: ['Connect a catalog', '連接目錄'],
  registry: ['Registry', '倉庫伺服器'],
  repository: ['Repository', '倉庫名稱'],
  pullUser: ['Username (private catalogs only)', '用戶名（私人目錄先要）'],
  pullToken: ['Access token (private catalogs only)', '存取權杖（私人目錄先要）'],
  catalogPassword: ['Catalog password', '目錄密碼'],
  rememberPassword: ['Remember the password on this computer', '喺呢部電腦記住密碼'],
  unlock: ['Unlock catalog', '解鎖目錄'],
  sort: ['Sort', '排序'],
  byName: ['Name', '名稱'],
  byNewest: ['Newest', '最新'],
  bySize: ['Size', '大小'],
  refresh: ['Refresh', '重新整理'],
  builderSub: ['Package an installer folder, encrypt it and publish it to the catalog.', '將安裝程式資料夾打包、加密，再發佈去目錄。'],
  step1: ['1. Installer folder', '1. 安裝程式資料夾'],
  dropFolder: ['Drop a folder here or browse', '將資料夾拖入嚟，或者揀一個'],
  browse: ['Browse', '瀏覽'],
  files: ['Files', '檔案'],
  step2: ['2. Install command', '2. 安裝指令'],
  command: ['Command to run', '要執行嘅指令'],
  args: ['Arguments', '參數'],
  requiresAdmin: ['Requires administrator (Windows asks for consent)', '需要管理員權限（Windows 會問你同唔同意）'],
  successCodes: ['Success exit codes', '代表成功嘅結束碼'],
  step3: ['3. Details', '3. 資料'],
  pkgName: ['Name', '名稱'],
  pkgId: ['Package ID', '套件 ID'],
  version: ['Version', '版本'],
  publisher: ['Publisher', '發佈者'],
  description: ['Description', '簡介'],
  step4: ['4. Registry and password', '4. 倉庫同密碼'],
  pushUser: ['Username', '用戶名'],
  pushToken: ['Access token with write access', '有寫入權限嘅存取權杖'],
  rememberToken: ['Remember the access token on this computer', '喺呢部電腦記住存取權杖'],
  passwordWarn: ['One password protects the whole catalog. It cannot be recovered: if it is lost, every package must be published again.', '成個目錄用同一個密碼。唔見咗就救唔返，所有套件都要重新發佈。'],
  publish: ['Encrypt and publish', '加密並發佈'],
  language: ['Language', '語言'],
  languageHelp: ['English, Cantonese, or both side by side.', '英文、廣東話，或者兩樣並排。'],
  theme: ['Theme', '主題'],
  themeHelp: ['Follow Windows, or choose light or dark.', '跟 Windows，或者揀淺色深色。'],
  system: ['System', '跟系統'],
  light: ['Light', '淺色'],
  dark: ['Dark', '深色'],
  motion: ['Motion', '動畫'],
  motionHelp: ['Animations and transitions. Windows reduced motion always wins.', '動畫同過場。Windows 減少動態永遠優先。'],
  sounds: ['Action sounds', '動作聲效'],
  soundsHelp: ['Short sounds when an install succeeds or fails.', '安裝成功或者失敗時播短聲效。'],
  keepFiles: ['Keep installer files', '保留安裝檔案'],
  keepFilesHelp: ['Keep the decrypted installer folder after installing, instead of deleting it.', '裝完之後保留解密咗嘅資料夾，唔刪除。'],
  workFolder: ['Work folder', '工作資料夾'],
  workFolderHelp: ['Where packages are decrypted before installing. Empty means the system temporary folder.', '安裝前喺邊度解密。留空就用系統暫存資料夾。'],
  savedSecrets: ['Saved secrets', '已儲存嘅機密'],
  forget: ['Forget saved secrets', '忘記已儲存嘅機密'],
  reset: ['Reset settings', '重設設定'],
  resetHelp: ['Restore every setting to its default. Saved secrets are kept.', '全部設定還原做預設，已儲存嘅機密會保留。'],
  welcome: ['Welcome to Lockbox Store', '歡迎使用 Lockbox Store'],
  wizStep1: ['Choose a role', '揀用途'],
  wizStep2: ['Connect', '連接'],
  wizStep3: ['Done', '完成'],
  wizRole: ['Do you want to install software from a catalog, or publish software to one?', '你想由目錄安裝軟件，定係發佈軟件去目錄？'],
  roleInstall: ['Install software', '安裝軟件'],
  rolePublish: ['Publish software', '發佈軟件'],
  wizConnectHelp: ['Docker Hub is the default registry. Any registry that stores container images works.', '預設用 Docker Hub。任何存到容器映像嘅倉庫都得。'],
  wizDone: ['All set. You can change these any time in Settings.', '搞掂。隨時可以喺設定度改。'],
  skip2: ['Skip', '略過'],
  back: ['Back', '上一步'],
  next: ['Next', '下一步'],
  close: ['Close', '關閉'],
  install: ['Install', '安裝'],
  installing: ['Installing', '安裝緊'],
  emptyCatalog: ['This catalog has no packages yet. Publish one from the Builder.', '呢個目錄仲未有套件，去打包工具發佈一個啦。'],
  noMatch: ['No package matches this search.', '冇套件符合呢個搜尋。'],
  selectPackage: ['Select a package to see its details.', '揀一個套件睇詳情。'],
  installed: ['installed', '已安裝'],
  failed: ['did not install', '安裝失敗'],
  published: ['published', '已發佈'],
};

let currentLang = 'en';
function t(key) {
  const s = STRINGS[key];
  if (!s) return key;
  if (currentLang === 'yue') return s[1];
  if (currentLang === 'both') return `${s[0]} · ${s[1]}`;
  return s[0];
}
function applyLanguage(lang) {
  currentLang = lang || 'en';
  document.documentElement.lang = currentLang === 'yue' ? 'zh-Hant-HK' : 'en';
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
}
window.i18n = { t, applyLanguage };
})();
