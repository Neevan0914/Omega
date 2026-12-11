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

  // Statement keywords
  CREATE: 'CREATE',
  CHANGE: 'CHANGE',
  DISPLAY: 'DISPLAY',
  WHEN: 'WHEN',
  OTHERWISE: 'OTHERWISE',
  REPEAT: 'REPEAT',
  TIMES: 'TIMES',
  WHILE: 'WHILE',
  DEFINE: 'DEFINE',
  RETURN: 'RETURN',
  END: 'END',

  // Expression keywords
  AND: 'AND',
  OR: 'OR',
  NOT: 'NOT',
  TRUE: 'TRUE',
  FALSE: 'FALSE',

  // Operators and punctuation
  PLUS: 'PLUS',
  MINUS: 'MINUS',
  STAR: 'STAR',
  SLASH: 'SLASH',
  AMPERSAND: 'AMPERSAND',
  EQUALS: 'EQUALS',
  EQUAL_EQUAL: 'EQUAL_EQUAL',
  BANG_EQUAL: 'BANG_EQUAL',
  LESS: 'LESS',
  LESS_EQUAL: 'LESS_EQUAL',
  GREATER: 'GREATER',
  GREATER_EQUAL: 'GREATER_EQUAL',
  LEFT_PAREN: 'LEFT_PAREN',
  RIGHT_PAREN: 'RIGHT_PAREN',
  COMMA: 'COMMA',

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
  change: TokenType.CHANGE,
  display: TokenType.DISPLAY,
  when: TokenType.WHEN,
  otherwise: TokenType.OTHERWISE,
  repeat: TokenType.REPEAT,
  times: TokenType.TIMES,
  while: TokenType.WHILE,
  define: TokenType.DEFINE,
  return: TokenType.RETURN,
  end: TokenType.END,
  and: TokenType.AND,
  or: TokenType.OR,
  not: TokenType.NOT,
  true: TokenType.TRUE,
  false: TokenType.FALSE,
});

/** Keywords that are values rather than commands (for highlighting). */
const LITERAL_KEYWORDS = Object.freeze(new Set([TokenType.TRUE, TokenType.FALSE]));

/**
 * Keywords that exist in the language but are not usable yet, mapped to
 * the (plural) name of the feature each one belongs to. A reserved
 * keyword cannot be used as a name, and a statement starting with one
 * gives a "not implemented yet" error.
 *
 * Empty at the moment: every keyword is implemented. To reserve a word
 * for a future feature, add it to TokenType and KEYWORDS and list it
 * here; remove it from here when the feature is built.
 * @type {Map<string, string>}
 */
const RESERVED_KEYWORDS = new Map();

/** Two-character operators → token type. Checked before single characters. */
const TWO_CHAR_TOKENS = Object.freeze({
  '==': TokenType.EQUAL_EQUAL,
  '!=': TokenType.BANG_EQUAL,
  '<=': TokenType.LESS_EQUAL,
  '>=': TokenType.GREATER_EQUAL,
});

/** Single-character operators and punctuation → token type. */
const SINGLE_CHAR_TOKENS = Object.freeze({
  '+': TokenType.PLUS,
  '-': TokenType.MINUS,
  '*': TokenType.STAR,
  '/': TokenType.SLASH,
  '&': TokenType.AMPERSAND,
  '=': TokenType.EQUALS,
  '<': TokenType.LESS,
  '>': TokenType.GREATER,
  '(': TokenType.LEFT_PAREN,
  ')': TokenType.RIGHT_PAREN,
  ',': TokenType.COMMA,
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
  LITERAL_KEYWORDS,
  RESERVED_KEYWORDS,
  TWO_CHAR_TOKENS,
  SINGLE_CHAR_TOKENS,
  Token,
};
