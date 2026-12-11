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
 * Maximum nesting depth. Parentheses, unary '-' and 'not', function call
 * arguments and blocks (when / repeat / define) each add a level. The
 * parser and interpreter recurse once per level, so without a limit very
 * deep nesting would overflow the JavaScript call stack.
 */
const MAX_NESTING_DEPTH = 256;

/** Comparison operator token → operator text in the AST. */
const COMPARISON_OPERATORS = Object.freeze({
  [T.EQUAL_EQUAL]: '==',
  [T.BANG_EQUAL]: '!=',
  [T.LESS]: '<',
  [T.LESS_EQUAL]: '<=',
  [T.GREATER]: '>',
  [T.GREATER_EQUAL]: '>=',
});
const COMPARISON_TYPES = Object.keys(COMPARISON_OPERATORS);

/**
 * Recursive-descent parser: turns a token list into an AST.
 *
 * Grammar. Each rule maps to one method below.
 *
 *   program        → body EOF
 *   body           → { NEWLINE } { statement ( NEWLINE { NEWLINE } | EOF ) }
 *   statement      → createStmt | changeStmt | displayStmt | whenStmt
 *                  | repeatStmt | defineStmt | returnStmt | callStmt
 *   createStmt     → "create" IDENTIFIER "=" expression
 *   changeStmt     → "change" IDENTIFIER "=" expression
 *   displayStmt    → "display" expression
 *   whenStmt       → "when" expression NEWLINE body
 *                    { "otherwise" "when" expression NEWLINE body }
 *                    [ "otherwise" NEWLINE body ] "end"
 *   repeatStmt     → "repeat" ( expression "times" | "while" expression )
 *                    NEWLINE body "end"
 *   defineStmt     → "define" IDENTIFIER "(" [ IDENTIFIER { "," IDENTIFIER } ] ")"
 *                    NEWLINE body "end"
 *   returnStmt     → "return" [ expression ]          (only inside define)
 *   callStmt       → call
 *
 *   expression     → or
 *   or             → and { "or" and }
 *   and            → not { "and" not }
 *   not            → "not" not | comparison
 *   comparison     → join [ ( "==" | "!=" | "<" | "<=" | ">" | ">=" ) join ]
 *   join           → additive { "&" additive }
 *   additive       → multiplicative { ( "+" | "-" ) multiplicative }
 *   multiplicative → unary { ( "*" | "/" ) unary }
 *   unary          → "-" unary | primary
 *   primary        → NUMBER | STRING | "true" | "false" | call | IDENTIFIER
 *                  | "(" expression ")"
 *   call           → IDENTIFIER "(" [ expression { "," expression } ] ")"
 *
 * Binary operators are left-associative; comparisons do not chain.
 * A body ends at the keyword that closes its block ("end" or "otherwise");
 * the top-level body ends at the end of the file.
 *
 * The parser stops at the first syntax error. Keywords where a variable
 * name belongs give OmegaKeywordNameError (OmegaReservedKeywordError for
 * reserved ones); a statement starting with a reserved keyword gives
 * OmegaNotImplementedError (see RESERVED_KEYWORDS in token.js).
 */
class Parser {
  /** @param {import('../lexer/token').Token[]} tokens  Must end with EOF. */
  constructor(tokens) {
    this.tokens = tokens;
    this.current = 0;
    this.depth = 0; // current nesting (see MAX_NESTING_DEPTH)
    this.functionDepth = 0; // how many `define` bodies we are inside
  }

  /** @returns {object} Program node */
  parse() {
    const body = this.body([]);
    // body() only stops early at a closing keyword, which is out of place here.
    if (!this.check(T.EOF)) throw this.unexpectedClosingKeyword(this.peek());
    return AST.Program(body);
  }

