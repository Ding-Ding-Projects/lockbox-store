'use strict';
// Electron Forge packaging: a Squirrel.Windows installer (Setup.exe, RELEASES, nupkg).
module.exports = {
  packagerConfig: {
    name: 'Lockbox Store',
    executableName: 'lockbox-store',
    asar: true,
    // Only the app ships: no design files, docs, tests, build scripts or top-level notes.
    ignore: [/^\/(design|docs|test|out|scripts|\.github)(\/|$)/, /^\/\.agent/, /^\/[^/]+\.(md|bat)$/i],
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: { name: 'lockbox_store', setupExe: 'LockboxStoreSetup.exe', noMsi: true, description: 'Lockbox Store' },
    },
  ],
};
