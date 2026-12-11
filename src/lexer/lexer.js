'use strict';

const { TokenType, KEYWORDS, TWO_CHAR_TOKENS, SINGLE_CHAR_TOKENS, Token } = require('./token');
const { OmegaSyntaxError } = require('../errors/errors');

/** Escape sequences allowed inside string literals. */
const STRING_ESCAPES = Object.freeze({
  '"': '"',
  '\\': '\\',
  n: '\n',
  t: '\t',
});

/** Byte order mark some editors put at the start of UTF-8 files. */
const BYTE_ORDER_MARK = 0xfeff;

/** Names for characters that are invisible or look like a plain space. */
const CHARACTER_NAMES = Object.freeze({
  0x000b: 'vertical tab',
  0x000c: 'form feed',
  0x00a0: 'no-break space',
  0x00ad: 'soft hyphen',
  0x200b: 'zero-width space',
  0x200c: 'zero-width non-joiner',
  0x200d: 'zero-width joiner',
  0x2028: 'line separator',
  0x2029: 'paragraph separator',
  0x202f: 'narrow no-break space',
  0x2060: 'word joiner',
  0x3000: 'ideographic space',
  0xfeff: 'byte order mark',
});

/** Characters other languages use, with what to write in OMEGA instead. */
const CHARACTER_HINTS = Object.freeze({
  '#': 'comments start with //',
  '!': "use 'not' to negate, or '!=' to compare",
  '%': 'OMEGA has no remainder operator yet',
  '{': "blocks start on the next line and finish with 'end'",
  '}': "blocks finish with 'end'",
  ':': "blocks start on the next line and finish with 'end'",
  ';': 'put each statement on its own line',
});

/** Typographic double quotes, often pasted in from word processors. */
const CURLY_DOUBLE_QUOTES = new Set(['\u201c', '\u201d', '\u201e', '\u201f']);

/**
 * Show a character in an error message. Visible characters are quoted;
 * whitespace, control and other invisible characters are shown by code
 * point (and name, if known) so the user can tell what is there.
 *   'é'   '😀'   U+00A0 (no-break space)   U+0007
 */
function describeCharacter(ch) {
  const codePoint = ch.codePointAt(0);
  if (!/[\p{White_Space}\p{C}]/u.test(ch)) return `'${ch}'`;
  const code = 'U+' + codePoint.toString(16).toUpperCase().padStart(4, '0');
  const name = CHARACTER_NAMES[codePoint];
  return name ? `${code} (${name})` : code;
}

function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

function isIdentifierStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentifierPart(ch) {
  return isIdentifierStart(ch) || isDigit(ch);
}

/**
 * Turns OMEGA source text into a list of tokens.
 *
 * Newlines are significant (they end statements) and are emitted as
 * NEWLINE tokens. Spaces, tabs, carriage returns and comments (from `//`
 * to the end of the line) are skipped. The token list always ends with a
 * single EOF token.
 *
 * Columns count Unicode characters (code points), not UTF-16 units, so an
 * emoji is one column. A byte order mark at the very start is ignored.
 */
class Lexer {
  /** @param {string} source */
  constructor(source) {
    this.source = source;
    this.tokens = [];

    // Skip a leading byte order mark; it is not part of the program and
    // does not take up a column.
    const begin = source.charCodeAt(0) === BYTE_ORDER_MARK ? 1 : 0;

    this.start = begin; // index of the first character of the current token
    this.current = begin; // index of the character about to be read
    this.line = 1;
    this.column = 1; // column of `current`

    this.startLine = 1;
    this.startColumn = 1;
  }

  /**
   * @param {object} [options]
   * @param {boolean} [options.deferErrors=false]
   *   false: throw the first lexical error immediately.
   *   true:  stop at the first lexical error and emit an ERROR token
   *          (carrying the OmegaSyntaxError as its value) followed by EOF.
   *          The parser throws the error only when it reaches that token,
   *          so errors are reported in source order. For example, in
   *          `when x > 3` the parser reports `when` before the lexer's
   *          complaint about `>` is ever seen.
   * @returns {Token[]}
   */
  tokenize(options = {}) {
    const { deferErrors = false } = options;

    while (!this.isAtEnd()) {
      this.start = this.current;
      this.startLine = this.line;
      this.startColumn = this.column;
      try {
        this.scanToken();
      } catch (err) {
        if (!deferErrors || !(err instanceof OmegaSyntaxError)) throw err;
        this.tokens.push(new Token(TokenType.ERROR, '', err, err.line, err.column));
        break;
      }
    }
    this.tokens.push(new Token(TokenType.EOF, '', null, this.line, this.column));
    return this.tokens;
  }

  scanToken() {
    const ch = this.advance();

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      return;
    }

    if (ch === '\n') {
      this.addToken(TokenType.NEWLINE);
      this.line += 1;
      this.column = 1;
      return;
    }

