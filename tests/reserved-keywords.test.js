'use strict';

/**
 * Reserved keywords: when, otherwise, repeat, define, return.
 *
 * Two error categories:
 *   1. OmegaReservedKeywordError — a reserved word where a variable name
 *      belongs (after `create`, or as a value in an expression).
 *   2. OmegaNotImplementedError — a reserved word starting a statement,
 *      i.e. an attempt to use the feature itself.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  run,
  parseSource,
  OmegaError,
  OmegaSyntaxError,
  OmegaKeywordNameError,
  OmegaReservedKeywordError,
  OmegaNotImplementedError,
} = require('../src/omega');

const RESERVED = [
  { keyword: 'when', feature: 'conditional statements' },
  { keyword: 'otherwise', feature: 'conditional statements' },
  { keyword: 'repeat', feature: 'loops' },
  { keyword: 'define', feature: 'function definitions' },
  { keyword: 'return', feature: 'return statements' },
];

/** Assert that parsing `source` throws `ErrorClass` at line/column. */
function assertError(source, ErrorClass, { message, line, column }) {
  assert.throws(
    () => parseSource(source),
    (err) => {
      assert.ok(err instanceof ErrorClass, `expected ${ErrorClass.name}, got ${err.name}: ${err.message}`);
      if (message) assert.match(err.message, message);
      assert.equal(err.line, line, 'line');
      assert.equal(err.column, column, 'column');
      return true;
    },
  );
}

// ======================================================================
// Category 1: reserved keyword used as an identifier
// ======================================================================

for (const { keyword } of RESERVED) {
  test(`reserved: '${keyword}' cannot be declared as a variable`, () => {
    assertError(`create ${keyword} = 1`, OmegaReservedKeywordError, {
      message: new RegExp(`^'${keyword}' is a reserved keyword and cannot be used as a variable name$`),
      line: 1,
      column: 8,
    });
  });

  test(`reserved: '${keyword}' cannot be referenced as a variable`, () => {
    assertError(`display ${keyword}`, OmegaReservedKeywordError, {
      message: new RegExp(`'${keyword}' is a reserved keyword`),
      line: 1,
      column: 9,
    });
  });
}

test('reserved: error records the keyword and is a syntax error', () => {
  assert.throws(
    () => parseSource('create repeat = 3'),
    (err) => {
      assert.ok(err instanceof OmegaReservedKeywordError);
      assert.ok(err instanceof OmegaKeywordNameError, 'should also be an OmegaKeywordNameError');
      assert.ok(err instanceof OmegaSyntaxError, 'should also be an OmegaSyntaxError');
      assert.equal(err.kind, 'SyntaxError');
      assert.equal(err.keyword, 'repeat');
      return true;
    },
  );
});

test('reserved: position inside a larger expression', () => {
  assertError('create total = 1 + (2 * define)', OmegaReservedKeywordError, {
    message: /'define' is a reserved keyword/,
    line: 1,
    column: 25,
  });
});

test('reserved: position after unary minus', () => {
  assertError('display -return', OmegaReservedKeywordError, { line: 1, column: 10 });
});

test('reserved: position on a later, indented line', () => {
  const source = 'create a = 1\n\n   create otherwise = a';
  assertError(source, OmegaReservedKeywordError, {
    message: /'otherwise' is a reserved keyword/,
    line: 3,
    column: 11,
  });
});

test('reserved: position with tab indentation and CRLF line endings', () => {
  assertError('create a = 1\r\n\tdisplay a * when', OmegaReservedKeywordError, { line: 2, column: 14 });
});

// ======================================================================
// Category 2: recognized but unimplemented feature
// ======================================================================

for (const { keyword, feature } of RESERVED) {
  test(`not implemented: statement starting with '${keyword}'`, () => {
    assertError(`${keyword} x`, OmegaNotImplementedError, {
      message: new RegExp(`^'${keyword}' is recognized, but ${feature} are not implemented yet$`),
      line: 1,
      column: 1,
    });
  });
}

test('not implemented: error has its own kind and records keyword and feature', () => {
  assert.throws(
    () => parseSource('repeat 3'),
    (err) => {
      assert.ok(err instanceof OmegaNotImplementedError);
      assert.ok(err instanceof OmegaError);
      assert.ok(!(err instanceof OmegaSyntaxError), 'should not be reported as a syntax error');
      assert.equal(err.kind, 'NotImplementedError');
      assert.equal(err.keyword, 'repeat');
      assert.equal(err.feature, 'loops');
      return true;
    },
  );
});

