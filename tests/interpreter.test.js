'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { run, OmegaRuntimeError, OmegaSyntaxError } = require('../src/omega');
const { Environment } = require('../src/runtime/environment');
const { formatNumber, MAX_CALL_DEPTH } = require('../src/interpreter/interpreter');
const { formatError } = require('../src/errors/errors');

/** Run source and return the displayed lines. */
function output(source) {
  const lines = [];
  run(source, { output: (text) => lines.push(text) });
  return lines;
}

function assertRuntimeError(source, { message, line, column }) {
  assert.throws(
    () => output(source),
    (err) => {
      assert.ok(err instanceof OmegaRuntimeError, `expected OmegaRuntimeError, got ${err}`);
      if (message) assert.match(err.message, message);
      if (line !== undefined) assert.equal(err.line, line);
      if (column !== undefined) assert.equal(err.column, column);
      return true;
    },
  );
}

// ----- the milestone example -----

test('the milestone example program prints OMEGA and 50', () => {
  const source = [
    'create name = "OMEGA"',
    'create number = 10',
    'create result = number * 5',
    'display name',
    'display result',
  ].join('\n');
  assert.deepEqual(output(source), ['OMEGA', '50']);
});

// ----- literals and display -----

test('display number and string literals', () => {
  assert.deepEqual(output('display 42\ndisplay 3.5\ndisplay "hello world"'), [
    '42',
    '3.5',
    'hello world',
  ]);
});

test('display an empty string prints an empty line', () => {
  assert.deepEqual(output('display ""'), ['']);
});

test('string escapes are applied when displayed', () => {
  assert.deepEqual(output('display "a\\tb \\"q\\""'), ['a\tb "q"']);
});

test('an empty program displays nothing', () => {
  assert.deepEqual(output(''), []);
  assert.deepEqual(output('\n\n'), []);
});

// ----- variables -----

test('variables hold strings and numbers', () => {
  assert.deepEqual(output('create a = "text"\ncreate b = 7\ndisplay a\ndisplay b'), ['text', '7']);
});

test('a variable can be initialised from another variable', () => {
  assert.deepEqual(output('create a = 5\ncreate b = a\ndisplay b'), ['5']);
});

test('variable names are case-sensitive', () => {
  assert.deepEqual(output('create x = 1\ncreate X = 2\ndisplay x\ndisplay X'), ['1', '2']);
});

test('statements run in order', () => {
  assert.deepEqual(output('display 1\ncreate x = 2\ndisplay x\ndisplay 3'), ['1', '2', '3']);
});

// ----- arithmetic -----

test('the four arithmetic operators', () => {
  assert.deepEqual(output('display 7 + 3\ndisplay 7 - 3\ndisplay 7 * 3\ndisplay 7 / 2'), [
    '10',
    '4',
    '21',
    '3.5',
  ]);
});

test('precedence and associativity', () => {
  assert.deepEqual(output('display 2 + 3 * 4\ndisplay 10 - 4 - 3\ndisplay 100 / 10 / 2'), [
    '14',
    '3',
    '5',
  ]);
});

test('parentheses', () => {
  assert.deepEqual(output('display (2 + 3) * 4\ndisplay 10 - (4 - 3)\ndisplay ((1))'), [
    '20',
    '9',
    '1',
  ]);
});

test('unary minus', () => {
  assert.deepEqual(
    output('create x = 4\ndisplay -x\ndisplay --x\ndisplay 3 - -2\ndisplay -(1 + 2) * 2'),
    ['-4', '4', '5', '-6'],
  );
});

test('negative zero is displayed as 0', () => {
  assert.deepEqual(output('display -0\ndisplay 0 * -1'), ['0', '0']);
});

test('decimal arithmetic', () => {
  assert.deepEqual(output('display 0.5 + 0.25\ndisplay 1 / 4'), ['0.75', '0.25']);
});

test('arithmetic with variables', () => {
  const source = 'create w = 3\ncreate h = 4\ncreate area = w * h\ndisplay area / 2 + 1';
  assert.deepEqual(output(source), ['7']);
});

// ----- runtime errors -----

test('error: undeclared variable', () => {
  assertRuntimeError('create a = 1\ndisplay a + b', {
    message: /Variable 'b' is not declared/,
    line: 2,
    column: 13,
  });
});

