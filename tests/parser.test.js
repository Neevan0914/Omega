'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { tokenize } = require('../src/lexer/lexer');
const { parse, MAX_NESTING_DEPTH } = require('../src/parser/parser');
const { NodeType: N } = require('../src/ast/nodes');
const {
  OmegaSyntaxError,
  OmegaKeywordNameError,
  OmegaReservedKeywordError,
} = require('../src/errors/errors');

function parseSource(source) {
  return parse(tokenize(source));
}

/** Parse a single `display <expr>` and return the expression node. */
function parseExpr(exprSource) {
  const program = parseSource(`display ${exprSource}`);
  assert.equal(program.body.length, 1);
  return program.body[0].expression;
}

/**
 * Render an expression AST as a fully parenthesised string so precedence
 * and associativity can be checked at a glance.
 */
function show(node) {
  switch (node.type) {
    case N.NumberLiteral:
      return String(node.value);
    case N.StringLiteral:
      return JSON.stringify(node.value);
    case N.Identifier:
      return node.name;
    case N.UnaryExpression:
      return `(${node.operator}${show(node.operand)})`;
    case N.BinaryExpression:
      return `(${show(node.left)} ${node.operator} ${show(node.right)})`;
    default:
      throw new Error(`unexpected node ${node.type}`);
  }
}

function assertParseError(source, { message, line, column }) {
  assert.throws(
    () => parseSource(source),
    (err) => {
      assert.ok(err instanceof OmegaSyntaxError, `expected OmegaSyntaxError, got ${err}`);
      if (message) assert.match(err.message, message);
      if (line !== undefined) assert.equal(err.line, line);
      if (column !== undefined) assert.equal(err.column, column);
      return true;
    },
  );
}

// ----- program structure -----

test('empty program', () => {
  const program = parseSource('');
  assert.equal(program.type, N.Program);
  assert.deepEqual(program.body, []);
});

test('blank lines before, between and after statements are allowed', () => {
  const program = parseSource('\n\ndisplay 1\n\n\ndisplay 2\n\n');
  assert.equal(program.body.length, 2);
});

test('variable declaration node', () => {
  const program = parseSource('create name = "OMEGA"');
  assert.deepEqual(program.body[0], {
    type: N.VariableDeclaration,
    name: 'name',
    initializer: { type: N.StringLiteral, value: 'OMEGA', line: 1, column: 15 },
    line: 1,
    column: 1,
  });
});

test('display statement node', () => {
  const program = parseSource('  display result');
  assert.deepEqual(program.body[0], {
    type: N.DisplayStatement,
    expression: { type: N.Identifier, name: 'result', line: 1, column: 11 },
    line: 1,
    column: 3,
  });
});

test('the example program parses into five statements', () => {
  const source = [
    'create name = "OMEGA"',
    'create number = 10',
    'create result = number * 5',
    'display name',
    'display result',
  ].join('\n');
  const program = parseSource(source);
  assert.deepEqual(
    program.body.map((s) => [s.type, s.line]),
    [
      [N.VariableDeclaration, 1],
      [N.VariableDeclaration, 2],
      [N.VariableDeclaration, 3],
      [N.DisplayStatement, 4],
      [N.DisplayStatement, 5],
    ],
  );
  assert.equal(show(program.body[2].initializer), '(number * 5)');
});

// ----- expressions -----

test('literals and identifiers', () => {
  assert.equal(show(parseExpr('42')), '42');
  assert.equal(show(parseExpr('2.5')), '2.5');
  assert.equal(show(parseExpr('"hi"')), '"hi"');
  assert.equal(show(parseExpr('x')), 'x');
});

test('* and / bind tighter than + and -', () => {
  assert.equal(show(parseExpr('1 + 2 * 3')), '(1 + (2 * 3))');
  assert.equal(show(parseExpr('1 * 2 + 3')), '((1 * 2) + 3)');
  assert.equal(show(parseExpr('8 - 6 / 2')), '(8 - (6 / 2))');
});

test('binary operators are left-associative', () => {
  assert.equal(show(parseExpr('10 - 4 - 3')), '((10 - 4) - 3)');
  assert.equal(show(parseExpr('100 / 10 / 2')), '((100 / 10) / 2)');
  assert.equal(show(parseExpr('1 + 2 - 3 + 4')), '(((1 + 2) - 3) + 4)');
});

test('parentheses override precedence', () => {
  assert.equal(show(parseExpr('(1 + 2) * 3')), '((1 + 2) * 3)');
  assert.equal(show(parseExpr('10 - (4 - 3)')), '(10 - (4 - 3))');
  assert.equal(show(parseExpr('((((7))))')), '7');
});

test('unary minus', () => {
  assert.equal(show(parseExpr('-5')), '(-5)');
  assert.equal(show(parseExpr('--5')), '(-(-5))');
  assert.equal(show(parseExpr('-x * 2')), '((-x) * 2)');
  assert.equal(show(parseExpr('3 - -2')), '(3 - (-2))');
  assert.equal(show(parseExpr('-(1 + 2)')), '(-(1 + 2))');
});

test('binary expression position is the operator', () => {
  const expr = parseExpr('a + b');
  assert.equal(expr.type, N.BinaryExpression);
  assert.equal(expr.line, 1);
  assert.equal(expr.column, 11); // "display a + b": '+' is column 11
});

// ----- errors -----

test('error: statement must start with a keyword', () => {
  assertParseError('x = 5', {
    message: /Expected a statement \('create' or 'display'\) but found name 'x'/,
    line: 1,
    column: 1,
  });
});

