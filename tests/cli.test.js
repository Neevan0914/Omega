'use strict';

/**
 * End-to-end tests: run `node src/index.js <file>` as a real process.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { formatError, OmegaSyntaxError } = require('../src/errors/errors');

const ROOT = path.join(__dirname, '..');
const ENTRY = path.join(ROOT, 'src', 'index.js');

function omega(...args) {
  const result = spawnSync(process.execPath, [ENTRY, ...args], { cwd: ROOT, encoding: 'utf8' });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

const tempDirs = [];
test.after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** Write a temporary .omega file and return its path. */
function tempProgram(source, name = 'program.omega') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omega-test-'));
  tempDirs.push(dir);
  const file = path.join(dir, name);
  fs.writeFileSync(file, source);
  return file;
}

test('runs examples/hello.omega', () => {
  const { code, stdout, stderr } = omega('examples/hello.omega');
  assert.equal(stderr, '');
  assert.equal(stdout, 'OMEGA\n50\n');
  assert.equal(code, 0);
});

test('runs examples/arithmetic.omega', () => {
  const { code, stdout } = omega('examples/arithmetic.omega');
  assert.equal(stdout, 'Subtotal:\n50\nTotal:\n45\n15\n55\n');
  assert.equal(code, 0);
});

test('runs the milestone 2 examples', () => {
  const expected = {
    'examples/decisions.omega': 'Warm\nGood day for a walk\n',
    'examples/loops.omega':
      'Hip hip hooray!\nHip hip hooray!\nHip hip hooray!\n5\n4\n3\n2\n1\nLift off!\n' +
      '1 + 2 + ... + 100 = 5050\n',
    'examples/functions.omega': 'Hello, Ada!\nArea: 40\n10! = 3628800\n',
    'examples/times-table.omega': Array.from({ length: 10 }, (_, i) => `${i + 1} x 7 = ${(i + 1) * 7}\n`).join(''),
  };
  for (const [file, stdout] of Object.entries(expected)) {
    const result = omega(file);
    assert.equal(result.stderr, '', file);
    assert.equal(result.stdout, stdout, file);
    assert.equal(result.code, 0, file);
  }
});

test('runtime errors inside functions show the call trace', () => {
  const file = tempProgram('define half(n)\n  return n / 0\nend\ndisplay half(4)\n');
  const { code, stderr } = omega(file);
  assert.equal(code, 1);
  assert.equal(
    stderr.split(file).join('program.omega'),
    [
      'RuntimeError: Division by zero',
      ' --> program.omega:2:12',
      '  |',
      '2 |   return n / 0',
      '  |            ^',
      "  = in 'half', called from program.omega:4:9",
      '',
    ].join('\n'),
  );
});

test('deep recursion works from the command line (programs run with a large stack)', () => {
  let body = 'return 1 + f(n - 1)';
  for (let i = 0; i < 8; i += 1) body = `when true\n${body}\nend`;
  const file = tempProgram(`define f(n)\nwhen n == 0\nreturn 0\nend\n${body}\nend\ndisplay f(999)\n`);
  const { code, stdout, stderr } = omega(file);
  assert.equal(stderr, '');
  assert.equal(stdout, '999\n');
  assert.equal(code, 0);
});

test('syntax error: formatted report on stderr, exit code 1', () => {
  const { code, stdout, stderr } = omega('examples/errors/syntax-error.omega');
  assert.equal(code, 1);
  assert.equal(stdout, '');
  assert.equal(
    stderr,
    [
      "SyntaxError: Expected ')' to close '(' opened at line 2, column 13 but found end of line",
      ' --> examples/errors/syntax-error.omega:2:19',
      '  |',
      '2 | display x * (2 + 3',
      '  |                   ^',
      '',
    ].join('\n'),
  );
});

test('runtime error: formatted report on stderr, exit code 1', () => {
  const { code, stdout, stderr } = omega('examples/errors/runtime-error.omega');
  assert.equal(code, 1);
  assert.equal(stdout, '');
  assert.match(stderr, /^RuntimeError: Variable 'missing' is not declared/);
  assert.match(stderr, /runtime-error\.omega:2:17/);
});

test('output before a runtime error is still printed', () => {
  const file = tempProgram('display "before"\ndisplay 1 / 0\ndisplay "after"\n');
  const { code, stdout, stderr } = omega(file);
  assert.equal(code, 1);
  assert.equal(stdout, 'before\n');
  assert.match(stderr, /RuntimeError: Division by zero/);
});

test('CRLF source files run correctly', () => {
  const file = tempProgram('create a = 2\r\ncreate b = a * 21\r\ndisplay b\r\n');
  const { code, stdout } = omega(file);
  assert.equal(stdout, '42\n');
  assert.equal(code, 0);
});

test('no arguments prints usage, exit code 2', () => {
  const { code, stderr } = omega();
  assert.equal(code, 2);
  assert.match(stderr, /Usage: node src\/index\.js <file\.omega>/);
});

test('--help prints usage on stdout, exit code 0', () => {
  const { code, stdout } = omega('--help');
  assert.equal(code, 0);
  assert.match(stdout, /Usage:/);
});

test('--version prints the version', () => {
  const { code, stdout } = omega('--version');
  assert.equal(code, 0);
  assert.match(stdout, /^OMEGA \d+\.\d+\.\d+\n$/);
});

test('missing file, exit code 2', () => {
  const { code, stderr } = omega('does-not-exist.omega');
  assert.equal(code, 2);
  assert.match(stderr, /cannot read 'does-not-exist\.omega': file not found/);
});

test('wrong extension is rejected, exit code 2', () => {
  const { code, stderr } = omega('package.json');
  assert.equal(code, 2);
  assert.match(stderr, /must end in '\.omega'/);
});