  /**
   * Statements up to (not including) one of the `closers` keywords or the
   * end of the file.
   * @param {string[]} closers  Token types that end this body.
   */
  body(closers) {
    const statements = [];
    this.skipNewlines();
    while (!this.check(T.EOF) && !closers.some((type) => this.check(type))) {
      if (this.check(T.END) || this.check(T.OTHERWISE)) {
        throw this.unexpectedClosingKeyword(this.peek());
      }
      statements.push(this.statement());
      this.endOfStatement();
      this.skipNewlines();
    }
    return statements;
  }

  // ----- statements -----

  statement() {
    if (this.match(T.CREATE)) return this.createStatement();
    if (this.match(T.CHANGE)) return this.changeStatement();
    if (this.match(T.DISPLAY)) return this.displayStatement();
    if (this.match(T.WHEN)) return this.whenStatement();
    if (this.match(T.REPEAT)) return this.repeatStatement();
    if (this.match(T.DEFINE)) return this.defineStatement();
    if (this.match(T.RETURN)) return this.returnStatement();

    const token = this.peek();
    if (token.type === T.IDENTIFIER && this.peekNext().type === T.LEFT_PAREN) {
      return AST.CallStatement(this.primary());
    }

    if (RESERVED_KEYWORDS.has(token.type)) {
      throw new OmegaNotImplementedError(
        token.lexeme,
        RESERVED_KEYWORDS.get(token.type),
        token.line,
        token.column,
      );
    }

    if (token.type === T.IDENTIFIER && this.peekNext().type === T.EQUALS) {
      throw this.errorAt(
        token,
        `Expected a statement but found name '${token.lexeme}'. ` +
          `To create a variable, write 'create ${token.lexeme} = …'; ` +
          `to give an existing one a new value, write 'change ${token.lexeme} = …'`,
      );
    }

    throw this.errorAt(
      token,
      'Expected a statement (create, change, display, when, repeat, define, return ' +
        `or a function call) but found ${describe(token)}`,
    );
  }

  createStatement() {
    const keyword = this.previous();
    const name = this.consumeName("Expected a variable name after 'create'");
    this.consume(T.EQUALS, `Expected '=' after variable name '${name.lexeme}'`);
    const initializer = this.expression();
    return AST.VariableDeclaration(name.lexeme, initializer, keyword);
  }

  changeStatement() {
    const keyword = this.previous();
    const name = this.consumeName("Expected a variable name after 'change'");
    this.consume(T.EQUALS, `Expected '=' after variable name '${name.lexeme}'`);
    const value = this.expression();
    return AST.ChangeStatement(name.lexeme, value, keyword);
  }

  displayStatement() {
    const keyword = this.previous();
    const expression = this.expression();
    return AST.DisplayStatement(expression, keyword);
  }

  whenStatement() {
    const keyword = this.previous();
    const branches = [];
    let otherwise = null;

    this.enterNesting(keyword, 'block');
    branches.push(this.conditionalBranch(keyword));

    while (this.match(T.OTHERWISE)) {
      const otherwiseToken = this.previous();
      if (this.match(T.WHEN)) {
        branches.push(this.conditionalBranch(this.previous()));
        continue;
      }
      this.endOfHeader(otherwiseToken, "'otherwise'");
      otherwise = this.body([T.END, T.OTHERWISE]);
      if (this.check(T.OTHERWISE)) {
        throw this.errorAt(
          this.peek(),
          `Nothing can follow the final 'otherwise' (line ${otherwiseToken.line}) ` +
            "except 'end'. Use 'otherwise when …' for more conditions",
        );
      }
      break;
    }

    this.consumeEnd(keyword);
    this.depth -= 1;
    return AST.WhenStatement(branches, otherwise, keyword);
  }

  /** `<condition> NEWLINE body` after `when` or `otherwise when`. */
  conditionalBranch(keyword) {
    const condition = this.expression();
    this.endOfHeader(keyword, 'the condition');
    const body = this.body([T.OTHERWISE, T.END]);
    return { condition, body };
  }

