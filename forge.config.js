'use strict';
// Electron Forge packaging: a Squirrel.Windows installer (Setup.exe, RELEASES, nupkg).
module.exports = {
  packagerConfig: {
    name: 'Lockbox Store',
    executableName: 'lockbox-store',
    asar: true,
    ignore: [/^\/(design|docs|test|out|\.github)(\/|$)/, /^\/\.agent/],
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: { name: 'lockbox_store', setupExe: 'LockboxStoreSetup.exe', noMsi: true, description: 'Lockbox Store' },
    },
  ],
};
