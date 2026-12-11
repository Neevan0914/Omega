'use strict';

/**
 * OMEGA desktop app — Electron main process.
 *
 * Owns everything outside the page: the window, menus, file dialogs and
 * file access, and running programs (in worker threads via
 * ProgramRunner). The page (renderer/) only edits text and talks to this
 * process through the small API in preload.js. It never receives file
 * paths to read or write; this process decides those via dialogs.
 */

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');

const { ProgramRunner } = require('../src/runner/program-runner');
const { languageInfo } = require('./language-info');
const { version } = require('../package.json');

const SOURCE_EXTENSION = '.omega';
const UNTITLED = `untitled${SOURCE_EXTENSION}`;
const EXAMPLES_DIR = path.join(__dirname, '..', 'examples');
const ICON = path.join(__dirname, 'build', 'icon.png');
const OMEGA_FILTERS = [
  { name: 'OMEGA programs', extensions: ['omega'] },
  { name: 'All files', extensions: ['*'] },
];

/** The single editor window and the document shown in it. */
let mainWindow = null;
const doc = {
  path: null, // absolute path, or null for an unsaved new document
  dirty: false,
  crlf: false, // file used Windows line endings; keep them on save
  bom: false, // file started with a UTF-8 byte order mark; keep it on save
};
let allowClose = false;
const runner = new ProgramRunner();

// ----- documents -----

function displayName() {
  return doc.path ? path.basename(doc.path) : UNTITLED;
}

/** Read a file into the document and return what the page needs. */
function loadDocument(filePath, { isExample = false } = {}) {
  let content = fs.readFileSync(filePath, 'utf8');
  const bom = content.charCodeAt(0) === 0xfeff;
  if (bom) content = content.slice(1);
  const crlf = content.includes('\r\n');
  if (crlf) content = content.replace(/\r\n/g, '\n');

  // Examples open as new, unsaved documents so they are never overwritten.
  Object.assign(doc, { path: isExample ? null : filePath, dirty: false, crlf, bom });
  if (!isExample) app.addRecentDocument(filePath);
  return { name: isExample ? path.basename(filePath) : displayName(), content, isExample };
}

function writeDocument(filePath, content) {
  let text = doc.crlf ? content.replace(/\n/g, '\r\n') : content;
  if (doc.bom) text = '﻿' + text;
  fs.writeFileSync(filePath, text, 'utf8');
}

/** A file named on the command line (e.g. double-clicking a .omega file). */
function initialFileArgument() {
  const args = process.argv.slice(app.isPackaged ? 1 : 2);
  return args.find((arg) => !arg.startsWith('-') && arg.toLowerCase().endsWith(SOURCE_EXTENSION));
}

function listExamples() {
  const found = [];
  const walk = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), relative);
      else if (entry.name.endsWith(SOURCE_EXTENSION)) found.push(relative);
    }
  };
  try {
    walk(EXAMPLES_DIR, '');
  } catch {
    // No examples bundled: the menu is simply empty.
  }
  return found.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
}

function showError(title, err) {
  dialog.showMessageBoxSync(mainWindow, {
    type: 'error',
    title: 'OMEGA',
    message: title,
    detail: err && err.message ? err.message : String(err),
  });
}

// ----- IPC: requests from the page -----