  repeatStatement() {
    const keyword = this.previous();
    this.enterNesting(keyword, 'block');

    if (this.check(T.NEWLINE) || this.check(T.EOF)) {
      throw this.errorAt(
        this.peek(),
        "Expected a number of times ('repeat 3 times') or 'while' ('repeat while …') after 'repeat'",
      );
    }

    let node;
    if (this.match(T.WHILE)) {
      const condition = this.expression();
      this.endOfHeader(keyword, 'the condition');
      const body = this.body([T.END]);
      node = AST.RepeatWhileStatement(condition, body, keyword);
    } else {
      const count = this.expression();
      this.consume(T.TIMES, "Expected 'times' after the number of repetitions");
      this.endOfHeader(keyword, "'times'");
      const body = this.body([T.END]);
      node = AST.RepeatTimesStatement(count, body, keyword);
    }

    this.consumeEnd(keyword);
    this.depth -= 1;
    return node;
  }

  defineStatement() {
    const keyword = this.previous();
    this.enterNesting(keyword, 'block');

    const name = this.consumeName("Expected a function name after 'define'");
    this.consume(T.LEFT_PAREN, `Expected '(' after function name '${name.lexeme}'`);
    const params = [];
    if (!this.check(T.RIGHT_PAREN)) {
      do {
        const param = this.consumeName('Expected a parameter name');
        if (params.some((p) => p.name === param.lexeme)) {
          throw this.errorAt(param, `Parameter '${param.lexeme}' appears more than once`);
        }
        params.push({ name: param.lexeme, line: param.line, column: param.column });
      } while (this.match(T.COMMA));
    }
    this.consume(T.RIGHT_PAREN, "Expected ',' or ')' after a parameter name");
    this.endOfHeader(keyword, "')'");

    this.functionDepth += 1;
    const body = this.body([T.END]);
    this.functionDepth -= 1;

    this.consumeEnd(keyword);
    this.depth -= 1;
    return AST.FunctionDefinition(name.lexeme, params, body, keyword);
  }

  returnStatement() {
    const keyword = this.previous();
    if (this.functionDepth === 0) {
      throw this.errorAt(keyword, "'return' can only be used inside a function (define … end)");
    }
    const value = this.check(T.NEWLINE) || this.check(T.EOF) ? null : this.expression();
    return AST.ReturnStatement(value, keyword);
  }

  /** A statement must be followed by a newline or the end of the file. */
  endOfStatement() {
    if (this.match(T.NEWLINE) || this.check(T.EOF)) return;
    throw this.unexpectedAfter('statement');
  }

  /** The line that opens a block must end after its header. */
  endOfHeader(keyword, what) {
    if (this.match(T.NEWLINE) || this.check(T.EOF)) return;
    if (this.check(T.EQUALS)) throw this.unexpectedAfter(what);
    throw this.errorAt(
      this.peek(),
      `Expected end of line after ${what} of '${keyword.lexeme}' but found ${describe(this.peek())}. ` +
        'The block starts on the next line',
    );
  }

  /** Error for an unexpected token where a line should end. */
  unexpectedAfter(what) {
    const token = this.peek();
    if (token.type === T.EQUALS) {
      return this.errorAt(
        token,
        "Unexpected '='. To compare values, use '=='; " +
          "'=' is only used in 'create' and 'change'",
      );
    }
    return this.errorAt(token, `Expected end of line after ${what} but found ${describe(token)}`);
  }

  /** Consume the `end` that closes the block opened by `keyword`. */
  consumeEnd(keyword) {
    if (this.match(T.END)) return;
    if (this.check(T.EOF)) {
      throw this.errorAt(
        keyword,
        `'${keyword.lexeme}' on line ${keyword.line} has no matching 'end'`,
      );
    }
    throw this.errorAt(
      this.peek(),
      `Expected 'end' to close '${keyword.lexeme}' on line ${keyword.line} ` +
        `but found ${describe(this.peek())}`,
    );
  }