test('error: a variable cannot reference itself in its own declaration', () => {
  assertRuntimeError('create x = x + 1', { message: /Variable 'x' is not declared/, line: 1, column: 12 });
});

test('error: redeclaring a variable', () => {
  assertRuntimeError('create x = 1\ncreate x = 2', {
    message: /Variable 'x' is already declared/,
    line: 2,
    column: 1,
  });
});

test('error: division by zero points at the operator', () => {
  assertRuntimeError('create zero = 0\ndisplay 10 / zero', {
    message: /Division by zero/,
    line: 2,
    column: 12,
  });
});

test('error: arithmetic on strings', () => {
  assertRuntimeError('display "a" + "b"', {
    message: /Operator '\+' requires two numbers but got string and string/,
    line: 1,
    column: 13,
  });
  assertRuntimeError('display 2 * "x"', {
    message: /Operator '\*' requires two numbers but got number and string/,
  });
});

test('error: unary minus on a string', () => {
  assertRuntimeError('display -"x"', {
    message: /Operator '-' cannot be applied to a string/,
    line: 1,
    column: 9,
  });
});

test('output produced before a runtime error is kept', () => {
  const lines = [];
  assert.throws(() => run('display 1\ndisplay 2 / 0\ndisplay 3', { output: (t) => lines.push(t) }), OmegaRuntimeError);
  assert.deepEqual(lines, ['1']);
});

test('syntax errors are reported before anything runs', () => {
  const lines = [];
  assert.throws(() => run('display 1\ndisplay (', { output: (t) => lines.push(t) }), OmegaSyntaxError);
  assert.deepEqual(lines, []);
});

// ----- environment -----

test('Environment: define, has and get', () => {
  const env = new Environment();
  assert.equal(env.has('a'), false);
  env.define('a', 1);
  assert.equal(env.has('a'), true);
  assert.equal(env.hasOwn('a'), true);
  assert.equal(env.get('a'), 1);
});

test('Environment: lookups fall through to the parent', () => {
  const parent = new Environment();
  parent.define('a', 'outer');
  const child = new Environment(parent);
  assert.equal(child.has('a'), true);
  assert.equal(child.hasOwn('a'), false);
  assert.equal(child.get('a'), 'outer');
});

test('Environment: misuse is an internal error, not an OMEGA error', () => {
  const env = new Environment();
  assert.throws(() => env.get('nope'), /Internal error/);
  env.define('a', 1);
  assert.throws(() => env.define('a', 2), /Internal error/);
});

// ----- long operator chains -----

test('a very long sum runs without a stack overflow', () => {
  assert.deepEqual(output(`display 1${' + 1'.repeat(200000)}`), ['200001']);
});

test('a very long product and a long mixed chain give the right result', () => {
  assert.deepEqual(output(`display 1${' * 1'.repeat(100000)}`), ['1']);
  // 10 - 1 + 2 * 3 - 4 / 2 repeated: each group adds -1 + 6 - 2 = 3
  const groups = ' - 1 + 2 * 3 - 4 / 2'.repeat(10000);
  assert.deepEqual(output(`display 10${groups}`), ['30010']);
});

test('long chains inside parentheses and variables', () => {
  const chain = `x${' + x'.repeat(9999)}`;
  assert.deepEqual(output(`create x = 2\ndisplay (${chain}) / 4`), ['5000']);
});

test('operands of a chain are evaluated left to right: first error wins', () => {
  assertRuntimeError('display 1 + missing + 2 / 0', {
    message: /Variable 'missing' is not declared/,
    column: 13,
  });
  assertRuntimeError('display 1 + 2 / 0 + missing', { message: /Division by zero/, column: 15 });
});

test('a type error in the middle of a long chain points at its operator', () => {
  assertRuntimeError(`display 1${' + 1'.repeat(1000)} + "x"`, {
    message: /Operator '\+' requires two numbers but got number and string/,
    line: 1,
    column: 10 + 4 * 1000 + 1,
  });
});

// ----- overflow -----

const BIG = '1' + '0'.repeat(200); // 1e200, within range
const TINY = '0.' + '0'.repeat(199) + '1'; // 1e-200

test('error: multiplication overflow points at the operator', () => {
  assertRuntimeError(`create big = ${BIG}\ndisplay big * big`, {
    message: /^Result of '\*' is too large to represent$/,
    line: 2,
    column: 13,
  });
});

