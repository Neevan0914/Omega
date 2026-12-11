'use strict';

/**
 * Keywords cannot be used as names, and the reserved-keyword mechanism
 * (for words kept for future features) still works.
 *
 * Error categories:
 *   OmegaKeywordNameError      a keyword where a name belongs
 *   OmegaReservedKeywordError  the same, for a reserved keyword
 *   OmegaNotImplementedError   a statement starting with a reserved keyword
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
const { KEYWORDS, RESERVED_KEYWORDS, TokenType } = require('../src/lexer/token');

const ALL_KEYWORDS = Object.keys(KEYWORDS);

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

/** Run `fn` with `type` temporarily reserved for `feature`. */
function withReserved(type, feature, fn) {
  RESERVED_KEYWORDS.set(type, feature);
  try {
    fn();
  } finally {
    RESERVED_KEYWORDS.delete(type);
  }
}

test('the keyword list', () => {
  assert.deepEqual(ALL_KEYWORDS.sort(), [
    'and', 'change', 'create', 'define', 'display', 'end', 'false', 'not',
    'or', 'otherwise', 'repeat', 'return', 'times', 'true', 'when', 'while',
  ]);
});

test('no keyword is reserved at the moment', () => {
  assert.equal(RESERVED_KEYWORDS.size, 0);
});

// ----- keywords where a name belongs -----

for (const keyword of ALL_KEYWORDS) {
  test(`'${keyword}' cannot be created, changed or defined`, () => {
    const message = new RegExp(`^'${keyword}' is a keyword and cannot be used as a variable name$`);
    assertError(`create ${keyword} = 1`, OmegaKeywordNameError, { message, line: 1, column: 8 });
    assertError(`change ${keyword} = 1`, OmegaKeywordNameError, { message, line: 1, column: 8 });
    assertError(`define ${keyword}()\nend`, OmegaKeywordNameError, { message, line: 1, column: 8 });
    assertError(`define f(a, ${keyword})\nend`, OmegaKeywordNameError, { message, line: 1, column: 13 });
  });
}

// Keywords that cannot start an expression are reported as names there too.
for (const keyword of ['create', 'change', 'display', 'when', 'otherwise', 'repeat', 'times',
  'while', 'define', 'return', 'end', 'and', 'or']) {
  test(`'${keyword}' cannot be used as a value`, () => {
    assertError(`display ${keyword}`, OmegaKeywordNameError, {
      message: new RegExp(`^'${keyword}' is a keyword`),
      line: 1,
      column: 9,
    });
  });
}

test('keyword-as-name errors are syntax errors that record the keyword', () => {
  assert.throws(
    () => parseSource('create while = 1'),
    (err) => {
      assert.ok(err instanceof OmegaKeywordNameError);
      assert.ok(err instanceof OmegaSyntaxError);
      assert.ok(!(err instanceof OmegaReservedKeywordError));
      assert.equal(err.kind, 'SyntaxError');
      assert.equal(err.keyword, 'while');
      return true;
    },
  );
});

test('positions inside larger expressions, calls and later lines', () => {
  assertError('create total = 1 + (2 * end)', OmegaKeywordNameError, { line: 1, column: 25 });
  assertError('display f(1, times)', OmegaKeywordNameError, { line: 1, column: 14 });
  assertError('create a = 1\n\n   create or = a', OmegaKeywordNameError, { line: 3, column: 11 });
  assertError('create a = 1\r\n\tdisplay a * define', OmegaKeywordNameError, { line: 2, column: 14 });
});

// ----- words that are not keywords keep working -----

test('names containing keywords are ordinary names', () => {
  const lines = [];
  run(
    [
      'create whenever = 1',
      'create ending = 2',
      'create order = 3',
      'create notes = 4',
      'create times2 = 5',
      'create _end = 6',
      'display whenever + ending + order + notes + times2 + _end',
    ].join('\n'),
    { output: (t) => lines.push(t) },
  );
  assert.deepEqual(lines, ['21']);
});

test('keywords are case-sensitive: capitalised forms are ordinary names', () => {
  const lines = [];
  run('create When = 1\ncreate END = 2\ndisplay When + END', { output: (t) => lines.push(t) });
  assert.deepEqual(lines, ['3']);
});

test('keywords inside strings and comments are just text', () => {
  const lines = [];
  run('display "when repeat end" // create define', { output: (t) => lines.push(t) });
  assert.deepEqual(lines, ['when repeat end']);
});

// ----- the reserved-keyword mechanism, for future features -----

test('reserved: a reserved keyword used as a name gets its own error', () => {
  withReserved(TokenType.TIMES, 'counted loops', () => {
    assertError('create times = 1', OmegaReservedKeywordError, {
      message: /^'times' is a reserved keyword and cannot be used as a variable name$/,
      line: 1,
      column: 8,
    });
    assertError('display 1 + times', OmegaReservedKeywordError, { line: 1, column: 13 });
  });
});

test('not implemented: a statement starting with a reserved keyword', () => {
  withReserved(TokenType.TIMES, 'counted loops', () => {
    assertError('display 1\n  times 3', OmegaNotImplementedError, {
      message: /^'times' is recognized, but counted loops are not implemented yet$/,
      line: 2,
      column: 3,
    });
  });
});

test('not implemented: reported even when the rest of the line uses unknown syntax', () => {
  withReserved(TokenType.TIMES, 'counted loops', () => {
    assertError('times 3 { @ }', OmegaNotImplementedError, { line: 1, column: 1 });
  });
});

test('not implemented: its own kind, with keyword and feature recorded', () => {
  withReserved(TokenType.TIMES, 'counted loops', () => {
    assert.throws(
      () => parseSource('times 3'),
      (err) => {
        assert.ok(err instanceof OmegaNotImplementedError);
        assert.ok(err instanceof OmegaError);
        assert.ok(!(err instanceof OmegaSyntaxError));
        assert.equal(err.kind, 'NotImplementedError');
        assert.equal(err.keyword, 'times');
        assert.equal(err.feature, 'counted loops');
        return true;
      },
    );
  });
});

test('not implemented: an earlier error is still reported first', () => {
  withReserved(TokenType.TIMES, 'counted loops', () => {
    assertError('display 1 @ 2\ntimes 3', OmegaSyntaxError, { message: /Unexpected character '@'/, line: 1, column: 11 });
  });
});

// ----- CLI report -----

test('CLI: keyword used as a name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omega-test-'));
  try {
    const file = path.join(dir, 'program.omega');
    fs.writeFileSync(file, 'create x = 1\ncreate end = x\n');
    const result = spawnSync(process.execPath, [path.join(__dirname, '..', 'src', 'index.js'), file], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(
      result.stderr.split(file).join('program.omega'),
      [
        "SyntaxError: 'end' is a keyword and cannot be used as a variable name",
        ' --> program.omega:2:8',
        '  |',
        '2 | create end = x',
        '  |        ^',
        '',
      ].join('\n'),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
