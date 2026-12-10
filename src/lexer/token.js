'use strict';

/**
 * Token kinds produced by the lexer.
 *
 * Values are readable strings so they are easy to compare and print in
 * error messages and tests.
 */
const TokenType = Object.freeze({
  // Literals and names
  NUMBER: 'NUMBER',
  STRING: 'STRING',
  IDENTIFIER: 'IDENTIFIER',

  // Keywords (milestone 1)
  CREATE: 'CREATE',
  DISPLAY: 'DISPLAY',

  // Keywords reserved for later milestones. The lexer recognises them so
  // they cannot be used as variable names, but the parser does not accept
  // them in any statement yet.
  WHEN: 'WHEN',
  OTHERWISE: 'OTHERWISE',
  REPEAT: 'REPEAT',
  DEFINE: 'DEFINE',
  RETURN: 'RETURN',

  // Operators and punctuation
  PLUS: 'PLUS',
  MINUS: 'MINUS',
  STAR: 'STAR',
  SLASH: 'SLASH',
  EQUALS: 'EQUALS',
  LEFT_PAREN: 'LEFT_PAREN',
  RIGHT_PAREN: 'RIGHT_PAREN',

  // Structure
  NEWLINE: 'NEWLINE',
  EOF: 'EOF',

  // A lexical error deferred to the parser (see Lexer#tokenize). Its
  // `value` is the OmegaSyntaxError to throw.
  ERROR: 'ERROR',
});

/** Keyword spelling → token type. Keywords are case-sensitive. */
const KEYWORDS = Object.freeze({
  create: TokenType.CREATE,
  display: TokenType.DISPLAY,
  when: TokenType.WHEN,
  otherwise: TokenType.OTHERWISE,
  repeat: TokenType.REPEAT,
  define: TokenType.DEFINE,
  return: TokenType.RETURN,
});

/**
 * Keywords that exist in the language but are not usable yet, mapped to
 * the (plural) name of the feature each one belongs to. The parser uses
 * the feature name in "not implemented yet" errors.
 *
 * When a feature is implemented, remove its keywords from this map.
 * @type {ReadonlyMap<string, string>}
 */
const RESERVED_KEYWORDS = new Map([
  [TokenType.WHEN, 'conditional statements'],
  [TokenType.OTHERWISE, 'conditional statements'],
  [TokenType.REPEAT, 'loops'],
  [TokenType.DEFINE, 'function definitions'],
  [TokenType.RETURN, 'return statements'],
]);

/** Single-character operators and punctuation → token type. */
const SINGLE_CHAR_TOKENS = Object.freeze({
  '+': TokenType.PLUS,
  '-': TokenType.MINUS,
  '*': TokenType.STAR,
  '/': TokenType.SLASH,
  '=': TokenType.EQUALS,
  '(': TokenType.LEFT_PAREN,
  ')': TokenType.RIGHT_PAREN,
});

class Token {
  /**
   * @param {string} type    One of TokenType.
   * @param {string} lexeme  The exact source text of the token.
   * @param {*} value        Literal value (number or string) or null.
   * @param {number} line    1-based line where the token starts.
   * @param {number} column  1-based column where the token starts.
   */
  constructor(type, lexeme, value, line, column) {
    this.type = type;
    this.lexeme = lexeme;
    this.value = value;
    this.line = line;
    this.column = column;
  }
}

module.exports = {
  TokenType,
  KEYWORDS,
  RESERVED_KEYWORDS,
  SINGLE_CHAR_TOKENS,
  Token,
};