test('error: addition, subtraction and division overflow', () => {
  const max = '17976931348623157' + '0'.repeat(292); // largest double
  assertRuntimeError(`display ${max} + ${max}`, { message: /Result of '\+' is too large/ });
  assertRuntimeError(`display -${max} - ${max}`, { message: /Result of '-' is too large/ });
  assertRuntimeError(`display ${BIG} / ${TINY}`, { message: /Result of '\/' is too large/ });
});

test('numbers up to the largest double still work', () => {
  const max = '17976931348623157' + '0'.repeat(292);
  assert.deepEqual(output(`display ${max} - ${max}`), ['0']);
});

test('error: a number literal too large to represent is a syntax error', () => {
  assert.throws(() => output(`display ${'9'.repeat(400)}`), (err) => {
    assert.ok(err instanceof OmegaSyntaxError);
    assert.match(err.message, /Number is too large to represent/);
    return true;
  });
});

// ----- number display -----

test('large and small numbers are displayed as plain decimals', () => {
  assert.deepEqual(output('display 100000000000000000000000\ndisplay 0.0000001\ndisplay -0.00000015'), [
    '100000000000000000000000',
    '0.0000001',
    '-0.00000015',
  ]);
});

test('formatNumber: values JavaScript would show in exponent notation', () => {
  assert.equal(formatNumber(1e21), '1000000000000000000000');
  assert.equal(formatNumber(1.5e21), '1500000000000000000000');
  assert.equal(formatNumber(-1.25e22), '-12500000000000000000000');
  assert.equal(formatNumber(1e-7), '0.0000001');
  assert.equal(formatNumber(1.5e-7), '0.00000015');
  assert.equal(formatNumber(-1.234e-10), '-0.0000000001234');
  assert.equal(formatNumber(Number.MAX_VALUE), '17976931348623157' + '0'.repeat(292));
  assert.equal(formatNumber(Number.MIN_VALUE), '0.' + '0'.repeat(323) + '5');
});

test('formatNumber: ordinary values are unchanged', () => {
  for (const n of [0, 1, -1, 50, 3.5, 0.25, 0.000001, 123456789, 1e20, 0.1 + 0.2]) {
    assert.equal(formatNumber(n), String(n));
  }
  assert.equal(formatNumber(-0), '0');
});

test('displayed numbers read back as the same value', () => {
  for (const n of [1e21, 1.5e-7, 123e45, 9.87654321e-15, Number.MAX_VALUE, Number.MIN_VALUE]) {
    const text = formatNumber(n);
    assert.match(text, /^-?\d+(\.\d+)?$/);
    assert.deepEqual(output(`display ${text}`), [text]);
    assert.equal(Number(text), n);
  }
});

// ======================================================================
// Milestone 2
// ======================================================================

/** Lines of an OMEGA program, joined with newlines. */
const lines = (...source) => source.join('\n');

// ----- change -----

test('change gives an existing variable a new value', () => {
  assert.deepEqual(output(lines('create x = 1', 'change x = x + 41', 'display x')), ['42']);
});

test('change may switch the kind of value a variable holds', () => {
  assert.deepEqual(output(lines('create x = 1', 'change x = "one"', 'display x')), ['one']);
});

test('error: change on an undeclared variable', () => {
  assertRuntimeError('change total = 5', {
    message: /^Variable 'total' is not declared, so it cannot be changed\. Create it first with 'create total = …'$/,
    line: 1,
    column: 1,
  });
});

test('error: create on an existing variable suggests change', () => {
  assertRuntimeError(lines('create x = 1', 'create x = 2'), {
    message: /^Variable 'x' is already declared\. To give it a new value, use 'change x = …'$/,
    line: 2,
  });
});

// ----- when / otherwise -----

const grade = (score) =>
  output(
    lines(
      `create score = ${score}`,
      'when score >= 90',
      '  display "A"',
      'otherwise when score >= 70',
      '  display "B"',
      'otherwise when score >= 70', // never reached: first true branch wins
      '  display "unreachable"',
      'otherwise',
      '  display "C"',
      'end',
    ),
  );

test('when picks the first true branch, otherwise the final branch', () => {
  assert.deepEqual(grade(95), ['A']);
  assert.deepEqual(grade(75), ['B']);
  assert.deepEqual(grade(10), ['C']);
});

