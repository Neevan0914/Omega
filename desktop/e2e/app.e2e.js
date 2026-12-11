'use strict';

/**
 * End-to-end tests for the OMEGA desktop app: launches the real Electron
 * window and drives it like a user.
 *
 *   npm run test:desktop                   tests desktop/main.js
 *   OMEGA_APP=path/to/OMEGA npm run test:desktop   tests a packaged build
 *
 * On Linux without a display, run under xvfb-run. Native dialogs (open,
 * save, "save changes?") are replaced inside the app's main process,
 * since a test cannot click them.
 *
 * Kept out of `npm test`: it needs Electron and a display.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..', '..');
const SCREENSHOT_DIR = process.env.OMEGA_SCREENSHOTS || null;

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'omega-e2e-'));
test.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));

/** Launch the app, optionally with a file argument. */
async function launch(...fileArgs) {
  const sandboxArgs = process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : [];
  const options = process.env.OMEGA_APP
    ? { executablePath: process.env.OMEGA_APP, args: [...sandboxArgs, ...fileArgs] }
    : { args: [...sandboxArgs, path.join(ROOT, 'desktop', 'main.js'), ...fileArgs] };
  const app = await electron.launch({ ...options, cwd: ROOT, env: { ...process.env, NODE_OPTIONS: '' } });
  const page = await app.firstWindow();
  await page.waitForSelector('#code');
  await page.waitForFunction(() => document.querySelector('#version').textContent !== '');
  return { app, page };
}

/** Replace the editor contents as if typed (keeps the input events). */
async function setCode(page, text) {
  await page.click('#code');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.evaluate((value) => document.execCommand('insertText', false, value), text);
}

async function runAndWait(page) {
  await page.click('#btn-run');
  await page.waitForFunction(() => {
    const status = document.querySelector('#run-status').textContent;
    return status !== '' && status !== 'running…';
  });
}

const outputText = (page) => page.textContent('#output');

/**
 * Click a menu item by id. Playwright's key presses go straight to the
 * page and never reach the native menu, so shortcuts such as Ctrl+S are
 * exercised through the menu item they belong to.
 */
function clickMenu(app, id) {
  return app.evaluate(({ Menu }, itemId) => {
    const item = Menu.getApplicationMenu().getMenuItemById(itemId);
    if (!item) throw new Error(`No menu item '${itemId}'`);
    item.click();
  }, id);
}

