# OMEGA Desktop App

A desktop editor for OMEGA programs: write code with syntax highlighting,
run it, and see output and errors side by side. It is built with Electron
and runs the same interpreter as the command line (`src/`).

![](../desktop/build/icon.png)

## Using the app

| Action | How |
| --- | --- |
| Run the program | **Run** button, **F5**, or **Ctrl+Enter** |
| Stop a running program | **Stop** button or **Shift+F5** |
| New / Open / Save / Save As | toolbar buttons, **Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+Shift+S** |
| Open a bundled example | **File → Open Example** |
| Jump to an error | **Go to line …** button under the error |
| Resize the output panel | drag the bar between editor and output (or focus it and use ↑/↓) |
| Zoom | **View → Zoom In / Zoom Out / Actual Size** |

- Keywords, `true` / `false`, strings, numbers, operators and `//`
  comments are highlighted. A keyword reserved for a future feature
  would get a dashed underline (none is reserved at the moment).
- After an error, the line is marked in the editor and its number turns
  red. The full error report, the same one the CLI prints, is shown
  in the output panel. Editing the code clears the marker.
- **Tab** inserts two spaces; **Enter** keeps the current indentation.
- Files keep their line endings (Windows `CRLF` or Unix `LF`) and byte
  order mark when saved.
- Examples open as new documents, so **Save** asks where to put your own
  copy and the bundled example is never changed.
- Closing the window, **New** or **Open** with unsaved changes asks
  whether to save first.
- Opening a `.omega` file with the app (double-click after installing,
  or `OMEGA.exe program.omega`) loads it at start-up.
- Output is limited to 10,000 lines per run so a very chatty program
  cannot slow the window down.

## Running from source

```bash
npm install
```

```bash
npm run desktop
```

`npm install` downloads Electron and the build tools; they are only
needed for the desktop app. The command-line interpreter still needs no
installation.

## Downloading a ready-made Windows `.exe`

Every push builds the app on a Windows machine with GitHub Actions
(`.github/workflows/windows-build.yml`), runs all tests there, and keeps
the results for 30 days:

1. Open the repository on GitHub and go to the **Actions** tab.
2. Choose **Windows build**, then the newest run with a green check.
3. Under **Artifacts** at the bottom, download **OMEGA-portable-exe** or
   **OMEGA-installer-exe** (you must be signed in to GitHub).
4. Unzip the download to get the `.exe`.

To build without pushing, use **Run workflow** on the same page.

## Building the Windows `.exe`

```bash
npm run dist:win
```

This writes two files to `dist/`:

| File | What it is |
| --- | --- |
| `OMEGA-<version>-portable.exe` | A single file that runs without installing. It unpacks itself to a temporary folder on each start, so it opens a few seconds slower. |
| `OMEGA-Setup-<version>.exe` | An installer: Start menu and desktop shortcuts, an uninstaller, and `.omega` files open in OMEGA. |

Notes:

- **Build on Windows for both files.** On Linux or macOS, the portable
  `.exe` builds without extra tools, but the installer also needs a
  working [Wine](https://www.winehq.org/), because electron-builder runs
  part of the installer during the build.
- The `.exe` files are **not code-signed**. Windows SmartScreen will
  show "Windows protected your PC" the first time; choose **More info →
  Run anyway**. Signing needs a code-signing certificate; see
  electron-builder's `win.signtoolOptions` / `CSC_LINK` settings.
- The publisher name shown by Windows comes from `"author"` in
  `package.json`.

`npm run dist:linux` builds a Linux version into `dist/linux-unpacked/`.

## Tests

The parts that do not need Electron (the program runner and the
editor's text helpers) are covered by `npm test` in
`tests/desktop.test.js`.

The window itself has end-to-end tests that launch the app and click
through it with Playwright:

```bash
npm run test:desktop
```

To test a packaged build instead of the source, point `OMEGA_APP` at
its executable, e.g. `OMEGA_APP=dist/linux-unpacked/omega-lang`. On a
Linux machine without a display, run the command under `xvfb-run -a`.

## How it is built

```
desktop/
  main.js            Electron main process: window, menus, dialogs, files, running programs
  preload.js         The only bridge to the page: exposes window.omega
  language-info.js   Keyword groups for highlighting, read from src/lexer/token.js
  renderer/
    index.html       Page layout
    styles.css       Look and feel
    app.js           Editor, output panel, toolbar, commands
    text-tools.js    Syntax highlighting and line/column helpers (also used by tests)
  build/icon.png     App icon (converted to .ico for Windows by electron-builder)
  e2e/app.e2e.js     End-to-end tests
```

- **Same interpreter, same runner.** The app runs programs with
  `ProgramRunner` from `src/runner/`, exactly as the command line does,
  so output, error reports and limits always agree.
- **The window never freezes.** Each run happens in a worker thread.
  **Stop** terminates the worker, so even a `repeat while true` loop can
  be stopped, and output it displayed before looping still appears.
  Each program is limited to 512 MB of memory.
- **Highlighting follows the language.** The keyword list is read from
  `src/lexer/token.js`, so a keyword added there, or moved out of the
  reserved list when its feature is built, is highlighted correctly
  without touching the app.
- **Security.** The page runs with `contextIsolation`, `sandbox` and no
  Node.js access, under a strict Content Security Policy. It can only
  call the functions in `preload.js`. It never handles file paths: the
  main process chooses files through dialogs, and examples are looked
  up by name in a fixed list. The page cannot navigate or open windows.
- **No network access.** The app makes no network requests (spell
  checking is off, so Electron does not download dictionaries).