test('when without otherwise does nothing if no branch is true', () => {
  assert.deepEqual(output(lines('when 1 > 2', '  display "no"', 'end', 'display "after"')), ['after']);
});

test('error: a condition must be true or false', () => {
  assertRuntimeError(lines('create x = 1', 'when x', '  display x', 'end'), {
    message: /^The condition of 'when' must be true or false, but got a number$/,
    line: 2,
    column: 6,
  });
  assertRuntimeError(lines('when 1 > 2', 'otherwise when "yes"', 'end'), {
    message: /condition of 'when' must be true or false, but got a string/,
    line: 2,
    column: 16,
  });
});

// ----- repeat -----

test('repeat … times runs the block that many times', () => {
  assert.deepEqual(output(lines('repeat 3 times', '  display "hi"', 'end')), ['hi', 'hi', 'hi']);
});

test('repeat 0 times runs nothing; the count is evaluated once', () => {
  assert.deepEqual(output(lines('repeat 0 times', '  display "no"', 'end')), []);
  assert.deepEqual(
    output(lines('create n = 2', 'repeat n times', '  change n = n + 1', '  display n', 'end', 'display n')),
    ['3', '4', '4'],
  );
});

test('error: repeat … times needs a whole number of 0 or more', () => {
  assertRuntimeError(lines('repeat 2.5 times', 'end'), {
    message: /^'repeat … times' needs a whole number that is 0 or more, but got a number 2\.5$/,
    line: 1,
    column: 8,
  });
  assertRuntimeError(lines('repeat -1 times', 'end'), { message: /but got a number -1$/ });
  assertRuntimeError(lines('repeat "3" times', 'end'), { message: /but got a string$/ });
});

test('repeat while runs until the condition is false', () => {
  assert.deepEqual(
    output(lines('create n = 1', 'repeat while n < 100', '  change n = n * 3', 'end', 'display n')),
    ['243'],
  );
  assert.deepEqual(output(lines('repeat while false', '  display "never"', 'end')), []);
});

test('error: repeat while needs true or false', () => {
  assertRuntimeError(lines('repeat while 1', 'end'), {
    message: /^The condition of 'repeat while' must be true or false, but got a number$/,
    column: 14,
  });
});

test('nested loops', () => {
  const program = lines(
    'create row = 1',
    'repeat 3 times',
    '  create text = ""',
    '  repeat row times',
    '    change text = text & "*"',
    '  end',
    '  display text',
    '  change row = row + 1',
    'end',
  );
  assert.deepEqual(output(program), ['*', '**', '***']);
});

// ----- scopes -----

test('variables created in a block exist only inside it', () => {
  assertRuntimeError(lines('when true', '  create inside = 1', 'end', 'display inside'), {
    message: /Variable 'inside' is not declared/,
    line: 4,
  });
});

test('each run of a loop body is a fresh scope', () => {
  const program = lines('repeat 3 times', '  create square = 2 * 2', '  display square', 'end');
  assert.deepEqual(output(program), ['4', '4', '4']);
});

test('blocks can change variables from outside them', () => {
  const program = lines('create total = 0', 'repeat 4 times', '  change total = total + 5', 'end', 'display total');
  assert.deepEqual(output(program), ['20']);
});

test('error: a block cannot create a variable its function can already see', () => {
  assertRuntimeError(lines('create total = 0', 'repeat 2 times', '  create total = total + 1', 'end'), {
    message: /^Variable 'total' is already declared\. To give it a new value, use 'change total = …'$/,
    line: 3,
    column: 3,
  });
});

test('sibling blocks may create the same name', () => {
  const program = lines('when true', '  create x = 1', '  display x', 'end', 'when true', '  create x = 2', '  display x', 'end');
  assert.deepEqual(output(program), ['1', '2']);
});

// ----- booleans, comparisons, logic -----

test('true and false display as words', () => {
  assert.deepEqual(output('display true\ndisplay false\ndisplay 1 < 2'), ['true', 'false', 'true']);
});

test('comparison operators on numbers', () => {
  const results = output(
    lines('display 2 == 2', 'display 2 != 2', 'display 1 < 2', 'display 2 <= 2', 'display 3 > 4', 'display 3 >= 4'),
  );
  assert.deepEqual(results, ['true', 'false', 'true', 'true', 'false', 'false']);
});

