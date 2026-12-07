'use strict';
// Electron Forge packaging: a Squirrel.Windows installer (Setup.exe, RELEASES, nupkg).
module.exports = {
  packagerConfig: {
    name: 'Lockbox Store',
    executableName: 'lockbox-store',
    asar: true,
    // The window, taskbar and Start menu icon (icon.ico on Windows), rendered from design/system/app-icon.svg.
    icon: 'src/assets/icon',
    // Only the app ships: no design files, docs, tests, build scripts or top-level notes.
    ignore: [/^\/(design|docs|test|out|site|scripts|\.github)(\/|$)/, /^\/\.agent/, /^\/\.git/, /^\/[^/]+\.(md|bat|tmp)$/i, /^\/forge\.config\.js$/],
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: { name: 'lockbox_store', setupExe: 'LockboxStoreSetup.exe', noMsi: true, description: 'Lockbox Store',
        setupIcon: 'src/assets/icon.ico',
        iconUrl: 'https://raw.githubusercontent.com/Ding-Ding-Projects/lockbox-store/main/src/assets/icon.ico' },
    },
  ],
};
