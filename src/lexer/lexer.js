'use strict';

const { TokenType, KEYWORDS, SINGLE_CHAR_TOKENS, Token } = require('./token');
const { OmegaSyntaxError } = require('../errors/errors');

/** Escape sequences allowed inside string literals. */
const STRING_ESCAPES = Object.freeze({
  '"': '"',
  '\\': '\\',
  n: '\n',
  t: '\t',
});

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
 * NEWLINE tokens. Spaces, tabs and carriage returns are skipped. The token
 * list always ends with a single EOF token.
 */
class Lexer {
  /** @param {string} source */
  constructor(source) {
    this.source = source;
    this.tokens = [];

    this.start = 0; // index of the first character of the current token
    this.current = 0; // index of the character about to be read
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

    throw this.error(`Unexpected character '${ch}'`, this.startLine, this.startColumn);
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
        throw this.error(`Unknown escape sequence '\\${code}' in string`, escapeLine, escapeColumn);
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
    this.addToken(TokenType.NUMBER, Number(text));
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

  advance() {
    const ch = this.source[this.current];
    this.current += 1;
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
