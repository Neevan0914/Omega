'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { tokenize } = require('../src/lexer/lexer');
const { TokenType: T } = require('../src/lexer/token');
const { OmegaSyntaxError } = require('../src/errors/errors');

/** Token types only, for compact assertions. */
function types(source) {
  return tokenize(source).map((t) => t.type);
}

/** Expect tokenize(source) to throw an OmegaSyntaxError. */
function assertLexError(source, { message, line, column }) {
  assert.throws(
    () => tokenize(source),
    (err) => {
      assert.ok(err instanceof OmegaSyntaxError, `expected OmegaSyntaxError, got ${err}`);
      if (message) assert.match(err.message, message);
      if (line !== undefined) assert.equal(err.line, line);
      if (column !== undefined) assert.equal(err.column, column);
      return true;
    },
  );
}

test('empty source produces only EOF', () => {
  assert.deepEqual(types(''), [T.EOF]);
});

test('whitespace-only source produces only EOF', () => {
  assert.deepEqual(types('   \t  '), [T.EOF]);
});

test('keywords', () => {
  assert.deepEqual(types('create display'), [T.CREATE, T.DISPLAY, T.EOF]);
});

test('reserved future keywords are lexed as keywords, not identifiers', () => {
  assert.deepEqual(types('when otherwise repeat define return'), [
    T.WHEN,
    T.OTHERWISE,
    T.REPEAT,
    T.DEFINE,
    T.RETURN,
    T.EOF,
  ]);
});

test('keywords are case-sensitive', () => {
  assert.deepEqual(types('Create DISPLAY'), [T.IDENTIFIER, T.IDENTIFIER, T.EOF]);
});

test('identifiers', () => {
  const tokens = tokenize('name _tmp value2 created');
  assert.deepEqual(
    tokens.map((t) => [t.type, t.lexeme]),
    [
      [T.IDENTIFIER, 'name'],
      [T.IDENTIFIER, '_tmp'],
      [T.IDENTIFIER, 'value2'],
      [T.IDENTIFIER, 'created'], // starts with a keyword but is one identifier
      [T.EOF, ''],
    ],
  );
});

test('integer and decimal numbers', () => {
  const tokens = tokenize('10 0 3.14 007');
  assert.deepEqual(
    tokens.filter((t) => t.type === T.NUMBER).map((t) => t.value),
    [10, 0, 3.14, 7],
  );
});

test('operators and parentheses', () => {
  assert.deepEqual(types('+ - * / = ( )'), [
    T.PLUS,
    T.MINUS,
    T.STAR,
    T.SLASH,
    T.EQUALS,
    T.LEFT_PAREN,
    T.RIGHT_PAREN,
    T.EOF,
  ]);
});

test('expression without spaces', () => {
  assert.deepEqual(types('(a+2)*b/3-1'), [
    T.LEFT_PAREN,
    T.IDENTIFIER,
    T.PLUS,
    T.NUMBER,
    T.RIGHT_PAREN,
    T.STAR,
    T.IDENTIFIER,
    T.SLASH,
    T.NUMBER,
    T.MINUS,
    T.NUMBER,
    T.EOF,
  ]);
});

test('string literal value excludes the quotes', () => {
  const [tok] = tokenize('"OMEGA"');
  assert.equal(tok.type, T.STRING);
  assert.equal(tok.value, 'OMEGA');
  assert.equal(tok.lexeme, '"OMEGA"');
});

test('empty string literal', () => {
  const [tok] = tokenize('""');
  assert.equal(tok.type, T.STRING);
  assert.equal(tok.value, '');
});

test('string escape sequences', () => {
  const [tok] = tokenize('"say \\"hi\\"\\n\\ttab \\\\ done"');
  assert.equal(tok.value, 'say "hi"\n\ttab \\ done');
});

test('string may contain keywords, digits and symbols', () => {
  const [tok] = tokenize('"create 1 + 2 = (3) @#"');
  assert.equal(tok.value, 'create 1 + 2 = (3) @#');
});

