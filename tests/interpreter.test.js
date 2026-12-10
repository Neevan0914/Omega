'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { run, OmegaRuntimeError, OmegaSyntaxError } = require('../src/omega');
const { Environment } = require('../src/runtime/environment');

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