  /** Error for `end` / `otherwise` where no open block expects it. */
  unexpectedClosingKeyword(token) {
    if (token.type === T.OTHERWISE) {
      return this.errorAt(token, "'otherwise' without a matching 'when'");
    }
    return this.errorAt(token, "'end' without a matching 'when', 'repeat' or 'define'");
  }

  // ----- expressions -----

  expression() {
    return this.or();
  }

  or() {
    let left = this.and();
    while (this.match(T.OR)) {
      const operator = this.previous();
      const right = this.and();
      left = AST.LogicalExpression('or', left, right, operator);
    }
    return left;
  }

  and() {
    let left = this.not();
    while (this.match(T.AND)) {
      const operator = this.previous();
      const right = this.not();
      left = AST.LogicalExpression('and', left, right, operator);
    }
    return left;
  }

  not() {
    if (this.match(T.NOT)) {
      const operator = this.previous();
      this.enterNesting(operator, 'expression');
      const operand = this.not();
      this.depth -= 1;
      return AST.UnaryExpression('not', operand, operator);
    }
    return this.comparison();
  }

  comparison() {
    const left = this.join();
    if (!this.match(...COMPARISON_TYPES)) return left;

    const operator = this.previous();
    const right = this.join();
    if (COMPARISON_TYPES.includes(this.peek().type)) {
      throw this.errorAt(
        this.peek(),
        "Comparisons cannot be chained. Use 'and' to combine them, e.g. 'a < b and b < c'",
      );
    }
    return AST.BinaryExpression(COMPARISON_OPERATORS[operator.type], left, right, operator);
  }

  join() {
    let left = this.additive();
    while (this.match(T.AMPERSAND)) {
      const operator = this.previous();
      const right = this.additive();
      left = AST.BinaryExpression('&', left, right, operator);
    }
    return left;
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
      this.enterNesting(operator, 'expression');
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
    if (this.match(T.TRUE)) return AST.BooleanLiteral(true, token);
    if (this.match(T.FALSE)) return AST.BooleanLiteral(false, token);

    if (this.match(T.IDENTIFIER)) {
      if (this.check(T.LEFT_PAREN)) return this.finishCall(token);
      return AST.Identifier(token.lexeme, token);
    }

    if (this.match(T.LEFT_PAREN)) {
      this.enterNesting(token, 'expression');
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

  /** Arguments of a call; `name` is the function name token, '(' is next. */
  finishCall(name) {
    const open = this.advance(); // '('
    this.enterNesting(open, 'expression');
    const args = [];
    if (!this.check(T.RIGHT_PAREN)) {
      do {
        args.push(this.expression());
      } while (this.match(T.COMMA));
    }
    if (!this.check(T.RIGHT_PAREN)) {
      throw this.errorAt(
        this.peek(),
        `Expected ',' or ')' in the call to '${name.lexeme}' (opened at line ${open.line}, ` +
          `column ${open.column}) but found ${describe(this.peek())}`,
      );
    }
    this.advance();
    this.depth -= 1;
    return AST.CallExpression(name.lexeme, args, name);
  }

  /**
   * Count one more level of nesting, opened by `token`.
   * @param {'expression'|'block'} kind  Only changes the error message.
   */
  enterNesting(token, kind) {
    this.depth += 1;
    if (this.depth > MAX_NESTING_DEPTH) {
      const message =
        kind === 'block'
          ? `Code is nested too deeply: at most ${MAX_NESTING_DEPTH} levels of blocks, ` +
            'parentheses and calls are allowed'
          : `Expression is nested too deeply: at most ${MAX_NESTING_DEPTH} levels of ` +
            "parentheses, '-', 'not' and calls are allowed";
      throw this.errorAt(token, message);
    }
  }

  // ----- token helpers -----

  /** Consume a name (variable, function or parameter). */
  consumeName(message) {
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

  /** The token after the current one (EOF at the end), without consuming. */
  peekNext() {
    const token = this.tokens[Math.min(this.current + 1, this.tokens.length - 1)];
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
