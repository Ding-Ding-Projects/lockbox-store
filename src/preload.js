'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (channel, input) => ipcRenderer.invoke(channel, input);
const on = (channel, fn) => {
  const h = (_e, p) => fn(p);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('lockbox', {
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  isCapture: process.argv.includes('--lockbox-capture'),
  getSettings: () => invoke('settings:get'),
  setSettings: (patch) => invoke('settings:set', patch),
  resetSettings: () => invoke('settings:reset'),
  setSecret: (name, value) => invoke('secret:set', { name, value }),
  loadCatalog: (input) => invoke('catalog:load', input),
  lock: () => invoke('catalog:lock'),
  install: (input) => invoke('package:install', input),
  pickFolder: () => invoke('builder:pick-folder'),
  pickFile: (folder) => invoke('builder:pick-file', { folder }),
  pick: (input) => invoke('dialog:pick', input),
  pickShots: () => invoke('shots:pick'),
  shotsFromPaths: (paths) => invoke('shots:from-paths', { paths }),
  getShot: (input) => invoke('shots:get', input),
  setShots: (input) => invoke('builder:shots', input),
  detect: (folder, rel) => invoke('builder:detect', { folder, rel }),
  testInstall: (input) => invoke('builder:test', input),
  stopTest: () => invoke('builder:test-stop'),
  onTestOutput: (fn) => on('test:output', fn),
  scanFolder: (folder) => invoke('builder:scan', { folder }),
  publish: (input) => invoke('builder:publish', input),
  remove: (input) => invoke('builder:remove', input),
  edit: (input) => invoke('builder:edit', input),
  rollback: (input) => invoke('builder:rollback', input),
  exportCatalog: (input) => invoke('catalog:export', input),
  save: (input) => invoke('package:save', input),
  getInstalled: () => invoke('installed:get'),
  clearInstalled: () => invoke('installed:clear'),
  detectDocker: (input) => invoke('docker:detect', input),
  checkDocker: (input) => invoke('docker:check', input),
  listRepos: (input) => invoke('repos:list', input),
  checkRepo: (input) => invoke('repos:check', input),
  createCatalog: (input) => invoke('catalog:create', input),
  onCreateProgress: (fn) => on('create:progress', fn),
  openExternal: (url) => invoke('shell:open-external', { url }),
  lfsStatus: () => invoke('lfs:status'),
  lfsSignIn: () => invoke('lfs:signin'),
  lfsCheck: (repository) => invoke('lfs:check', { repository }),
  lfsCreate: (repository) => invoke('lfs:create', { repository }),
  lfsSave: (input) => invoke('lfs:save', input),
  lfsCopyAll: (input) => invoke('lfs:copy-all', input),
  onLfsProgress: (fn) => on('lfs:progress', fn),
  onInstallProgress: (fn) => on('install:progress', fn),
  onPublishProgress: (fn) => on('publish:progress', fn),
});