    // A comment runs to the end of the line; the newline itself still
    // ends the statement.
    if (ch === '/' && this.peek() === '/') {
      while (!this.isAtEnd() && this.peek() !== '\n') this.advance();
      return;
    }

    const pair = ch + this.peek();
    if (Object.prototype.hasOwnProperty.call(TWO_CHAR_TOKENS, pair)) {
      this.advance();
      this.addToken(TWO_CHAR_TOKENS[pair]);
      return;
    }

    if (Object.prototype.hasOwnProperty.call(SINGLE_CHAR_TOKENS, ch)) {
      this.addToken(SINGLE_CHAR_TOKENS[ch]);
      return;
    }

    if (ch === '"') {
      this.string();
      return;
    }

    if (isDigit(ch)) {
      this.number();
      return;
    }

    if (isIdentifierStart(ch)) {
      this.identifier();
      return;
    }

    const hint = CHARACTER_HINTS[ch];
    if (hint) {
      throw this.error(`Unexpected character '${ch}': ${hint}`, this.startLine, this.startColumn);
    }

    if (CURLY_DOUBLE_QUOTES.has(ch)) {
      throw this.error(
        `Unexpected character '${ch}': strings must use straight double quotes (")`,
        this.startLine,
        this.startColumn,
      );
    }

    throw this.error(
      `Unexpected character ${describeCharacter(ch)}`,
      this.startLine,
      this.startColumn,
    );
  }

  string() {
    let value = '';

    while (!this.isAtEnd() && this.peek() !== '"' && this.peek() !== '\n') {
      const ch = this.advance();
      if (ch !== '\\') {
        value += ch;
        continue;
      }

      const escapeLine = this.line;
      const escapeColumn = this.column - 1;
      if (this.isAtEnd() || this.peek() === '\n') {
        break; // reported below as an unterminated string
      }
      const code = this.advance();
      if (!Object.prototype.hasOwnProperty.call(STRING_ESCAPES, code)) {
        const shown = describeCharacter(code);
        const sequence = shown.startsWith("'") ? `'\\${code}'` : `'\\' followed by ${shown}`;
        throw this.error(`Unknown escape sequence ${sequence} in string`, escapeLine, escapeColumn);
      }
      value += STRING_ESCAPES[code];
    }

    if (this.isAtEnd() || this.peek() === '\n') {
      throw this.error('Unterminated string: missing closing "', this.startLine, this.startColumn);
    }

    this.advance(); // closing quote
    this.addToken(TokenType.STRING, value);
  }

  number() {
    while (isDigit(this.peek())) this.advance();

    // Fractional part: a '.' must be followed by at least one digit.
    if (this.peek() === '.') {
      if (!isDigit(this.peekNext())) {
        throw this.error(
          "Invalid number: expected a digit after '.'",
          this.line,
          this.column,
        );
      }
      this.advance(); // '.'
      while (isDigit(this.peek())) this.advance();
    }

    // Reject things like `12abc` instead of silently splitting them.
    if (isIdentifierStart(this.peek())) {
      throw this.error(
        `Invalid number '${this.source.slice(this.start, this.current)}${this.peek()}'`,
        this.startLine,
        this.startColumn,
      );
    }

    const text = this.source.slice(this.start, this.current);
    const value = Number(text);
    if (!Number.isFinite(value)) {
      throw this.error('Number is too large to represent', this.startLine, this.startColumn);
    }
    this.addToken(TokenType.NUMBER, value);
  }

  identifier() {
    while (isIdentifierPart(this.peek())) this.advance();
    const text = this.source.slice(this.start, this.current);
    const type = Object.prototype.hasOwnProperty.call(KEYWORDS, text)
      ? KEYWORDS[text]
      : TokenType.IDENTIFIER;
    this.addToken(type);
  }

  // ----- helpers -----

  isAtEnd() {
    return this.current >= this.source.length;
  }

  /**
   * Consume one character and return it. A character outside the Basic
   * Multilingual Plane (e.g. an emoji) is two UTF-16 units but one column.
   */
  advance() {
    const ch = String.fromCodePoint(this.source.codePointAt(this.current));
    this.current += ch.length;
    this.column += 1;
    return ch;
  }

  peek() {
    return this.isAtEnd() ? '\0' : this.source[this.current];
  }

  peekNext() {
    return this.current + 1 >= this.source.length ? '\0' : this.source[this.current + 1];
  }

  addToken(type, value = null) {
    const lexeme = this.source.slice(this.start, this.current);
    this.tokens.push(new Token(type, lexeme, value, this.startLine, this.startColumn));
  }

  error(message, line, column) {
    return new OmegaSyntaxError(message, line, column);
  }
}

/**
 * Convenience wrapper: tokenize a whole source string.
 * @param {string} source
 * @param {object} [options]  See Lexer#tokenize.
 * @returns {Token[]}
 */
function tokenize(source, options) {
  return new Lexer(source).tokenize(options);
}

module.exports = { Lexer, tokenize };