test('not implemented: keyword alone on a line', () => {
  assertError('display 1\nreturn', OmegaNotImplementedError, { line: 2, column: 1 });
});

test('not implemented: position on a later, indented line', () => {
  const source = 'create x = 5\ndisplay x\n\n    when x';
  assertError(source, OmegaNotImplementedError, { line: 4, column: 5 });
});

// Future syntax will use characters OMEGA does not know yet (>, :, ...).
// The feature error must win over the lexer's "Unexpected character".
test('not implemented: reported even when the rest of the line uses unknown syntax', () => {
  assertError('create x = 5\nwhen x > 3', OmegaNotImplementedError, {
    message: /'when' is recognized, but conditional statements/,
    line: 2,
    column: 1,
  });
  assertError('repeat 3 times:', OmegaNotImplementedError, { line: 1, column: 1 });
  assertError('define greet(name):', OmegaNotImplementedError, { line: 1, column: 1 });
  assertError('otherwise:', OmegaNotImplementedError, { line: 1, column: 1 });
});

test('not implemented: an earlier lexical error is still reported first', () => {
  assertError('display 1 @ 2\nwhen x', OmegaSyntaxError, {
    message: /Unexpected character '@'/,
    line: 1,
    column: 11,
  });
});

test('not implemented: nothing runs before the error is reported', () => {
  const lines = [];
  assert.throws(
    () => run('display "first"\nrepeat 3', { output: (t) => lines.push(t) }),
    OmegaNotImplementedError,
  );
  assert.deepEqual(lines, []);
});

// ======================================================================
// Words that are NOT reserved keep working
// ======================================================================

test('identifiers containing reserved words are ordinary names', () => {
  const lines = [];
  run(
    [
      'create whenever = 1',
      'create otherwise_value = 2',
      'create repeated = 3',
      'create defined = 4',
      'create returns = 5',
      'create _when = 6',
      'display whenever + otherwise_value + repeated + defined + returns + _when',
    ].join('\n'),
    { output: (t) => lines.push(t) },
  );
  assert.deepEqual(lines, ['21']);
});

test('keywords are case-sensitive: capitalised forms are ordinary names', () => {
  const lines = [];
  run('create When = 1\ncreate REPEAT = 2\ndisplay When + REPEAT', { output: (t) => lines.push(t) });
  assert.deepEqual(lines, ['3']);
});

test('reserved words inside strings are just text', () => {
  const lines = [];
  run('display "when otherwise repeat define return"', { output: (t) => lines.push(t) });
  assert.deepEqual(lines, ['when otherwise repeat define return']);
});

// ======================================================================
// CLI output for both categories
// ======================================================================

function runCli(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omega-test-'));
  try {
    const file = path.join(dir, 'program.omega');
    fs.writeFileSync(file, source);
    const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'index.js'), file], {
      encoding: 'utf8',
    });
    // Replace the temp path so expected output is stable.
    return { code: result.status, stdout: result.stdout, stderr: result.stderr.split(file).join('program.omega') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('CLI: reserved keyword error report', () => {
  const { code, stdout, stderr } = runCli('create x = 1\ncreate when = x\n');
  assert.equal(code, 1);
  assert.equal(stdout, '');
  assert.equal(
    stderr,
    [
      "SyntaxError: 'when' is a reserved keyword and cannot be used as a variable name",
      ' --> program.omega:2:8',
      '  |',
      '2 | create when = x',
      '  |        ^',
      '',
    ].join('\n'),
  );
});

test('CLI: not-implemented feature error report', () => {
  const { code, stdout, stderr } = runCli('create x = 5\nrepeat 3 times:\n  display x\n');
  assert.equal(code, 1);
  assert.equal(stdout, '');
  assert.equal(
    stderr,
    [
      "NotImplementedError: 'repeat' is recognized, but loops are not implemented yet",
      ' --> program.omega:2:1',
      '  |',
      '2 | repeat 3 times:',
      '  | ^',
      '',
    ].join('\n'),
  );
});