test('== and != compare any values; different kinds are never equal', () => {
  const results = output(
    lines(
      'display "a" == "a"',
      'display "a" != "b"',
      'display true == true',
      'display 5 == "5"',
      'display 1 == true',
      'display 0.1 + 0.2 == 0.3',
    ),
  );
  assert.deepEqual(results, ['true', 'true', 'true', 'false', 'false', 'false']);
});

test('error: < and friends need numbers', () => {
  assertRuntimeError('display "a" < "b"', {
    message: /^Operator '<' requires two numbers but got string and string$/,
    column: 13,
  });
});

test('and, or, not', () => {
  const results = output(
    lines(
      'display true and false',
      'display true and true',
      'display false or true',
      'display false or false',
      'display not true',
      'display not (1 > 2) and 2 > 1',
    ),
  );
  assert.deepEqual(results, ['false', 'true', 'true', 'false', 'false', 'true']);
});

test('and / or only evaluate the right side when needed', () => {
  assert.deepEqual(output('display false and missing'), ['false']);
  assert.deepEqual(output('display true or 1 / 0 == 1'), ['true']);
  assert.deepEqual(output('display true or missing'), ['true']);
});

test('short-circuiting through a long mixed chain', () => {
  // false and … skips each right side; the final or decides the result.
  assert.deepEqual(output(`display false${' and missing'.repeat(1000)} or true`), ['true']);
  assert.deepEqual(output(`display true${' and true'.repeat(100000)}`), ['true']);
});

test('error: and / or / not need true or false', () => {
  assertRuntimeError('display 1 and true', {
    message: /^Operator 'and' needs true or false on both sides, but got a number$/,
    column: 11,
  });
  assertRuntimeError('display false or "x"', { message: /Operator 'or' needs true or false on both sides, but got a string/ });
  assertRuntimeError('display "x" or true', { message: /Operator 'or' needs true or false/, column: 13 });
  assertRuntimeError('display not 0', { message: /^Operator 'not' needs true or false, but got a number$/, column: 9 });
});

// ----- joining text -----

test('& joins text, turning numbers and booleans into text', () => {
  const results = output(
    lines(
      'create age = 36',
      'display "Age: " & age',
      'display 1 & 2',
      'display "pi is about " & 22 / 7',
      'display "big: " & 100000000000000000000000',
      'display "ready: " & true',
      'display "" & -0.5',
    ),
  );
  assert.deepEqual(results, ['Age: 36', '12', 'pi is about 3.142857142857143', 'big: 100000000000000000000000', 'ready: true', '-0.5']);
});

test('& binds looser than arithmetic, tighter than comparison', () => {
  assert.deepEqual(output('display "Total: " & 1 + 2'), ['Total: 3']);
  assert.deepEqual(output('display "a" & 1 == "a1"'), ['true']);
});

test("error: + with text suggests '&'", () => {
  assertRuntimeError('display "Age: " + 36', {
    message: /^Operator '\+' requires two numbers but got string and number\. To join text, use '&'$/,
    column: 17,
  });
});

// ----- functions -----

test('define, call and return', () => {
  const program = lines('define add(a, b)', '  return a + b', 'end', 'display add(2, 3)', 'display add(add(1, 1), 10)');
  assert.deepEqual(output(program), ['5', '12']);
});

test('a function without parameters, called as a statement', () => {
  const program = lines('define greet()', '  display "hello"', 'end', 'greet()', 'greet()');
  assert.deepEqual(output(program), ['hello', 'hello']);
});

test('a call statement ignores the returned value', () => {
  assert.deepEqual(output(lines('define five()', '  return 5', 'end', 'five()', 'display "ok"')), ['ok']);
});

test('return ends the function immediately, even inside loops', () => {
  const program = lines(
    'define firstOver(limit)',
    '  create n = 1',
    '  repeat while true',
    '    when n > limit',
    '      return n',
    '    end',
    '    change n = n * 2',
    '  end',
    'end',
    'display firstOver(100)',
  );
  assert.deepEqual(output(program), ['128']);
});

test('a bare return ends the function without a value', () => {
  const program = lines('define check(n)', '  when n < 0', '    display "negative"', '    return', '  end', '  display "ok"', 'end', 'check(-1)', 'check(1)');
  assert.deepEqual(output(program), ['negative', 'ok']);
});

