'use strict';

/**
 * Tests for the desktop app's Electron-free parts: the program runner
 * (worker threads) and the editor's text helpers. The window itself is
 * tested by desktop/e2e/app.e2e.js (npm run test:desktop).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { ProgramRunner } = require('../desktop/runner');
const { highlight, offsetAt, positionAt, lineCount } = require('../desktop/renderer/text-tools');
const { KEYWORDS, RESERVED_KEYWORDS, TokenType } = require('../src/lexer/token');

const FIXTURES = path.join(__dirname, 'fixtures');

/** Start a run and resolve with { lines, result } when it finishes. */
function runProgram(runner, source, fileName = 'test.omega') {
  return new Promise((resolve) => {
    const lines = [];
    runner.start(source, fileName, {
      onOutput: (batch) => lines.push(...batch),
      onFinish: (result) => resolve({ lines, result }),
    });
  });
}

// ----- ProgramRunner -----

test('runner: runs a program and collects its output', async () => {
  const runner = new ProgramRunner();
  const { lines, result } = await runProgram(
    runner,
    'create name = "OMEGA"\ncreate number = 10\ndisplay name\ndisplay number * 5',
  );
  assert.deepEqual(lines, ['OMEGA', '50']);
  assert.equal(result.status, 'ok');
  assert.equal(typeof result.durationMs, 'number');
  assert.equal(runner.running, false);
});

test('runner: many output lines arrive complete and in order', async () => {
  const runner = new ProgramRunner();
  const source = Array.from({ length: 1000 }, (_, i) => `display ${i}`).join('\n');
  const { lines, result } = await runProgram(runner, source);
  assert.equal(result.status, 'ok');
  assert.deepEqual(lines, Array.from({ length: 1000 }, (_, i) => String(i)));
});

test('runner: OMEGA errors come back with position and formatted report', async () => {
  const runner = new ProgramRunner();
  const { lines, result } = await runProgram(runner, 'display 1\ndisplay 2 / 0', 'calc.omega');
  assert.deepEqual(lines, ['1']);
  assert.equal(result.status, 'error');
  assert.equal(result.error.kind, 'RuntimeError');
  assert.equal(result.error.message, 'Division by zero');
  assert.equal(result.error.line, 2);
  assert.equal(result.error.column, 11);
  assert.match(result.error.report, /^RuntimeError: Division by zero\n --> calc\.omega:2:11\n/);
});

test('runner: syntax and not-implemented errors are reported too', async () => {
  const runner = new ProgramRunner();
  let { result } = await runProgram(runner, 'display (1 +');
  assert.equal(result.error.kind, 'SyntaxError');
  ({ result } = await runProgram(runner, 'repeat 3'));
  assert.equal(result.error.kind, 'NotImplementedError');
});

test('runner: stop() ends a program that never finishes', async () => {
  const runner = new ProgramRunner({ workerPath: path.join(FIXTURES, 'forever-worker.js') });
  const finished = new Promise((resolve) => {
    runner.start('', 'x.omega', {
      onOutput: (lines) => {
        assert.deepEqual(lines, ['started']);
        runner.stop();
      },
      onFinish: resolve,
    });
  });
  const result = await finished;
  assert.equal(result.status, 'stopped');
  assert.equal(runner.running, false);
});

test('runner: starting a new run stops the previous one', async () => {
  const runner = new ProgramRunner({ workerPath: path.join(FIXTURES, 'forever-worker.js') });
  const results = [];
  const first = new Promise((resolve) => {
    runner.start('', 'a.omega', { onOutput() {}, onFinish: (r) => resolve(results.push(['a', r.status])) });
  });
  runner.workerPath = require.resolve('../desktop/run-worker.js'); // second run: real worker
  const second = runProgram(runner, 'display "second"');
  await first;
  const { lines, result } = await second;
  assert.deepEqual(results, [['a', 'stopped']]);
  assert.deepEqual(lines, ['second']);
  assert.equal(result.status, 'ok');
});

test('runner: a worker crash is reported, not thrown', async () => {
  const runner = new ProgramRunner({ workerPath: path.join(FIXTURES, 'throwing-worker.js') });
  const { result } = await runProgram(runner, '');
  assert.equal(result.status, 'crashed');
  assert.match(result.message, /fixture failure/);
});