function registerIpc() {
  ipcMain.handle('language-info', () => languageInfo(version));

  ipcMain.handle('file:initial', () => {
    const file = initialFileArgument();
    if (!file) return null;
    try {
      return loadDocument(path.resolve(file));
    } catch (err) {
      showError(`Could not open ${file}`, err);
      return null;
    }
  });

  ipcMain.handle('file:new', () => {
    Object.assign(doc, { path: null, dirty: false, crlf: false, bom: false });
    return { name: UNTITLED, content: '' };
  });

  ipcMain.handle('file:open', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open OMEGA program',
      filters: OMEGA_FILTERS,
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    try {
      return loadDocument(result.filePaths[0]);
    } catch (err) {
      showError(`Could not open ${path.basename(result.filePaths[0])}`, err);
      return null;
    }
  });

  ipcMain.handle('file:example', (_event, name) => {
    // Only names from our own list: the page cannot read arbitrary files.
    if (!listExamples().includes(name)) return null;
    return loadDocument(path.join(EXAMPLES_DIR, ...name.split('/')), { isExample: true });
  });

  ipcMain.handle('file:save', async (_event, { content, saveAs }) => {
    let target = doc.path;
    if (saveAs || !target) {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'Save OMEGA program',
        defaultPath: doc.path || UNTITLED,
        filters: OMEGA_FILTERS,
      });
      if (result.canceled || !result.filePath) return null;
      target = result.filePath;
      if (path.extname(target) === '') target += SOURCE_EXTENSION;
    }
    try {
      writeDocument(target, content);
    } catch (err) {
      showError(`Could not save ${path.basename(target)}`, err);
      return null;
    }
    doc.path = target;
    doc.dirty = false;
    app.addRecentDocument(target);
    return { name: displayName() };
  });

  ipcMain.on('doc:dirty', (_event, dirty) => {
    doc.dirty = Boolean(dirty);
  });

  ipcMain.handle('doc:confirm-unsaved', () => {
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      title: 'OMEGA',
      message: `Do you want to save the changes to ${displayName()}?`,
      detail: "Your changes will be lost if you don't save them.",
      buttons: ['Save', "Don't Save", 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    return ['save', 'discard', 'cancel'][choice];
  });

  ipcMain.on('window:close', () => {
    allowClose = true;
    if (mainWindow) mainWindow.close();
  });

  ipcMain.on('program:run', (event, source) => {
    const page = event.sender;
    runner.start(String(source), displayName(), {
      onOutput: (lines) => {
        if (!page.isDestroyed()) page.send('program:output', lines);
      },
      onFinish: (result) => {
        if (!page.isDestroyed()) page.send('program:finished', result);
      },
    });
  });

  ipcMain.on('program:stop', () => runner.stop());
}

// ----- menu -----

function sendCommand(command, payload) {
  if (mainWindow) mainWindow.webContents.send('menu', command, payload);
}

function buildMenu() {
  const examples = listExamples().map((name) => ({
    label: name,
    click: () => sendCommand('open-example', name),
  }));

  const template = [
    {
      label: '&File',
      submenu: [
        { id: 'new', label: '&New', accelerator: 'CmdOrCtrl+N', click: () => sendCommand('new') },
        { id: 'open', label: '&Open…', accelerator: 'CmdOrCtrl+O', click: () => sendCommand('open') },
        {
          label: 'Open &Example',
          submenu: examples.length > 0 ? examples : [{ label: '(none)', enabled: false }],
        },
        { type: 'separator' },
        { id: 'save', label: '&Save', accelerator: 'CmdOrCtrl+S', click: () => sendCommand('save') },
        {
          id: 'save-as',
          label: 'Save &As…',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendCommand('save-as'),
        },
        { type: 'separator' },
        { label: 'E&xit', role: 'quit' },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: '&Run',
      submenu: [
        { id: 'run', label: '&Run Program', accelerator: 'F5', click: () => sendCommand('run') },
        { id: 'stop', label: '&Stop', accelerator: 'Shift+F5', click: () => sendCommand('stop') },
        { type: 'separator' },
        { id: 'clear-output', label: '&Clear Output', click: () => sendCommand('clear-output') },
      ],
    },
    {
      label: '&View',
      submenu: [
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools' }]),
      ],
    },
    {
      label: '&Help',
      submenu: [
        {
          label: '&About OMEGA',
          click: () =>
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About OMEGA',
              message: `OMEGA ${version}`,
              detail:
                'An original general-purpose interpreted programming language.\n\n' +
                'Variables (create, change), output (display), decisions ' +
                '(when / otherwise), loops (repeat), functions (define / return), ' +
                'text joining (&) and comments (//).',
            }),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ----- window -----

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 560,
    minHeight: 400,
    title: 'OMEGA',
    icon: ICON,
    backgroundColor: '#1b1d23',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());

  // The page never navigates or opens windows; external links go to the browser.
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Unsaved changes: let the page ask, save if needed, then close itself.
  mainWindow.on('close', (event) => {
    if (doc.dirty && !allowClose) {
      event.preventDefault();
      sendCommand('close');
    }
  });

  mainWindow.on('closed', () => {
    runner.stop();
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  // No spell checking in a code editor. With no languages there is no
  // dictionary to download, so the app makes no network requests (macOS
  // uses the system spell checker and has no language list to clear).
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  registerIpc();
  buildMenu();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