test('error: using a function that returns nothing as a value', () => {
  assertRuntimeError(lines('define greet()', '  display "hi"', 'end', 'display greet()'), {
    message: /^Function 'greet' did not return a value$/,
    line: 4,
    column: 9,
  });
});

test('error: wrong number of arguments', () => {
  assertRuntimeError(lines('define add(a, b)', '  return a + b', 'end', 'display add(1)'), {
    message: /^Function 'add' expects 2 arguments but got 1$/,
    line: 4,
    column: 9,
  });
  assertRuntimeError(lines('define one(a)', '  return a', 'end', 'display one(1, 2)'), {
    message: /^Function 'one' expects 1 argument but got 2$/,
  });
});

test('error: calling something that is not a function, or not defined', () => {
  assertRuntimeError(lines('create x = 5', 'x()'), {
    message: /^'x' is a number, not a function, so it cannot be called$/,
    line: 2,
    column: 1,
  });
  assertRuntimeError('display nothing(1)', {
    message: /^Function 'nothing' is not defined\. Define it first with 'define nothing\(…\)'$/,
    column: 9,
  });
});

test('functions must be defined before they are called', () => {
  assertRuntimeError(lines('greet()', 'define greet()', 'end'), { message: /Function 'greet' is not defined/, line: 1 });
});

test('error: defining a name twice', () => {
  assertRuntimeError(lines('define f()', 'end', 'define f()', 'end'), {
    message: /^'f' is already declared, so a function cannot have that name$/,
    line: 3,
  });
  assertRuntimeError(lines('create f = 1', 'define f()', 'end'), { message: /'f' is already declared/ });
});

test('parameters and locals belong to the call; globals stay visible', () => {
  const program = lines(
    'create x = "global"',
    'create rate = 2',
    'define scale(x)',
    '  create result = x * rate',
    '  return result',
    'end',
    'display scale(21)',
    'display x',
  );
  assert.deepEqual(output(program), ['42', 'global']);
  assertRuntimeError(lines('define f()', '  create local = 1', '  return local', 'end', 'display f()', 'display local'), {
    message: /Variable 'local' is not declared/,
    line: 6,
  });
});

test('a function may create a local with the same name as a global', () => {
  const program = lines('create n = 1', 'define f()', '  create n = 99', '  return n', 'end', 'display f()', 'display n');
  assert.deepEqual(output(program), ['99', '1']);
});

test('a function can change a global variable', () => {
  const program = lines('create count = 0', 'define bump()', '  change count = count + 1', 'end', 'bump()', 'bump()', 'display count');
  assert.deepEqual(output(program), ['2']);
});

test('error: a parameter cannot be created again inside its function', () => {
  assertRuntimeError(lines('define f(a)', '  create a = 1', 'end', 'f(0)'), {
    message: /Variable 'a' is already declared/,
    line: 2,
  });
});

test('recursion', () => {
  const program = lines(
    'define factorial(n)',
    '  when n <= 1',
    '    return 1',
    '  end',
    '  return n * factorial(n - 1)',
    'end',
    'define fib(n)',
    '  when n < 2',
    '    return n',
    '  end',
    '  return fib(n - 1) + fib(n - 2)',
    'end',
    'display factorial(10)',
    'display fib(20)',
  );
  assert.deepEqual(output(program), ['3628800', '6765']);
});

test('simple recursion works up to the call limit on the main thread too', () => {
  const program = lines('define down(n)', '  when n == 0', '    return 0', '  end', '  return down(n - 1)', 'end');
  assert.deepEqual(output(`${program}\ndisplay down(${MAX_CALL_DEPTH - 1})`), ['0']);
});

test('error: endless recursion stops at the call limit with a trace', () => {
  const program = lines('define loop(n)', '  return loop(n + 1)', 'end', 'display loop(1)');
  assert.throws(
    () => output(program),
    (err) => {
      assert.ok(err instanceof OmegaRuntimeError);
      assert.match(err.message, /^Too many nested function calls \(more than 1000\)\. Does a function keep calling itself without stopping\?$/);
      assert.deepEqual([err.line, err.column], [2, 10]);
      assert.equal(err.trace.length, MAX_CALL_DEPTH);
      return true;
    },
  );
});

