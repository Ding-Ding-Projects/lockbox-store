'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, input) => ipcRenderer.invoke(channel, input);
const on = (channel, fn) => {
  const h = (_e, p) => fn(p);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('lockbox', {
  isCapture: process.argv.includes('--lockbox-capture'),
  getSettings: () => invoke('settings:get'),
  setSettings: (patch) => invoke('settings:set', patch),
  resetSettings: () => invoke('settings:reset'),
  setSecret: (name, value) => invoke('secret:set', { name, value }),
  loadCatalog: (input) => invoke('catalog:load', input),
  lock: () => invoke('catalog:lock'),
  install: (input) => invoke('package:install', input),
  pickFolder: () => invoke('builder:pick-folder'),
  scanFolder: (folder) => invoke('builder:scan', { folder }),
  publish: (input) => invoke('builder:publish', input),
  remove: (input) => invoke('builder:remove', input),
  openExternal: (url) => invoke('shell:open-external', { url }),
  onInstallProgress: (fn) => on('install:progress', fn),
  onPublishProgress: (fn) => on('publish:progress', fn),
});
