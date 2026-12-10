'use strict';

/**
 * OMEGA desktop app — page logic: the editor, the output panel and the
 * toolbar. Everything outside the page (files, running programs) goes
 * through `window.omega`, defined in preload.js.
 */

(function () {
  const api = window.omega;
  const { highlight, offsetAt, positionAt, lineCount } = window.OmegaText;

  const MAX_OUTPUT_LINES = 10000;
  const STARTER_PROGRAM = [
    'create name = "OMEGA"',
    'create number = 10',
    'create result = number * 5',
    'display name',
    'display result',
    '',
  ].join('\n');

  const $ = (id) => document.getElementById(id);
  const els = {
    code: $('code'),
    layer: $('layer'),
    highlight: $('highlight'),
    gutter: $('gutter'),
    errorLine: $('error-line'),
    fileName: $('file-name'),
    dirtyMark: $('dirty-mark'),
    output: $('output'),
    runStatus: $('run-status'),
    statusMessage: $('status-message'),
    cursor: $('cursor-position'),
    version: $('version'),
    workspace: $('workspace'),
    splitter: $('splitter'),
    run: $('btn-run'),
    stop: $('btn-stop'),
  };

  const state = {
    language: { keywords: [], reserved: [] },
    name: 'untitled.omega',
    savedContent: '',
    dirty: false,
    running: false,
    error: null, // { line, column } of the last error shown in the editor
    outputLines: 0,
    outputTruncated: false,
  };

  // ----- editor rendering -----

  function render() {
    const text = els.code.value;
    // A trailing newline in a <pre> adds no visible line; pad so heights match.
    els.highlight.innerHTML = highlight(text, state.language) + '\n';

    const count = lineCount(text);
    const numbers = [];
    for (let i = 1; i <= count; i += 1) {
      numbers.push(
        state.error && state.error.line === i ? `<span class="error-number">${i}</span>` : String(i),
      );
    }
    els.gutter.innerHTML = numbers.join('\n') + '\n';
    syncScroll();
  }

  function syncScroll() {
    const { scrollTop, scrollLeft } = els.code;
    els.layer.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    els.gutter.style.transform = `translateY(${-scrollTop}px)`;
  }

  function lineHeight() {
    return parseFloat(getComputedStyle(els.code).lineHeight);
  }

  function showErrorLine(line) {
    const paddingTop = parseFloat(getComputedStyle(els.code).paddingTop);
    els.errorLine.style.top = `${paddingTop + (line - 1) * lineHeight()}px`;
    els.errorLine.hidden = false;
  }

  function clearErrorMarker() {
    if (!state.error) return;
    state.error = null;
    els.errorLine.hidden = true;
    render();
  }

  function updateCursor() {
    const { line, column } = positionAt(els.code.value, els.code.selectionStart);
    els.cursor.textContent = `Ln ${line}, Col ${column}`;
  }

  function goTo(line, column) {
    const offset = offsetAt(els.code.value, line, column);
    els.code.focus();
    els.code.setSelectionRange(offset, offset);
    // Scroll so the line is comfortably in view.
    const target = (line - 1) * lineHeight();
    const view = els.code.clientHeight;
    if (target < els.code.scrollTop || target > els.code.scrollTop + view - 3 * lineHeight()) {
      els.code.scrollTop = Math.max(0, target - view / 3);
    }
    updateCursor();
    syncScroll();
  }

  /** Insert text at the cursor, keeping the browser's undo history. */
  function insertText(text) {
    document.execCommand('insertText', false, text);
  }

  // ----- document state -----

  function updateTitle() {
    els.fileName.textContent = state.name;
    els.dirtyMark.hidden = !state.dirty;
    document.title = `${state.dirty ? '● ' : ''}${state.name} — OMEGA`;
  }

  function setDirty(dirty) {
    if (dirty === state.dirty) return;
    state.dirty = dirty;
    api.setDirty(dirty);
    updateTitle();
  }

  function setDocument({ name, content }, message) {
    els.code.value = content;
    state.name = name;
    state.savedContent = content;
    state.dirty = true; // force the update below
    setDirty(false);
    state.error = null;
    els.errorLine.hidden = true;
    els.code.scrollTop = 0;
    els.code.scrollLeft = 0;
    render();
    goTo(1, 1);
    setStatus(message || '');
  }

  function setStatus(message) {
    els.statusMessage.textContent = message;
  }

  /** Make sure unsaved changes are saved or discarded. Resolves false to cancel. */
  async function ensureSaved() {
    if (!state.dirty) return true;
    const choice = await api.confirmUnsaved();
    if (choice === 'save') return save(false);
    return choice === 'discard';
  }

  async function save(saveAs) {
    const content = els.code.value;
    const result = await api.saveFile(content, saveAs);
    if (!result) return false;
    state.name = result.name;
    state.savedContent = content;
    setDirty(els.code.value !== content);
    updateTitle();
    setStatus(`Saved ${result.name}`);
    return true;
  }

  // ----- output -----

  function appendOutput(text, className) {
    if (className) {
      const span = document.createElement('span');
      span.className = className;
      span.textContent = text + '\n';
      els.output.appendChild(span);
    } else {
      els.output.appendChild(document.createTextNode(text + '\n'));
    }
  }

  function scrollOutputToEnd() {
    els.output.scrollTop = els.output.scrollHeight;
  }

  function clearOutput() {
    els.output.textContent = '';
    state.outputLines = 0;
    state.outputTruncated = false;
  }

  function setRunStatus(text, kind) {
    els.runStatus.textContent = text;
    els.runStatus.className = `run-status ${kind || ''}`;
  }

  function setRunning(running) {
    state.running = running;
    els.stop.disabled = !running;
  }

  // ----- running programs -----

  function runProgram() {
    clearErrorMarker();
    clearOutput();
    appendOutput(`Running ${state.name}`, 'meta');
    setRunStatus('running…');
    setRunning(true);
    api.run(els.code.value);
  }

  api.onOutput((lines) => {
    if (state.outputTruncated) return;
    const room = MAX_OUTPUT_LINES - state.outputLines;
    const shown = lines.slice(0, room);
    if (shown.length > 0) appendOutput(shown.join('\n'));
    state.outputLines += shown.length;
    if (shown.length < lines.length) {
      state.outputTruncated = true;
      appendOutput(`… output truncated after ${MAX_OUTPUT_LINES} lines`, 'meta');
    }
    scrollOutputToEnd();
  });

  api.onFinished((result) => {
    setRunning(false);
    const time = `${result.durationMs} ms`;

    switch (result.status) {
      case 'ok':
        appendOutput(`Finished in ${time}`, 'meta');
        setRunStatus(`finished in ${time}`, 'ok');
        setStatus('');
        break;

      case 'error': {
        const { error } = result;
        appendOutput(error.report, 'error-report');
        const button = document.createElement('button');
        button.className = 'goto';
        button.textContent = `Go to line ${error.line}, column ${error.column}`;
        button.addEventListener('click', () => goTo(error.line, error.column));
        els.output.appendChild(button);

        state.error = { line: error.line, column: error.column };
        render();
        showErrorLine(error.line);
        setRunStatus(`${error.kind} at ${error.line}:${error.column}`, 'error');
        setStatus(`${error.kind}: ${error.message}`);
        break;
      }

      case 'stopped':
        appendOutput(`Stopped after ${time}`, 'meta');
        setRunStatus('stopped');
        break;

      default:
        appendOutput(`Internal error — this is a bug in OMEGA, not in your program:\n${result.message}`, 'error-report');
        setRunStatus('internal error', 'error');
    }
    scrollOutputToEnd();
  });

  // ----- commands -----

  const commands = {
    async new() {
      if (await ensureSaved()) setDocument(await api.newFile(), 'New program');
    },
    async open() {
      if (!(await ensureSaved())) return;
      const doc = await api.openFile();
      if (doc) setDocument(doc, `Opened ${doc.name}`);
    },
    async 'open-example'(name) {
      if (!(await ensureSaved())) return;
      const doc = await api.openExample(name);
      if (doc) setDocument(doc, `Example ${name} — Save As to keep your own copy`);
    },
    save: () => save(false),
    'save-as': () => save(true),
    run: runProgram,
    stop: () => api.stop(),
    'clear-output': () => {
      clearOutput();
      setRunStatus('');
    },
    async close() {
      if (await ensureSaved()) api.closeWindow();
    },
  };

  api.onCommand((command, payload) => {
    if (commands[command]) commands[command](payload);
  });

  $('btn-new').addEventListener('click', () => commands.new());
  $('btn-open').addEventListener('click', () => commands.open());
  $('btn-save').addEventListener('click', () => commands.save());
  els.run.addEventListener('click', () => commands.run());
  els.stop.addEventListener('click', () => commands.stop());
  $('btn-clear').addEventListener('click', () => commands['clear-output']());

  // ----- editor events -----

  els.code.addEventListener('input', () => {
    clearErrorMarker();
    render();
    setDirty(els.code.value !== state.savedContent);
    updateCursor();
  });

  els.code.addEventListener('scroll', syncScroll);
  ['keyup', 'click', 'select'].forEach((type) => els.code.addEventListener(type, updateCursor));

  els.code.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      commands.run();
    } else if (event.key === 'Tab' && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      insertText('  ');
    } else if (event.key === 'Enter' && !event.shiftKey) {
      // Keep the current line's indentation on the new line.
      const value = els.code.value;
      const lineStart = value.lastIndexOf('\n', els.code.selectionStart - 1) + 1;
      const indent = /^[ \t]*/.exec(value.slice(lineStart))[0];
      event.preventDefault();
      insertText('\n' + indent);
    }
  });

  // ----- splitter -----

  function setOutputHeight(px) {
    const total = els.workspace.clientHeight;
    const clamped = Math.min(Math.max(px, 90), Math.max(90, total - 140));
    els.workspace.style.setProperty('--output-height', `${clamped}px`);
  }

  function currentOutputHeight() {
    return els.workspace.clientHeight - els.splitter.offsetTop - els.splitter.offsetHeight;
  }

  els.splitter.addEventListener('mousedown', (event) => {
    event.preventDefault();
    els.splitter.classList.add('dragging');
    const bottom = els.workspace.getBoundingClientRect().bottom;
    const move = (e) => setOutputHeight(bottom - e.clientY);
    const up = () => {
      els.splitter.classList.remove('dragging');
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  });

  els.splitter.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      setOutputHeight(currentOutputHeight() + (event.key === 'ArrowUp' ? 20 : -20));
    }
  });

  // ----- start-up -----

  async function start() {
    state.language = await api.languageInfo();
    els.version.textContent = `OMEGA ${state.language.version}`;
    const initial = await api.initialFile();
    if (initial) setDocument(initial, `Opened ${initial.name}`);
    else setDocument({ name: 'untitled.omega', content: STARTER_PROGRAM }, 'Press F5 to run');
    els.code.focus();
  }

  start();
})();