test('desktop app', async (t) => {
  const { app, page } = await launch();
  t.after(() => app.close().catch(() => {}));

  await t.test('starts with the example program and a clean title', async () => {
    assert.equal(await page.title(), 'untitled.omega — OMEGA');
    assert.match(await page.inputValue('#code'), /^create name = "OMEGA"/);
    assert.match(await page.textContent('#version'), /^OMEGA \d+\.\d+\.\d+$/);
    assert.equal(await page.isDisabled('#btn-stop'), true);
  });

  await t.test('highlights keywords, strings, numbers, true/false and comments', async () => {
    assert.equal(await page.textContent('#highlight .tok-keyword'), 'create');
    assert.equal(await page.textContent('#highlight .tok-string'), '"OMEGA"');
    assert.equal(await page.textContent('#highlight .tok-number'), '10');
    await setCode(page, 'when done == true // check\nend');
    assert.equal(await page.textContent('#highlight .tok-keyword'), 'when');
    assert.equal(await page.textContent('#highlight .tok-literal'), 'true');
    assert.equal(await page.textContent('#highlight .tok-comment'), '// check');
  });

  await t.test('runs a program and shows its output', async () => {
    await setCode(page, 'create name = "OMEGA"\ncreate number = 10\ndisplay name\ndisplay number * 5');
    await runAndWait(page);
    const output = await outputText(page);
    assert.match(output, /Running untitled\.omega\nOMEGA\n50\nFinished in \d+ ms/);
    assert.match(await page.textContent('#run-status'), /^finished in \d+ ms$/);
    if (SCREENSHOT_DIR) await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'run.png') });
  });

  await t.test('shows errors with a marked line and a go-to button', async () => {
    await setCode(page, 'create x = 5\ndisplay x / 0');
    await runAndWait(page);
    const output = await outputText(page);
    assert.match(output, /RuntimeError: Division by zero\n --> untitled\.omega:2:11/);
    assert.equal(await page.textContent('#run-status'), 'RuntimeError at 2:11');
    assert.equal(await page.isVisible('#error-line'), true);
    assert.equal(await page.textContent('#gutter .error-number'), '2');
    if (SCREENSHOT_DIR) await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'error.png') });

    await page.click('#code');
    await page.keyboard.press('Control+Home');
    await page.click('.goto');
    assert.equal(await page.textContent('#cursor-position'), 'Ln 2, Col 11');

    // Editing clears the marker.
    await page.keyboard.type(' ');
    assert.equal(await page.isVisible('#error-line'), false);
  });

  await t.test('reports syntax errors, and runtime errors inside functions with a trace', async () => {
    await setCode(page, 'repeat 3 times\n  display 1');
    await runAndWait(page);
    assert.match(await outputText(page), /SyntaxError: 'repeat' on line 1 has no matching 'end'/);
    assert.equal(await page.textContent('#run-status'), 'SyntaxError at 1:1');

    await setCode(page, 'define half(n)\n  return n / 0\nend\ndisplay half(4)');
    await runAndWait(page);
    assert.match(await outputText(page), /RuntimeError: Division by zero\n --> untitled\.omega:2:12[\s\S]*= in 'half', called from untitled\.omega:4:9/);
    assert.equal(await page.textContent('#gutter .error-number'), '2');
  });

  await t.test('runs loops, decisions and functions', async () => {
    await setCode(
      page,
      [
        'define label(n)',
        '  when n > 1',
        '    return "items"',
        '  end',
        '  return "item"',
        'end',
        'create n = 1',
        'repeat 3 times',
        '  display n & " " & label(n)',
        '  change n = n + 1',
        'end',
      ].join('\n'),
    );
    await runAndWait(page);
    assert.match(await outputText(page), /\n1 item\n2 items\n3 items\nFinished/);
  });

  await t.test('Stop ends a program that runs forever, and its output still appears', async () => {
    await setCode(page, 'display "started"\nrepeat while true\nend');
    await page.click('#btn-run');
    await page.waitForFunction(() => document.querySelector('#output').textContent.includes('started'));
    assert.equal(await page.isDisabled('#btn-stop'), false);
    await page.click('#btn-stop');
    await page.waitForFunction(() => document.querySelector('#run-status').textContent === 'stopped');
    assert.match(await outputText(page), /\nstarted\nStopped after \d+ ms/);
    assert.equal(await page.isDisabled('#btn-stop'), true);
  });

  await t.test('Ctrl+Enter runs the program; Clear empties the output', async () => {
    await setCode(page, 'display "ctrl-enter"');
    await page.keyboard.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('#output').textContent.includes('Finished'));
    assert.match(await outputText(page), /\nctrl-enter\n/);
    await page.click('#btn-clear');
    assert.equal(await outputText(page), '');
  });

  await t.test('menu items have their shortcuts and run their commands', async () => {
    const shortcuts = await app.evaluate(({ Menu }) => {
      const menu = Menu.getApplicationMenu();
      return ['new', 'open', 'save', 'save-as', 'run', 'stop'].map((id) => [
        id,
        menu.getMenuItemById(id).accelerator,
      ]);
    });
    assert.deepEqual(shortcuts, [
      ['new', 'CmdOrCtrl+N'],
      ['open', 'CmdOrCtrl+O'],
      ['save', 'CmdOrCtrl+S'],
      ['save-as', 'CmdOrCtrl+Shift+S'],
      ['run', 'F5'],
      ['stop', 'Shift+F5'],
    ]);

    await setCode(page, 'display "from the menu"');
    await clickMenu(app, 'run');
    await page.waitForFunction(() => document.querySelector('#output').textContent.includes('Finished'));
    assert.match(await outputText(page), /\nfrom the menu\n/);
    await clickMenu(app, 'clear-output');
    assert.equal(await outputText(page), '');
  });

  await t.test('Tab inserts spaces and Enter keeps indentation', async () => {
    await setCode(page, '');
    await page.keyboard.press('Tab');
    await page.keyboard.type('display 1');
    await page.keyboard.press('Enter');
    await page.keyboard.type('display 2');
    assert.equal(await page.inputValue('#code'), '  display 1\n  display 2');
  });

  await t.test('marks unsaved changes and saves to the chosen file', async () => {
    assert.equal(await page.title(), '● untitled.omega — OMEGA');
    assert.equal(await page.isVisible('#dirty-mark'), true);

    const target = path.join(tempDir, 'saved');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, target);
    await setCode(page, 'display "saved"');
    await page.click('#btn-save');
    await page.waitForFunction(() => document.title === 'saved.omega — OMEGA');

    // The .omega extension is added when missing.
    assert.equal(fs.readFileSync(`${target}.omega`, 'utf8'), 'display "saved"');
    assert.equal(await page.isVisible('#dirty-mark'), false);
  });

  await t.test('opening keeps Windows line endings and a byte order mark on save', async () => {
    const file = path.join(tempDir, 'windows.omega');
    fs.writeFileSync(file, '﻿create a = 2\r\ndisplay a * 21\r\n');
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
    }, file);
    await page.click('#btn-open');
    await page.waitForFunction(() => document.title === 'windows.omega — OMEGA');
    assert.equal(await page.inputValue('#code'), 'create a = 2\ndisplay a * 21\n');

    await runAndWait(page);
    assert.match(await outputText(page), /\n42\n/);

    await page.click('#code');
    await page.keyboard.press('Control+End');
    await page.keyboard.type('display a');
    await clickMenu(app, 'save');
    await page.waitForFunction(() => !document.title.startsWith('●'));
    assert.equal(fs.readFileSync(file, 'utf8'), '﻿create a = 2\r\ndisplay a * 21\r\ndisplay a');
  });

  await t.test('asks before discarding unsaved changes', async () => {
    await setCode(page, 'display "unsaved"');
    // "Cancel": nothing happens.
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBoxSync = () => 2;
    });
    await page.click('#btn-new');
    await page.waitForTimeout(200);
    assert.equal(await page.inputValue('#code'), 'display "unsaved"');

    // "Don't Save": a new, empty document.
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBoxSync = () => 1;
    });
    await page.click('#btn-new');
    await page.waitForFunction(() => document.title === 'untitled.omega — OMEGA');
    assert.equal(await page.inputValue('#code'), '');
  });

  await t.test('closing with unsaved changes asks first, then closes', async () => {
    await setCode(page, 'display "bye"');
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBoxSync = () => 1; // Don't Save
    });
    const closed = app.waitForEvent('close');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await closed;
  });
});

