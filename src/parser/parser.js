'use strict';

const { TokenType: T, KEYWORDS, RESERVED_KEYWORDS } = require('../lexer/token');
const AST = require('../ast/nodes');
const {
  OmegaSyntaxError,
  OmegaKeywordNameError,
  OmegaReservedKeywordError,
  OmegaNotImplementedError,
} = require('../errors/errors');

/** Every keyword token type (for clearer error messages). */
const KEYWORD_TYPES = new Set(Object.values(KEYWORDS));

/**
 * Maximum nesting of parentheses and unary '-' in one expression. The
 * parser and interpreter recurse once per level, so without a limit a
 * deeply nested expression would overflow the JavaScript call stack.
 */
const MAX_NESTING_DEPTH = 256;

/**
 * Recursive-descent parser: turns a token list into an AST.
 *
 * Grammar (milestone 1). Each rule maps to one method below.
 *
 *   program        → { NEWLINE } { statement ( NEWLINE { NEWLINE } | EOF ) } EOF
 *   statement      → createStmt | displayStmt
 *   createStmt     → "create" IDENTIFIER "=" expression
 *   displayStmt    → "display" expression
 *   expression     → additive
 *   additive       → multiplicative { ( "+" | "-" ) multiplicative }
 *   multiplicative → unary { ( "*" | "/" ) unary }
 *   unary          → "-" unary | primary
 *   primary        → NUMBER | STRING | IDENTIFIER | "(" expression ")"
 *
 * Binary operators are left-associative; * and / bind tighter than + and -.
 * The parser stops at the first syntax error. Parentheses and unary '-'
 * may be nested at most MAX_NESTING_DEPTH levels deep.
 *
 * Keywords where a variable name belongs (the name after `create`, or a
 * value in an expression):
 *   - reserved keyword → OmegaReservedKeywordError
 *   - any other keyword → OmegaKeywordNameError
 * A reserved keyword at the start of a statement is an attempt to use its
 * feature → OmegaNotImplementedError (see RESERVED_KEYWORDS in token.js).
 */
class Parser {
  /** @param {import('../lexer/token').Token[]} tokens  Must end with EOF. */
  constructor(tokens) {
    this.tokens = tokens;
    this.current = 0;
    this.depth = 0; // current nesting of parentheses and unary '-'
  }

  /** @returns {object} Program node */
  parse() {
    const body = [];
    this.skipNewlines();

    while (!this.check(T.EOF)) {
      body.push(this.statement());
      this.endOfStatement();
      this.skipNewlines();
    }

    return AST.Program(body);
  }

  // ----- statements -----

  statement() {
    if (this.match(T.CREATE)) return this.createStatement();
    if (this.match(T.DISPLAY)) return this.displayStatement();

    const token = this.peek();
    if (RESERVED_KEYWORDS.has(token.type)) {
      throw new OmegaNotImplementedError(
        token.lexeme,
        RESERVED_KEYWORDS.get(token.type),
        token.line,
        token.column,
      );
    }
    throw this.errorAt(
      token,
      `Expected a statement ('create' or 'display') but found ${describe(token)}`,
    );
  }

  createStatement() {
    const keyword = this.previous();
    const name = this.consumeIdentifier("Expected a variable name after 'create'");
    this.consume(T.EQUALS, `Expected '=' after variable name '${name.lexeme}'`);
    const initializer = this.expression();
    return AST.VariableDeclaration(name.lexeme, initializer, keyword);
  }

  displayStatement() {
    const keyword = this.previous();
    const expression = this.expression();
    return AST.DisplayStatement(expression, keyword);
  }

  /** A statement must be followed by a newline or the end of the file. */
  endOfStatement() {
    if (this.match(T.NEWLINE) || this.check(T.EOF)) return;
    throw this.errorAt(
      this.peek(),
      `Expected end of line after statement but found ${describe(this.peek())}`,
    );
  }

  // ----- expressions -----

  expression() {
    return this.additive();
  }

  additive() {
    let left = this.multiplicative();
    while (this.match(T.PLUS, T.MINUS)) {
      const operator = this.previous();
      const right = this.multiplicative();
      left = AST.BinaryExpression(operator.lexeme, left, right, operator);
    }
    return left;
  }