test('error: bare expression is not a statement', () => {
  assertParseError('display 1\n42', { message: /Expected a statement/, line: 2, column: 1 });
});

test('error: missing variable name', () => {
  assertParseError('create = 5', {
    message: /Expected a variable name after 'create' but found '='/,
    line: 1,
    column: 8,
  });
});

// Reserved keywords (when, otherwise, repeat, define, return) are covered
// in reserved-keywords.test.js.

// Active keywords (create, display) where a variable name belongs give
// the same kind of error as reserved keywords, worded "is a keyword".
for (const keyword of ['create', 'display']) {
  test(`error: '${keyword}' cannot be declared as a variable`, () => {
    assertParseError(`create ${keyword} = 5`, {
      message: new RegExp(`^'${keyword}' is a keyword and cannot be used as a variable name$`),
      line: 1,
      column: 8,
    });
  });

  test(`error: '${keyword}' cannot be referenced as a variable`, () => {
    assertParseError(`display ${keyword}`, {
      message: new RegExp(`^'${keyword}' is a keyword and cannot be used as a variable name$`),
      line: 1,
      column: 9,
    });
  });
}

test('error: keyword-as-name position inside a larger expression on a later line', () => {
  assertParseError('create a = 1\n  create b = (a + display) * 2', {
    message: /'display' is a keyword and cannot be used/,
    line: 2,
    column: 19,
  });
});

test('error: keyword-as-name error class and fields', () => {
  assert.throws(
    () => parseSource('create create = 1'),
    (err) => {
      assert.ok(err instanceof OmegaKeywordNameError);
      assert.ok(err instanceof OmegaSyntaxError);
      assert.ok(!(err instanceof OmegaReservedKeywordError), 'create is not a reserved keyword');
      assert.equal(err.kind, 'SyntaxError');
      assert.equal(err.keyword, 'create');
      return true;
    },
  );
});

test("error: missing '=' in declaration", () => {
  assertParseError('create x 5', {
    message: /Expected '=' after variable name 'x' but found number 5/,
    line: 1,
    column: 10,
  });
});

test('error: missing initializer', () => {
  assertParseError('create x =', {
    message: /Expected an expression but found end of file/,
    line: 1,
    column: 11,
  });
  assertParseError('create x =\ndisplay x', {
    message: /Expected an expression but found end of line/,
    line: 1,
  });
});

test('error: display with nothing to display', () => {
  assertParseError('display', { message: /Expected an expression but found end of file/ });
});

test('error: dangling operator', () => {
  assertParseError('display 1 +', { message: /Expected an expression but found end of file/ });
  assertParseError('display * 2', {
    message: /Expected an expression but found '\*'/,
    line: 1,
    column: 9,
  });
});

test('error: unclosed parenthesis', () => {
  assertParseError('display (1 + 2', {
    message: /Expected '\)' to close '\(' opened at line 1, column 9 but found end of file/,
    line: 1,
    column: 15,
  });
});

test('error: unexpected closing parenthesis', () => {
  assertParseError('display 1 + 2)', {
    message: /Expected end of line after statement but found '\)'/,
    line: 1,
    column: 14,
  });
});

test('error: two statements on one line', () => {
  assertParseError('display 1 display 2', {
    message: /Expected end of line after statement but found keyword 'display'/,
    line: 1,
    column: 11,
  });
});

test('error: two values without an operator', () => {
  assertParseError('display 1 2', { message: /Expected end of line .* found number 2/ });
});


// ----- nesting limit -----

test('the nesting limit is 256', () => {
  assert.equal(MAX_NESTING_DEPTH, 256);
});

test('parentheses nested up to the limit are allowed', () => {
  const n = MAX_NESTING_DEPTH;
  assert.equal(show(parseExpr(`${'('.repeat(n)}1${')'.repeat(n)}`)), '1');
});

test('error: parentheses nested beyond the limit, at the first paren past it', () => {
  const n = MAX_NESTING_DEPTH + 1;
  assertParseError(`display ${'('.repeat(n)}1${')'.repeat(n)}`, {
    message: /^Expression is nested too deeply: at most 256 levels of parentheses and '-' are allowed$/,
    line: 1,
    column: 8 + n, // "display " is 8 characters
  });
});

test('error: thousands of nested parentheses fail cleanly, not with a stack overflow', () => {
  const n = 5000;
  assertParseError(`display ${'('.repeat(n)}1${')'.repeat(n)}`, { message: /nested too deeply/ });
});

test('unary minus counts towards the limit', () => {
  const n = MAX_NESTING_DEPTH;
  assert.equal(parseExpr(`${'-'.repeat(n)}1`).type, N.UnaryExpression);
  assertParseError(`display ${'-'.repeat(n + 1)}1`, {
    message: /nested too deeply/,
    line: 1,
    column: 9 + n,
  });
  assertParseError(`display ${'-'.repeat(20000)}1`, { message: /nested too deeply/ });
});

test('parentheses and unary minus count together', () => {
  const half = MAX_NESTING_DEPTH / 2;
  const ok = `${'-('.repeat(half)}1${')'.repeat(half)}`;
  assert.doesNotThrow(() => parseExpr(ok));
  assertParseError(`display -${ok}`, { message: /nested too deeply/ });
});

test('depth is per nesting, not per expression: many sibling groups are fine', () => {
  const groups = Array.from({ length: 2000 }, () => '(-1)').join(' + ');
  assert.doesNotThrow(() => parseExpr(groups));
});

test('long operator chains are not limited (they are loops, not nesting)', () => {
  const expr = parseExpr(`1${' + 1'.repeat(50000)}`);
  assert.equal(expr.type, N.BinaryExpression);
});
