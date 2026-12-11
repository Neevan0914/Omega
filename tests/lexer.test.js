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

test('control-flow keywords are lexed as keywords, not identifiers', () => {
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

// ----- Unicode, invisible characters, byte order mark -----

test('a byte order mark at the start is ignored and takes no column', () => {
  const tokens = tokenize('﻿display 1');
  assert.deepEqual(
    tokens.map((t) => [t.type, t.line, t.column]),
    [
      [T.DISPLAY, 1, 1],
      [T.NUMBER, 1, 9],
      [T.EOF, 1, 10],
    ],
  );
});

test('error: a byte order mark later in the file is named', () => {
  assertLexError('display 1\n﻿display 2', {
    message: /^Unexpected character U\+FEFF \(byte order mark\)$/,
    line: 2,
    column: 1,
  });
});

test('columns count characters: an emoji is one column', () => {
  const tokens = tokenize('display "😀😀" x');
  assert.equal(tokens[1].value, '😀😀');
  assert.deepEqual([tokens[2].type, tokens[2].column], [T.IDENTIFIER, 14]);
  assertLexError('display "😀" @', { message: /'@'/, line: 1, column: 13 });
});

test('error: an emoji outside a string is shown whole', () => {
  assertLexError('display 😀', { message: /^Unexpected character '😀'$/, line: 1, column: 9 });
});

test('error: a non-ASCII letter is shown as itself', () => {
  assertLexError('create café = 1', { message: /^Unexpected character 'é'$/, line: 1, column: 11 });
});

test('error: invisible characters are shown by code point and name', () => {
  assertLexError('display 1', {
    message: /^Unexpected character U\+00A0 \(no-break space\)$/,
    line: 1,
    column: 8,
  });
  assertLexError('display 1 +​2', {
    message: /^Unexpected character U\+200B \(zero-width space\)$/,
    column: 12,
  });
  assertLexError('display 1\u000C', { message: /U\+000C \(form feed\)$/ });
});

test('error: unnamed control characters are shown by code point', () => {
  assertLexError('display \u0007', { message: /^Unexpected character U\+0007$/, column: 9 });
});

test('error: curly quotes get a hint about straight quotes', () => {
  assertLexError('display “hello”', {
    message: /^Unexpected character '“': strings must use straight double quotes \("\)$/,
    line: 1,
    column: 9,
  });
});

test('error: unknown escape followed by an emoji or invisible character', () => {
  assertLexError('display "\\😀"', { message: /^Unknown escape sequence '\\😀' in string$/, column: 10 });
  assertLexError('display "\\ "', {
    message: /^Unknown escape sequence '\\' followed by U\+00A0 \(no-break space\) in string$/,
    column: 10,
  });
});

test('error: a number literal too large to represent', () => {
  assertLexError(`create x = 1 + ${'9'.repeat(400)}`, {
    message: /^Number is too large to represent$/,
    line: 1,
    column: 16,
  });
});

test('very small number literals become 0 rather than an error', () => {
  const [, , , tok] = tokenize(`create x = 0.${'0'.repeat(400)}1`);
  assert.equal(tok.value, 0);
});

// ----- milestone 2: new keywords, operators and comments -----

test('all milestone 2 keywords', () => {
  assert.deepEqual(types('change end times while and or not true false'), [
    T.CHANGE, T.END, T.TIMES, T.WHILE, T.AND, T.OR, T.NOT, T.TRUE, T.FALSE, T.EOF,
  ]);
});

test('words that merely contain a keyword are identifiers', () => {
  assert.deepEqual(types('ending timesheet android order nothing truth falsehood changes'), [
    ...Array(8).fill(T.IDENTIFIER),
    T.EOF,
  ]);
});

test('comparison, join and comma operators', () => {
  assert.deepEqual(types('== != < <= > >= & , ='), [
    T.EQUAL_EQUAL, T.BANG_EQUAL, T.LESS, T.LESS_EQUAL, T.GREATER, T.GREATER_EQUAL,
    T.AMPERSAND, T.COMMA, T.EQUALS, T.EOF,
  ]);
});

test('two-character operators are matched before single characters', () => {
  const tokens = tokenize('a<=b==c');
  assert.deepEqual(
    tokens.map((t) => [t.type, t.lexeme, t.column]),
    [
      [T.IDENTIFIER, 'a', 1],
      [T.LESS_EQUAL, '<=', 2],
      [T.IDENTIFIER, 'b', 4],
      [T.EQUAL_EQUAL, '==', 5],
      [T.IDENTIFIER, 'c', 7],
      [T.EOF, '', 8],
    ],
  );
  assert.deepEqual(types('x = = 1'), [T.IDENTIFIER, T.EQUALS, T.EQUALS, T.NUMBER, T.EOF]);
});

test('a call with arguments', () => {
  assert.deepEqual(types('add(1, x)'), [
    T.IDENTIFIER, T.LEFT_PAREN, T.NUMBER, T.COMMA, T.IDENTIFIER, T.RIGHT_PAREN, T.EOF,
  ]);
});

test('comments run to the end of the line and keep the newline', () => {
  assert.deepEqual(types('// a whole-line comment\ndisplay 1 // a trailing comment\ndisplay 2'), [
    T.NEWLINE,
    T.DISPLAY, T.NUMBER, T.NEWLINE,
    T.DISPLAY, T.NUMBER, T.EOF,
  ]);
});

test('comments may contain anything, including characters OMEGA rejects', () => {
  assert.deepEqual(types('display 1 // @#$% "unterminated 😀 \\q'), [T.DISPLAY, T.NUMBER, T.EOF]);
});

test('a comment at the end of the file', () => {
  assert.deepEqual(types('display 1 //'), [T.DISPLAY, T.NUMBER, T.EOF]);
});

test('// inside a string is text, not a comment', () => {
  const [, tok] = tokenize('display "http://example.com"');
  assert.equal(tok.value, 'http://example.com');
});

test('a single / is still division', () => {
  assert.deepEqual(types('8 / 2'), [T.NUMBER, T.SLASH, T.NUMBER, T.EOF]);
});

test('error: # gets a hint about // comments', () => {
  assertLexError('display 1 # note', {
    message: /^Unexpected character '#': comments start with \/\/$/,
    line: 1,
    column: 11,
  });
});

test("error: ! on its own gets a hint about 'not' and '!='", () => {
  assertLexError('display !done', {
    message: /^Unexpected character '!': use 'not' to negate, or '!=' to compare$/,
    column: 9,
  });
});

test('error: braces, colons and semicolons get hints', () => {
  assertLexError('when x {', { message: /'\{': blocks start on the next line and finish with 'end'/, column: 8 });
  assertLexError('repeat 3 times:', { message: /':': blocks start on the next line/, column: 15 });
  assertLexError('display 1; display 2', { message: /';': put each statement on its own line/ });
});