test('runner: stop() with nothing running does nothing', () => {
  const runner = new ProgramRunner();
  assert.doesNotThrow(() => runner.stop());
  assert.equal(runner.running, false);
});

// ----- syntax highlighting -----

const LANGUAGE = {
  keywords: Object.keys(KEYWORDS).filter((k) => !RESERVED_KEYWORDS.has(KEYWORDS[k])),
  reserved: Object.keys(KEYWORDS).filter((k) => RESERVED_KEYWORDS.has(KEYWORDS[k])),
};

test('highlight: the language info split matches token.js', () => {
  assert.deepEqual(LANGUAGE.keywords.sort(), ['create', 'display']);
  assert.deepEqual(LANGUAGE.reserved.sort(), ['define', 'otherwise', 'repeat', 'return', 'when']);
  assert.ok(RESERVED_KEYWORDS.has(TokenType.WHEN));
});

test('highlight: marks keywords, names, numbers, strings and operators', () => {
  assert.equal(
    highlight('create total = (price * 2) + "x"', LANGUAGE),
    '<span class="tok-keyword">create</span> <span class="tok-name">total</span> ' +
      '<span class="tok-operator">=</span> <span class="tok-paren">(</span>' +
      '<span class="tok-name">price</span> <span class="tok-operator">*</span> ' +
      '<span class="tok-number">2</span><span class="tok-paren">)</span> ' +
      '<span class="tok-operator">+</span> <span class="tok-string">&quot;x&quot;</span>',
  );
});

test('highlight: reserved keywords have their own class; look-alike names do not', () => {
  assert.equal(highlight('when', LANGUAGE), '<span class="tok-reserved">when</span>');
  assert.equal(highlight('whenever', LANGUAGE), '<span class="tok-name">whenever</span>');
  assert.equal(highlight('When', LANGUAGE), '<span class="tok-name">When</span>');
});

test('highlight: strings with escapes, keywords inside strings, unterminated strings', () => {
  assert.equal(
    highlight('"say \\"create\\""', LANGUAGE),
    '<span class="tok-string">&quot;say \\&quot;create\\&quot;&quot;</span>',
  );
  assert.equal(
    highlight('display "open\ndisplay 1', LANGUAGE),
    '<span class="tok-keyword">display</span> <span class="tok-string">&quot;open</span>\n' +
      '<span class="tok-keyword">display</span> <span class="tok-number">1</span>',
  );
});

test('highlight: HTML in the source is escaped and unknown characters kept', () => {
  assert.equal(highlight('<b>&@', LANGUAGE), '&lt;<span class="tok-name">b</span>&gt;&amp;@');
});

test('highlight: output text equals input text', () => {
  const source = 'create x = 5\n\tdisplay -x * (2 + 3) @ "a\\nb" 😀 when\r\n';
  const html = highlight(source, LANGUAGE);
  const text = html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
  assert.equal(text, source);
});

// ----- positions -----

test('offsetAt / positionAt: round trip on plain text', () => {
  const text = 'create x = 1\ndisplay x\n\ndisplay 2';
  for (let offset = 0; offset <= text.length; offset += 1) {
    const { line, column } = positionAt(text, offset);
    assert.equal(offsetAt(text, line, column), offset, `offset ${offset}`);
  }
  assert.deepEqual(positionAt(text, text.indexOf('x =')), { line: 1, column: 8 });
  assert.deepEqual(positionAt(text, text.indexOf('x\n')), { line: 2, column: 9 });
  assert.equal(offsetAt(text, 2, 9), text.indexOf('x\n\n'));
});

test('offsetAt / positionAt: columns count an emoji as one', () => {
  const text = 'display "😀" @';
  assert.equal(offsetAt(text, 1, 13), text.indexOf('@'));
  assert.deepEqual(positionAt(text, text.indexOf('@')), { line: 1, column: 13 });
});

test('offsetAt clamps positions past the end of a line or the text', () => {
  const text = 'ab\ncd';
  assert.equal(offsetAt(text, 1, 99), 2);
  assert.equal(offsetAt(text, 9, 1), text.length);
});

test('lineCount', () => {
  assert.equal(lineCount(''), 1);
  assert.equal(lineCount('a'), 1);
  assert.equal(lineCount('a\nb\n'), 3);
});