  multiplicative() {
    let left = this.unary();
    while (this.match(T.STAR, T.SLASH)) {
      const operator = this.previous();
      const right = this.unary();
      left = AST.BinaryExpression(operator.lexeme, left, right, operator);
    }
    return left;
  }

  unary() {
    if (this.match(T.MINUS)) {
      const operator = this.previous();
      this.enterNesting(operator);
      const operand = this.unary();
      this.depth -= 1;
      return AST.UnaryExpression(operator.lexeme, operand, operator);
    }
    return this.primary();
  }

  primary() {
    const token = this.peek();

    if (this.match(T.NUMBER)) return AST.NumberLiteral(token.value, token);
    if (this.match(T.STRING)) return AST.StringLiteral(token.value, token);
    if (this.match(T.IDENTIFIER)) return AST.Identifier(token.lexeme, token);

    if (this.match(T.LEFT_PAREN)) {
      this.enterNesting(token);
      const inner = this.expression();
      if (!this.check(T.RIGHT_PAREN)) {
        throw this.errorAt(
          this.peek(),
          `Expected ')' to close '(' opened at line ${token.line}, column ${token.column}` +
            ` but found ${describe(this.peek())}`,
        );
      }
      this.advance();
      this.depth -= 1;
      return inner;
    }

    if (KEYWORD_TYPES.has(token.type)) {
      throw this.keywordNameError(token);
    }
    throw this.errorAt(token, `Expected an expression but found ${describe(token)}`);
  }

  /** Count one more level of nesting, opened by `token`. */
  enterNesting(token) {
    this.depth += 1;
    if (this.depth > MAX_NESTING_DEPTH) {
      throw this.errorAt(
        token,
        `Expression is nested too deeply: at most ${MAX_NESTING_DEPTH} levels of ` +
          `parentheses and '-' are allowed`,
      );
    }
  }

  // ----- token helpers -----

  consumeIdentifier(message) {
    const token = this.peek();
    if (token.type === T.IDENTIFIER) return this.advance();
    if (KEYWORD_TYPES.has(token.type)) {
      throw this.keywordNameError(token);
    }
    throw this.errorAt(token, `${message} but found ${describe(token)}`);
  }

  consume(type, message) {
    if (this.check(type)) return this.advance();
    throw this.errorAt(this.peek(), `${message} but found ${describe(this.peek())}`);
  }

  skipNewlines() {
    while (this.match(T.NEWLINE)) {
      // skip
    }
  }

  match(...types) {
    for (const type of types) {
      if (this.check(type)) {
        this.advance();
        return true;
      }
    }
    return false;
  }

  check(type) {
    return this.peek().type === type;
  }

  advance() {
    if (!this.check(T.EOF)) this.current += 1;
    return this.previous();
  }

  /**
   * The current token. Every lookahead goes through here, so this is where
   * a lexical error deferred by the lexer (an ERROR token) is thrown: at
   * the moment the parser reaches it.
   */
  peek() {
    const token = this.tokens[this.current];
    if (token.type === T.ERROR) throw token.value;
    return token;
  }

  previous() {
    return this.tokens[this.current - 1];
  }

  /** Error for a keyword token found where a variable name belongs. */
  keywordNameError(token) {
    const ErrorClass = RESERVED_KEYWORDS.has(token.type)
      ? OmegaReservedKeywordError
      : OmegaKeywordNameError;
    return new ErrorClass(token.lexeme, token.line, token.column);
  }

  errorAt(token, message) {
    return new OmegaSyntaxError(message, token.line, token.column);
  }
}

/** Human-readable description of a token for error messages. */
function describe(token) {
  switch (token.type) {
    case T.EOF:
      return 'end of file';
    case T.NEWLINE:
      return 'end of line';
    case T.NUMBER:
      return `number ${token.lexeme}`;
    case T.STRING:
      return `string ${token.lexeme}`;
    case T.IDENTIFIER:
      return `name '${token.lexeme}'`;
    default:
      return KEYWORD_TYPES.has(token.type) ? `keyword '${token.lexeme}'` : `'${token.lexeme}'`;
  }
}

/**
 * Convenience wrapper: parse a token list into a Program node.
 * @param {import('../lexer/token').Token[]} tokens
 */
function parse(tokens) {
  return new Parser(tokens).parse();
}

module.exports = { Parser, parse, MAX_NESTING_DEPTH };
