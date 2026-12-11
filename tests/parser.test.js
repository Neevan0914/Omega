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
    case N.BooleanLiteral:
      return String(node.value);
    case N.UnaryExpression:
      return node.operator === 'not'
        ? `(not ${show(node.operand)})`
        : `(${node.operator}${show(node.operand)})`;
    case N.BinaryExpression:
    case N.LogicalExpression:
      return `(${show(node.left)} ${node.operator} ${show(node.right)})`;
    case N.CallExpression:
      return `${node.callee}(${node.args.map(show).join(', ')})`;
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
  assertParseError('x + 5', {
    message:
      /^Expected a statement \(create, change, display, when, repeat, define, return or a function call\) but found name 'x'$/,
    line: 1,
    column: 1,
  });
});

test("error: 'x = …' suggests create or change", () => {
  assertParseError('x = 5', {
    message:
      /^Expected a statement but found name 'x'\. To create a variable, write 'create x = …'; to give an existing one a new value, write 'change x = …'$/,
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
    message: /^Expression is nested too deeply: at most 256 levels of parentheses, '-', 'not' and calls are allowed$/,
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

// ======================================================================
// Milestone 2: change, when, repeat, define/return, calls, booleans,
// comparisons, logic, joining text, comments
// ======================================================================

/** Parse a whole program and return its statements. */
function statements(source) {
  return parseSource(source).body;
}

// ----- change -----

test('change statement node', () => {
  const [, change] = statements('create x = 1\n  change x = x + 1');
  assert.equal(change.type, N.ChangeStatement);
  assert.equal(change.name, 'x');
  assert.equal(show(change.value), '(x + 1)');
  assert.deepEqual([change.line, change.column], [2, 3]);
});

test("error: change needs a name, '=' and a value", () => {
  assertParseError('change = 1', { message: /Expected a variable name after 'change' but found '='/, column: 8 });
  assertParseError('change x 1', { message: /Expected '=' after variable name 'x' but found number 1/ });
  assertParseError('change x =', { message: /Expected an expression but found end of file/ });
  assertParseError('change end = 1', { message: /^'end' is a keyword and cannot be used as a variable name$/ });
});

// ----- booleans, comparisons, logic, join -----

test('true and false literals', () => {
  assert.equal(show(parseExpr('true')), 'true');
  assert.equal(parseExpr('false').type, N.BooleanLiteral);
});

test('comparison operators', () => {
  for (const op of ['==', '!=', '<', '<=', '>', '>=']) {
    assert.equal(show(parseExpr(`a ${op} 1`)), `(a ${op} 1)`);
  }
});

test('precedence: or < and < not < comparison < & < + - < * /', () => {
  assert.equal(show(parseExpr('a or b and c')), '(a or (b and c))');
  assert.equal(show(parseExpr('not a and b')), '((not a) and b)');
  assert.equal(show(parseExpr('not x == 1')), '(not (x == 1))');
  assert.equal(show(parseExpr('x + 1 > y * 2')), '((x + 1) > (y * 2))');
  assert.equal(show(parseExpr('"a" & 1 + 2')), '("a" & (1 + 2))');
  assert.equal(show(parseExpr('"a" & b == "a1"')), '(("a" & b) == "a1")');
  assert.equal(show(parseExpr('a == 1 or b == 2 and not c')), '((a == 1) or ((b == 2) and (not c)))');
});

test('and, or and & are left-associative', () => {
  assert.equal(show(parseExpr('a or b or c')), '((a or b) or c)');
  assert.equal(show(parseExpr('a and b and c')), '((a and b) and c)');
  assert.equal(show(parseExpr('"a" & "b" & "c"')), '(("a" & "b") & "c")');
});

test('logical operators build LogicalExpression; comparisons and & build BinaryExpression', () => {
  assert.equal(parseExpr('a and b').type, N.LogicalExpression);
  assert.equal(parseExpr('a < b').type, N.BinaryExpression);
  assert.equal(parseExpr('a & b').type, N.BinaryExpression);
});

test('error: comparisons cannot be chained', () => {
  assertParseError('display 1 < x < 3', {
    message: /^Comparisons cannot be chained\. Use 'and' to combine them, e\.g\. 'a < b and b < c'$/,
    line: 1,
    column: 15,
  });
});

test("error: '=' used to compare gets a hint about '=='", () => {
  assertParseError('display x = 5', {
    message: /^Unexpected '='\. To compare values, use '=='; '=' is only used in 'create' and 'change'$/,
    line: 1,
    column: 11,
  });
  assertParseError('when x = 5\nend', { message: /To compare values, use '=='/, line: 1, column: 8 });
});

test('error: dangling logical operator', () => {
  assertParseError('display true and', { message: /Expected an expression but found end of file/ });
  assertParseError('display not', { message: /Expected an expression but found end of file/ });
});

// ----- calls -----

test('call expressions with zero, one and many arguments', () => {
  assert.equal(show(parseExpr('f()')), 'f()');
  assert.equal(show(parseExpr('f(1)')), 'f(1)');
  assert.equal(show(parseExpr('f(1, x + 2, g(3))')), 'f(1, (x + 2), g(3))');
  assert.equal(show(parseExpr('-f(2) * 3')), '((-f(2)) * 3)');
});

test('a call on its own line is a call statement', () => {
  const [stmt] = statements('  greet("Ada", 3)');
  assert.equal(stmt.type, N.CallStatement);
  assert.equal(show(stmt.call), 'greet("Ada", 3)');
  assert.deepEqual([stmt.line, stmt.column], [1, 3]);
});

test('a name followed by a space and ( is still a call', () => {
  assert.equal(show(parseExpr('f (1)')), 'f(1)');
});

test('error: a calculation with a call is not a statement', () => {
  assertParseError('f(1) + 2', { message: /Expected end of line after statement but found '\+'/, column: 6 });
});

test('error: unclosed call', () => {
  assertParseError('display f(1, 2', {
    message: /^Expected ',' or '\)' in the call to 'f' \(opened at line 1, column 10\) but found end of file$/,
  });
  assertParseError('display f(1 2)', { message: /in the call to 'f'.*found number 2/, column: 13 });
  assertParseError('display f(1,)', { message: /Expected an expression but found '\)'/ });
});

// ----- when / otherwise -----

test('when with one branch', () => {
  const [stmt] = statements('when x > 1\n  display "big"\nend');
  assert.equal(stmt.type, N.WhenStatement);
  assert.equal(stmt.branches.length, 1);
  assert.equal(show(stmt.branches[0].condition), '(x > 1)');
  assert.equal(stmt.branches[0].body[0].type, N.DisplayStatement);
  assert.equal(stmt.otherwise, null);
});

test('when / otherwise when / otherwise', () => {
  const source = [
    'when x > 10',
    '  display "big"',
    'otherwise when x > 5',
    '  display "medium"',
    '  display "!"',
    'otherwise when x > 1',
    'otherwise',
    '  display "small"',
    'end',
  ].join('\n');
  const [stmt] = statements(source);
  assert.deepEqual(stmt.branches.map((b) => [show(b.condition), b.body.length]), [
    ['(x > 10)', 1],
    ['(x > 5)', 2],
    ['(x > 1)', 0],
  ]);
  assert.equal(stmt.otherwise.length, 1);
});

test('blocks may be empty, contain blank lines and comments, and nest', () => {
  const source = [
    'when a',
    '',
    '  // comment',
    '  repeat 2 times',
    '    when b',
    '    end',
    '  end',
    '',
    'end',
  ].join('\n');
  const [stmt] = statements(source);
  const repeat = stmt.branches[0].body[0];
  assert.equal(repeat.type, N.RepeatTimesStatement);
  assert.equal(repeat.body[0].type, N.WhenStatement);
  assert.deepEqual(repeat.body[0].branches[0].body, []);
});

test("error: when without 'end' points at the 'when'", () => {
  assertParseError('display 1\nwhen x > 1\n  display 2', {
    message: /^'when' on line 2 has no matching 'end'$/,
    line: 2,
    column: 1,
  });
});

test('error: condition and block on the same line', () => {
  assertParseError('when x > 1 display x\nend', {
    message: /^Expected end of line after the condition of 'when' but found keyword 'display'\. The block starts on the next line$/,
    column: 12,
  });
});

test("error: stray 'otherwise' and 'end'", () => {
  assertParseError('display 1\notherwise', { message: /^'otherwise' without a matching 'when'$/, line: 2 });
  assertParseError('display 1\nend', {
    message: /^'end' without a matching 'when', 'repeat' or 'define'$/,
    line: 2,
  });
  assertParseError('repeat 2 times\notherwise\nend', { message: /'otherwise' without a matching 'when'/, line: 2 });
  assertParseError('when a\nend\nend', { message: /'end' without a matching/, line: 3 });
});

test("error: anything after the final 'otherwise' except 'end'", () => {
  assertParseError('when a\notherwise\notherwise\nend', {
    message: /^Nothing can follow the final 'otherwise' \(line 2\) except 'end'\. Use 'otherwise when …' for more conditions$/,
    line: 3,
  });
});

test("error: 'end' followed by more on the same line", () => {
  assertParseError('when a\nend display 1', { message: /Expected end of line after statement but found keyword 'display'/ });
});

test('error: when without a condition', () => {
  assertParseError('when\nend', { message: /Expected an expression but found end of line/ });
});

// ----- repeat -----

test('repeat … times', () => {
  const [stmt] = statements('repeat n + 1 times\n  display n\nend');
  assert.equal(stmt.type, N.RepeatTimesStatement);
  assert.equal(show(stmt.count), '(n + 1)');
  assert.equal(stmt.body.length, 1);
});

test('repeat while …', () => {
  const [stmt] = statements('repeat while x < 10 and not done\n  change x = x + 1\nend');
  assert.equal(stmt.type, N.RepeatWhileStatement);
  assert.equal(show(stmt.condition), '((x < 10) and (not done))');
});

test('error: repeat without a count or while', () => {
  assertParseError('repeat\nend', {
    message: /^Expected a number of times \('repeat 3 times'\) or 'while' \('repeat while …'\) after 'repeat'$/,
    line: 1,
    column: 7,
  });
});

test("error: repeat without 'times'", () => {
  assertParseError('repeat 3\nend', {
    message: /^Expected 'times' after the number of repetitions but found end of line$/,
  });
});

test("error: repeat without 'end'", () => {
  assertParseError('repeat 3 times\n  display 1', { message: /^'repeat' on line 1 has no matching 'end'$/ });
});

// ----- define / return -----

test('define with parameters and return', () => {
  const [fn] = statements('define add(a, b)\n  return a + b\nend');
  assert.equal(fn.type, N.FunctionDefinition);
  assert.equal(fn.name, 'add');
  assert.deepEqual(fn.params, [
    { name: 'a', line: 1, column: 12 },
    { name: 'b', line: 1, column: 15 },
  ]);
  assert.equal(fn.body[0].type, N.ReturnStatement);
  assert.equal(show(fn.body[0].value), '(a + b)');
});

test('define without parameters, and a bare return', () => {
  const [fn] = statements('define hello()\n  display "hi"\n  return\nend');
  assert.deepEqual(fn.params, []);
  assert.equal(fn.body[1].value, null);
});

test('return inside blocks inside a function, and nested functions', () => {
  const source = [
    'define outer(n)',
    '  define inner()',
    '    return n',
    '  end',
    '  repeat while true',
    '    when n > 1',
    '      return inner()',
    '    end',
    '  end',
    'end',
  ].join('\n');
  assert.doesNotThrow(() => statements(source));
});

test("error: return outside a function", () => {
  assertParseError('return 5', {
    message: /^'return' can only be used inside a function \(define … end\)$/,
    line: 1,
    column: 1,
  });
  assertParseError('repeat 2 times\n  return\nend', { message: /'return' can only be used inside a function/, line: 2 });
  assertParseError('define f()\nend\nreturn 1', { message: /'return' can only be used inside a function/, line: 3 });
});

test('error: define syntax problems', () => {
  assertParseError('define (a)\nend', { message: /Expected a function name after 'define' but found '\('/ });
  assertParseError('define f\nend', { message: /Expected '\(' after function name 'f' but found end of line/ });
  assertParseError('define f(a b)\nend', { message: /Expected ',' or '\)' after a parameter name but found name 'b'/ });
  assertParseError('define f(a, )\nend', { message: /Expected a parameter name but found '\)'/ });
  assertParseError('define f(a, a)\nend', { message: /^Parameter 'a' appears more than once$/, column: 13 });
  assertParseError('define display()\nend', { message: /'display' is a keyword/ });
  assertParseError('define f(when)\nend', { message: /'when' is a keyword/ });
  assertParseError('define f()\n  display 1', { message: /^'define' on line 1 has no matching 'end'$/ });
});

// ----- nesting limit covers blocks and calls -----

test('blocks count towards the nesting limit', () => {
  const n = MAX_NESTING_DEPTH;
  const ok = 'when true\n'.repeat(n) + 'end\n'.repeat(n);
  assert.doesNotThrow(() => statements(ok));
  const tooDeep = 'when true\n'.repeat(n + 1) + 'end\n'.repeat(n + 1);
  assertParseError(tooDeep, {
    message: /^Code is nested too deeply: at most 256 levels of blocks, parentheses and calls are allowed$/,
    line: n + 1,
    column: 1,
  });
});

test('calls and not count towards the nesting limit', () => {
  const n = MAX_NESTING_DEPTH;
  assert.doesNotThrow(() => parseExpr(`${'f('.repeat(n)}1${')'.repeat(n)}`));
  assertParseError(`display ${'f('.repeat(n + 1)}1${')'.repeat(n + 1)}`, { message: /nested too deeply/ });
  assertParseError(`display ${'not '.repeat(5000)}true`, { message: /nested too deeply/ });
});

// ----- comments -----

test('comments are ignored by the parser', () => {
  const body = statements('// header\ncreate x = 1 // set x\n\n// done');
  assert.equal(body.length, 1);
  assert.equal(body[0].type, N.VariableDeclaration);
});
