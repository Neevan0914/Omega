'use strict';

/**
 * The only bridge between the page and the main process. The page gets
 * exactly these functions as `window.omega`; it has no Node.js or
 * Electron access of its own (contextIsolation + sandbox).
 */

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  ipcRenderer.on(channel, (_event, ...args) => callback(...args));
}

contextBridge.exposeInMainWorld('omega', {
  /** { version, keywords: string[], literals: string[], reserved: string[] } */
  languageInfo: () => ipcRenderer.invoke('language-info'),

  // Documents. Each resolves to { name, content } or null if cancelled.
  initialFile: () => ipcRenderer.invoke('file:initial'),
  newFile: () => ipcRenderer.invoke('file:new'),
  openFile: () => ipcRenderer.invoke('file:open'),
  openExample: (name) => ipcRenderer.invoke('file:example', name),
  /** Resolves to { name } once saved, or null if cancelled or failed. */
  saveFile: (content, saveAs = false) => ipcRenderer.invoke('file:save', { content, saveAs }),

  setDirty: (dirty) => ipcRenderer.send('doc:dirty', dirty),
  /** Resolves to 'save', 'discard' or 'cancel'. */
  confirmUnsaved: () => ipcRenderer.invoke('doc:confirm-unsaved'),
  closeWindow: () => ipcRenderer.send('window:close'),

  // Running programs.
  run: (source) => ipcRenderer.send('program:run', source),
  stop: () => ipcRenderer.send('program:stop'),
  onOutput: (callback) => subscribe('program:output', callback),
  onFinished: (callback) => subscribe('program:finished', callback),

  /** Menu commands: new, open, open-example, save, save-as, run, stop, clear-output, close. */
  onCommand: (callback) => subscribe('menu', callback),
});