test('opens a .omega file given on the command line', async (t) => {
  const file = path.join(tempDir, 'from-command-line.omega');
  fs.writeFileSync(file, 'display "hello from the command line"\n');
  const { app, page } = await launch(file);
  t.after(() => app.close().catch(() => {}));

  assert.equal(await page.title(), 'from-command-line.omega — OMEGA');
  await runAndWait(page);
  assert.match(await outputText(page), /hello from the command line/);
});

test('opens bundled examples as new documents', async (t) => {
  const { app, page } = await launch();
  t.after(() => app.close().catch(() => {}));

  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.send('menu', 'open-example', 'arithmetic.omega');
  });
  await page.waitForFunction(() => document.querySelector('#code').value.includes('price'));
  assert.equal(await page.title(), 'arithmetic.omega — OMEGA');
  await runAndWait(page);
  assert.match(await outputText(page), /Subtotal:\n50\nTotal:\n45/);

  // Examples are never overwritten: saving asks for a new location.
  let asked = false;
  await app.evaluate(({ dialog }) => {
    dialog.showSaveDialog = async () => {
      globalThis.saveDialogShown = true;
      return { canceled: true };
    };
  });
  await page.click('#btn-save');
  await page.waitForTimeout(200);
  asked = await app.evaluate(() => globalThis.saveDialogShown === true);
  assert.equal(asked, true);

  // The page cannot read files outside the examples list.
  const sneaky = await page.evaluate(() => window.omega.openExample('../package.json'));
  assert.equal(sneaky, null);
  if (SCREENSHOT_DIR) await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'example.png') });
});
