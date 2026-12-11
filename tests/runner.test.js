'use strict';

/**
 * ProgramRunner: runs OMEGA programs in a worker thread. Used by the
 * command line and the desktop app.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const { ProgramRunner, runProgram } = require('../src/runner/program-runner');
const { MAX_CALL_DEPTH } = require('../src/interpreter/interpreter');

const FIXTURES = path.join(__dirname, 'fixtures');

/** Start a run and resolve with { lines, result } when it finishes. */
function start(runner, source, fileName = 'test.omega') {
  return new Promise((resolve) => {
    const lines = [];
    runner.start(source, fileName, {
      onOutput: (batch) => lines.push(...batch),
      onFinish: (result) => resolve({ lines, result }),
    });
  });
}

test('runs a program and collects its output', async () => {
  const runner = new ProgramRunner();
  const { lines, result } = await start(
    runner,
    'create name = "OMEGA"\ncreate number = 10\ndisplay name\ndisplay number * 5',
  );
  assert.deepEqual(lines, ['OMEGA', '50']);
  assert.equal(result.status, 'ok');
  assert.equal(typeof result.durationMs, 'number');
  assert.equal(runner.running, false);
});

test('runProgram() runs one program to completion', async () => {
  const lines = [];
  const result = await runProgram('repeat 3 times\n  display "hi"\nend', 'x.omega', (batch) => lines.push(...batch));
  assert.equal(result.status, 'ok');
  assert.deepEqual(lines, ['hi', 'hi', 'hi']);
});

test('many output lines arrive complete and in order', async () => {
  const runner = new ProgramRunner();
  const source = 'create i = 0\nrepeat 5000 times\n  display i\n  change i = i + 1\nend';
  const { lines, result } = await start(runner, source);
  assert.equal(result.status, 'ok');
  assert.deepEqual(lines, Array.from({ length: 5000 }, (_, i) => String(i)));
});

test('OMEGA errors come back with position and formatted report', async () => {
  const runner = new ProgramRunner();
  const { lines, result } = await start(runner, 'display 1\ndisplay 2 / 0', 'calc.omega');
  assert.deepEqual(lines, ['1']);
  assert.equal(result.status, 'error');
  assert.equal(result.error.kind, 'RuntimeError');
  assert.equal(result.error.message, 'Division by zero');
  assert.equal(result.error.line, 2);
  assert.equal(result.error.column, 11);
  assert.match(result.error.report, /^RuntimeError: Division by zero\n --> calc\.omega:2:11\n/);
});

test('error reports include the call trace', async () => {
  const runner = new ProgramRunner();
  const source = 'define half(n)\n  return n / 0\nend\ndisplay half(4)';
  const { result } = await start(runner, source, 'trace.omega');
  assert.match(result.error.report, /\n  = in 'half', called from trace\.omega:4:9$/);
});

test('syntax errors are reported too', async () => {
  const { result } = await start(new ProgramRunner(), 'display (1 +');
  assert.equal(result.error.kind, 'SyntaxError');
});

test('stop() ends an OMEGA program that never finishes', async () => {
  const runner = new ProgramRunner();
  let stopped = false;
  const finished = new Promise((resolve) => {
    runner.start('display "started"\nrepeat while true\nend', 'loop.omega', {
      onOutput: (lines) => {
        assert.deepEqual(lines, ['started']);
        if (!stopped) {
          stopped = true;
          setTimeout(() => runner.stop(), 50);
        }
      },
      onFinish: resolve,
    });
  });
  const result = await finished;
  assert.equal(result.status, 'stopped');
  assert.equal(runner.running, false);
});

test('starting a new run stops the previous one', async () => {
  const runner = new ProgramRunner();
  const first = new Promise((resolve) => {
    runner.start('repeat while true\nend', 'a.omega', { onOutput() {}, onFinish: resolve });
  });
  const second = start(runner, 'display "second"');
  assert.equal((await first).status, 'stopped');
  const { lines, result } = await second;
  assert.deepEqual(lines, ['second']);
  assert.equal(result.status, 'ok');
});

test('deep recursion reaches the OMEGA call limit, not the JavaScript stack limit', async () => {
  // Each call sits inside several nested blocks and brackets, which uses
  // far more JavaScript stack per call than a simple function.
  let body = 'return 1 + (2 * (f(n - 1) - 2)) / 2';
  for (let i = 0; i < 6; i += 1) body = `when true\n${body}\nend`;
  const program = `define f(n)\nwhen n == 0\nreturn 0\nend\n${body}\nend\n`;

  let { lines, result } = await start(new ProgramRunner(), `${program}display f(${MAX_CALL_DEPTH - 1})`);
  assert.equal(result.status, 'ok', result.error && result.error.message);
  assert.deepEqual(lines, [String(-(MAX_CALL_DEPTH - 1))]);

  ({ result } = await start(new ProgramRunner(), `${program}display f(${MAX_CALL_DEPTH})`));
  assert.equal(result.status, 'error');
  assert.match(result.error.message, /^Too many nested function calls \(more than 1000\)/);
});

test('a worker crash is reported, not thrown', async () => {
  const runner = new ProgramRunner({ workerPath: path.join(FIXTURES, 'throwing-worker.js') });
  const { result } = await start(runner, '');
  assert.equal(result.status, 'crashed');
  assert.match(result.message, /fixture failure/);
});

test('stop() also ends a worker that is not running OMEGA code', async () => {
  const runner = new ProgramRunner({ workerPath: path.join(FIXTURES, 'forever-worker.js') });
  const result = await new Promise((resolve) => {
    runner.start('', 'x.omega', { onOutput: () => runner.stop(), onFinish: resolve });
  });
  assert.equal(result.status, 'stopped');
});

test('stop() with nothing running does nothing', () => {
  const runner = new ProgramRunner();
  assert.doesNotThrow(() => runner.stop());
  assert.equal(runner.running, false);
});
