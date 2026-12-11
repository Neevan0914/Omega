'use strict';

/**
 * Tests for the desktop app's Electron-free parts: the editor's text
 * helpers and the language info used for highlighting. The program
 * runner has its own tests (runner.test.js); the window itself is tested
 * by desktop/e2e/app.e2e.js (npm run test:desktop).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { highlight, offsetAt, positionAt, lineCount } = require('../desktop/renderer/text-tools');
const { languageInfo } = require('../desktop/language-info');
const { TokenType, RESERVED_KEYWORDS } = require('../src/lexer/token');

// ----- syntax highlighting -----

const LANGUAGE = languageInfo('test');

test('language info groups the keywords from token.js', () => {
  assert.equal(LANGUAGE.version, 'test');
  assert.deepEqual([...LANGUAGE.keywords].sort(), [
    'and', 'change', 'create', 'define', 'display', 'end', 'not', 'or',
    'otherwise', 'repeat', 'return', 'times', 'when', 'while',
  ]);
  assert.deepEqual(LANGUAGE.literals, ['true', 'false']);
  assert.deepEqual(LANGUAGE.reserved, []);
});

test('language info lists reserved keywords separately', () => {
  RESERVED_KEYWORDS.set(TokenType.WHILE, 'test feature');
  try {
    const info = languageInfo('test');
    assert.deepEqual(info.reserved, ['while']);
    assert.ok(!info.keywords.includes('while'));
  } finally {
    RESERVED_KEYWORDS.delete(TokenType.WHILE);
  }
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

test('highlight: keywords, literals and reserved words; look-alike names are names', () => {
  assert.equal(highlight('when', LANGUAGE), '<span class="tok-keyword">when</span>');
  assert.equal(highlight('true', LANGUAGE), '<span class="tok-literal">true</span>');
  assert.equal(highlight('soon', { ...LANGUAGE, reserved: ['soon'] }), '<span class="tok-reserved">soon</span>');
  assert.equal(highlight('whenever', LANGUAGE), '<span class="tok-name">whenever</span>');
  assert.equal(highlight('When', LANGUAGE), '<span class="tok-name">When</span>');
});

test('highlight: comments run to the end of the line; // in strings is text', () => {
  assert.equal(
    highlight('display 8 / 2 // half "of" 8\ndisplay "a//b"', LANGUAGE),
    '<span class="tok-keyword">display</span> <span class="tok-number">8</span> ' +
      '<span class="tok-operator">/</span> <span class="tok-number">2</span> ' +
      '<span class="tok-comment">// half &quot;of&quot; 8</span>\n' +
      '<span class="tok-keyword">display</span> <span class="tok-string">&quot;a//b&quot;</span>',
  );
});

test('highlight: two-character operators, & and commas', () => {
  assert.equal(
    highlight('a<=b != c & f(x, y)', LANGUAGE),
    '<span class="tok-name">a</span><span class="tok-operator">&lt;=</span><span class="tok-name">b</span> ' +
      '<span class="tok-operator">!=</span> <span class="tok-name">c</span> ' +
      '<span class="tok-operator">&amp;</span> <span class="tok-name">f</span><span class="tok-paren">(</span>' +
      '<span class="tok-name">x</span><span class="tok-operator">,</span> <span class="tok-name">y</span>' +
      '<span class="tok-paren">)</span>',
  );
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
  assert.equal(
    highlight('"<b>&</b>" @', LANGUAGE),
    '<span class="tok-string">&quot;&lt;b&gt;&amp;&lt;/b&gt;&quot;</span> @',
  );
  assert.equal(
    highlight('a<b>&c', LANGUAGE),
    '<span class="tok-name">a</span><span class="tok-operator">&lt;</span><span class="tok-name">b</span>' +
      '<span class="tok-operator">&gt;</span><span class="tok-operator">&amp;</span><span class="tok-name">c</span>',
  );
});

test('highlight: output text equals input text', () => {
  const source = 'create x = 5 // c\n\tdisplay -x * (2 + 3) @ "a\\nb" 😀 when <= & !\r\n';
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