test('newlines are emitted as NEWLINE tokens', () => {
  assert.deepEqual(types('display 1\ndisplay 2\n'), [
    T.DISPLAY,
    T.NUMBER,
    T.NEWLINE,
    T.DISPLAY,
    T.NUMBER,
    T.NEWLINE,
    T.EOF,
  ]);
});

test('Windows CRLF line endings are handled', () => {
  assert.deepEqual(types('display 1\r\ndisplay 2'), [
    T.DISPLAY,
    T.NUMBER,
    T.NEWLINE,
    T.DISPLAY,
    T.NUMBER,
    T.EOF,
  ]);
});

test('tracks line and column for every token', () => {
  const source = 'create x = 10\n  display x';
  const positions = tokenize(source).map((t) => [t.type, t.line, t.column]);
  assert.deepEqual(positions, [
    [T.CREATE, 1, 1],
    [T.IDENTIFIER, 1, 8],
    [T.EQUALS, 1, 10],
    [T.NUMBER, 1, 12],
    [T.NEWLINE, 1, 14],
    [T.DISPLAY, 2, 3],
    [T.IDENTIFIER, 2, 11],
    [T.EOF, 2, 12],
  ]);
});

test('the example program tokenizes', () => {
  const source = [
    'create name = "OMEGA"',
    'create number = 10',
    'create result = number * 5',
    'display name',
    'display result',
  ].join('\n');
  assert.deepEqual(types(source), [
    T.CREATE, T.IDENTIFIER, T.EQUALS, T.STRING, T.NEWLINE,
    T.CREATE, T.IDENTIFIER, T.EQUALS, T.NUMBER, T.NEWLINE,
    T.CREATE, T.IDENTIFIER, T.EQUALS, T.IDENTIFIER, T.STAR, T.NUMBER, T.NEWLINE,
    T.DISPLAY, T.IDENTIFIER, T.NEWLINE,
    T.DISPLAY, T.IDENTIFIER,
    T.EOF,
  ]);
});

// ----- errors -----

test('error: unexpected character reports its position', () => {
  assertLexError('create x = 5\ncreate y = 5 @ 2', {
    message: /Unexpected character '@'/,
    line: 2,
    column: 14,
  });
});

test('error: unterminated string at end of file', () => {
  assertLexError('display "hello', {
    message: /Unterminated string/,
    line: 1,
    column: 9,
  });
});

test('error: string may not span lines', () => {
  assertLexError('display "hello\nworld"', {
    message: /Unterminated string/,
    line: 1,
    column: 9,
  });
});

test('error: unknown escape sequence', () => {
  assertLexError('display "a\\qb"', {
    message: /Unknown escape sequence '\\q'/,
    line: 1,
    column: 11,
  });
});

test('error: number with trailing dot', () => {
  assertLexError('create x = 3.', { message: /expected a digit after '\.'/, line: 1, column: 13 });
});

test('error: number immediately followed by letters', () => {
  assertLexError('create x = 12abc', { message: /Invalid number '12a'/, line: 1, column: 12 });
});

test('error: single quotes are not string delimiters', () => {
  assertLexError("display 'hi'", { message: /Unexpected character '''/, line: 1, column: 9 });
});

// ----- deferred errors (used by the pipeline) -----

test('deferErrors: a lexical error becomes an ERROR token followed by EOF', () => {
  const tokens = tokenize('display 1\ndisplay 2 @ 3\ndisplay 4', { deferErrors: true });
  assert.deepEqual(tokens.map((t) => t.type), [
    T.DISPLAY, T.NUMBER, T.NEWLINE,
    T.DISPLAY, T.NUMBER, T.ERROR,
    T.EOF,
  ]);
  const error = tokens[5];
  assert.ok(error.value instanceof OmegaSyntaxError);
  assert.match(error.value.message, /Unexpected character '@'/);
  assert.equal(error.line, 2);
  assert.equal(error.column, 11);
});

test('deferErrors: valid source is tokenized exactly as without the option', () => {
  const source = 'create x = (1 + 2) * 3\ndisplay "x"';
  assert.deepEqual(tokenize(source, { deferErrors: true }), tokenize(source));
});

test('without deferErrors the first lexical error is still thrown', () => {
  assertLexError('display 2 @ 3', { message: /Unexpected character '@'/, line: 1, column: 11 });
});