test('more than one file argument is rejected, exit code 2', () => {
  const { code, stderr } = omega('examples/hello.omega', 'examples/arithmetic.omega');
  assert.equal(code, 2);
  assert.match(stderr, /^Error: expected exactly one source file, got 2\n/);
});

test('unknown option is reported as such, exit code 2', () => {
  for (const args of [['--frobnicate'], ['-x'], ['examples/hello.omega', '--frobnicate']]) {
    const { code, stdout, stderr } = omega(...args);
    assert.equal(code, 2, args.join(' '));
    assert.equal(stdout, '');
    assert.match(stderr, new RegExp(`^Error: unknown option '${args.find((a) => a.startsWith('-'))}'\n`));
    assert.match(stderr, /Usage:/);
  }
});

test('--help and --version work after the file name too', () => {
  assert.match(omega('examples/hello.omega', '--help').stdout, /^Usage:/);
  assert.match(omega('examples/hello.omega', '-v').stdout, /^OMEGA \d/);
});

test('a file starting with a UTF-8 byte order mark runs', () => {
  const file = tempProgram('\uFEFFcreate a = 2\ndisplay a * 21\n');
  const { code, stdout, stderr } = omega(file);
  assert.equal(stderr, '');
  assert.equal(stdout, '42\n');
  assert.equal(code, 0);
});

test('errors on line 1 of a file with a byte order mark are reported correctly', () => {
  const file = tempProgram('\uFEFFdisplay 1 @ 2\n');
  const { code, stderr } = omega(file);
  assert.equal(code, 1);
  assert.equal(
    stderr.split(file).join('program.omega'),
    [
      "SyntaxError: Unexpected character '@'",
      ' --> program.omega:1:11',
      '  |',
      '1 | display 1 @ 2',
      '  |           ^',
      '',
    ].join('\n'),
  );
});

test('deeply nested expressions give an OMEGA error, not a crash', () => {
  const file = tempProgram(`display ${'('.repeat(5000)}1${')'.repeat(5000)}\n`);
  const { code, stderr } = omega(file);
  assert.equal(code, 1);
  assert.match(stderr, /^SyntaxError: Expression is nested too deeply/);
  assert.doesNotMatch(stderr, /RangeError|at .*\.js/);
});

test('overflow gives a runtime error report', () => {
  const big = '1' + '0'.repeat(200);
  const file = tempProgram(`create big = ${big}\ndisplay big * big\n`);
  const { code, stderr } = omega(file);
  assert.equal(code, 1);
  assert.match(stderr, /^RuntimeError: Result of '\*' is too large to represent\n --> .*:2:13/);
});

test('keyword used as a variable name: formatted report, exit code 1', () => {
  const file = tempProgram('create count = 1\ndisplay count + display\n');
  const { code, stdout, stderr } = omega(file);
  assert.equal(code, 1);
  assert.equal(stdout, '');
  assert.equal(
    stderr.split(file).join('program.omega'),
    [
      "SyntaxError: 'display' is a keyword and cannot be used as a variable name",
      ' --> program.omega:2:17',
      '  |',
      '2 | display count + display',
      '  |                 ^',
      '',
    ].join('\n'),
  );
});

// ----- error formatting (unit) -----

test('formatError aligns the caret with the error column', () => {
  const source = 'create a = 1\ncreate b = a @ 2';
  const text = formatError(new OmegaSyntaxError("Unexpected character '@'", 2, 14), source, 'x.omega');
  assert.equal(
    text,
    [
      "SyntaxError: Unexpected character '@'",
      ' --> x.omega:2:14',
      '  |',
      '2 | create b = a @ 2',
      '  |              ^',
    ].join('\n'),
  );
});

test('formatError widens the gutter for multi-digit line numbers', () => {
  const source = Array.from({ length: 12 }, (_, i) => `display ${i}`).join('\n');
  const text = formatError(new OmegaSyntaxError('Oops', 12, 9), source, 'x.omega');
  assert.equal(
    text,
    ['SyntaxError: Oops', '  --> x.omega:12:9', '   |', '12 | display 11', '   |         ^'].join('\n'),
  );
});

test('formatError keeps tabs so the caret lines up under tab-indented code', () => {
  const text = formatError(new OmegaSyntaxError('Oops', 1, 4), '\t\tx @', 'x.omega');
  assert.equal(text.split('\n')[4], '  | \t\t ^');
});

test('formatError: the caret counts an emoji as one character but two cells', () => {
  const text = formatError(new OmegaSyntaxError("Unexpected character '@'", 1, 13), 'display "😀" @', 'x.omega');
  assert.equal(text.split('\n')[4], '  |              ^');
});

test('formatError: wide CJK characters take two cells', () => {
  // '@' is character 14; the 13 before it take 9 + 2 + 2 + 1 + 1 = 15 cells.
  const text = formatError(new OmegaSyntaxError('Oops', 1, 14), 'display "日本" @', 'x.omega');
  assert.equal(text.split('\n')[4], '  | ' + ' '.repeat(15) + '^');
});

test('formatError: combining accents take no cells', () => {
  // "e" + U+0301 COMBINING ACUTE ACCENT is two characters, displayed as one.
  const text = formatError(new OmegaSyntaxError('Oops', 1, 14), 'display "e\u0301" @', 'x.omega');
  assert.equal(text.split('\n')[4], '  |             ^');
});

test('formatError: a leading byte order mark is not shown', () => {
  const text = formatError(new OmegaSyntaxError('Oops', 1, 1), '\uFEFFdisplay', 'x.omega');
  assert.equal(text.split('\n')[3], '1 | display');
});

test('formatError without a filename', () => {
  const text = formatError(new OmegaSyntaxError('Oops', 1, 1), 'display', undefined);
  assert.match(text, /--> line 1:1/);
});