test('functions defined inside functions see the outer parameters (closures)', () => {
  const program = lines(
    'define outer(n)',
    '  define double()',
    '    return n * 2',
    '  end',
    '  return double() + 1',
    'end',
    'display outer(20)',
  );
  assert.deepEqual(output(program), ['41']);
});

test('functions are values: they can be stored, passed and displayed', () => {
  const program = lines(
    'define twice(f, x)',
    '  return f(f(x))',
    'end',
    'define inc(n)',
    '  return n + 1',
    'end',
    'create g = inc',
    'display twice(g, 5)',
    'display inc',
    'display inc == g',
  );
  assert.deepEqual(output(program), ['7', '<function inc>', 'true']);
});

test("error: joining a function suggests calling it", () => {
  assertRuntimeError(lines('define f()', '  return 1', 'end', 'display "x" & f'), {
    message: /^Operator '&' cannot join the function 'f'\. Did you mean to call it, 'f\(…\)'\?$/,
  });
});

// ----- call traces in error reports -----

test('runtime errors inside functions record each call, innermost first', () => {
  const program = lines(
    'define divide(a, b)',
    '  return a / b',
    'end',
    'define average(total, count)',
    '  return divide(total, count)',
    'end',
    'display average(10, 0)',
  );
  assert.throws(
    () => output(program),
    (err) => {
      assert.equal(err.message, 'Division by zero');
      assert.deepEqual([err.line, err.column], [2, 12]);
      assert.deepEqual(err.trace, [
        { name: 'divide', line: 5, column: 10 },
        { name: 'average', line: 7, column: 9 },
      ]);
      assert.equal(
        formatError(err, program, 'avg.omega'),
        [
          'RuntimeError: Division by zero',
          ' --> avg.omega:2:12',
          '  |',
          '2 |   return a / b',
          '  |            ^',
          "  = in 'divide', called from avg.omega:5:10",
          "  = in 'average', called from avg.omega:7:9",
        ].join('\n'),
      );
      return true;
    },
  );
});

test('formatError collapses repeated calls and limits the trace', () => {
  const err = new OmegaRuntimeError('Oops', 1, 1);
  err.trace = [
    ...Array.from({ length: 5 }, () => ({ name: 'loop', line: 2, column: 10 })),
    ...Array.from({ length: 12 }, (_, i) => ({ name: `f${i}`, line: 3 + i, column: 1 })),
  ];
  const text = formatError(err, 'x', 'x.omega').split('\n');
  assert.equal(text[5], "  = in 'loop', called from x.omega:2:10 (5 times)");
  assert.equal(text.length, 5 + 10 + 1);
  assert.equal(text[text.length - 1], '  = … and 3 more calls');
});

test('errors at the top level have no trace', () => {
  assert.throws(() => output('display 1 / 0'), (err) => err.trace.length === 0);
});

// ----- comments -----

test('comments are ignored', () => {
  const program = lines('// Work out the total', 'create total = 10 * 3 // price times quantity', 'display total // show it');
  assert.deepEqual(output(program), ['30']);
});

// ----- tick -----

test('the tick option is called on loop iterations and function calls', () => {
  let ticks = 0;
  run(lines('define f()', 'end', 'repeat 3 times', '  f()', 'end', 'create n = 0', 'repeat while n < 2', '  change n = n + 1', 'end'), {
    output() {},
    tick: () => {
      ticks += 1;
    },
  });
  assert.equal(ticks, 3 + 3 + 2);
});

// ----- environment -----

test('Environment: assign updates the variable where it was declared', () => {
  const globals = new Environment();
  globals.define('x', 1);
  const block = new Environment(globals);
  block.assign('x', 2);
  assert.equal(globals.get('x'), 2);
  assert.equal(block.hasOwn('x'), false);
  assert.throws(() => block.assign('nope', 1), /Internal error/);
});

test('Environment: hasInFunction stops at the nearest function scope', () => {
  const globals = new Environment();
  globals.define('g', 1);
  const block = new Environment(globals);
  const call = new Environment(block, { functionScope: true });
  const inner = new Environment(call);
  assert.equal(globals.isFunctionScope, true);
  assert.equal(block.isFunctionScope, false);
  assert.equal(block.hasInFunction('g'), true);
  assert.equal(inner.hasInFunction('g'), false);
  assert.equal(inner.has('g'), true);
  call.define('p', 1);
  assert.equal(inner.hasInFunction('p'), true);
});
