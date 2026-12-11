'use strict';

/**
 * Runs one OMEGA program in a worker thread (started by ProgramRunner).
 * The worker has a large stack, so deep recursion reaches OMEGA's own
 * call limit instead of the JavaScript stack limit, and the host (CLI or
 * desktop window) stays responsive and can stop the program at any time.
 *
 * Messages posted to the parent:
 *   { type: 'output', lines: string[] }     displayed lines, in batches
 *   { type: 'done' }                        program finished normally
 *   { type: 'error', error: {...} }         OMEGA syntax/runtime error
 *   { type: 'internal-error', message }     bug in OMEGA itself
 */

const { parentPort, workerData } = require('node:worker_threads');
const { run, OmegaError, formatError } = require('../omega');

// Send output in batches: often enough to look live, rarely enough not to
// flood the UI with one message per line.
const BATCH_LINES = 200;
const BATCH_MS = 50;

let pending = [];
let lastFlush = Date.now();

function flush() {
  if (pending.length > 0) {
    parentPort.postMessage({ type: 'output', lines: pending });
    pending = [];
  }
  lastFlush = Date.now();
}

function output(line) {
  pending.push(line);
  if (pending.length >= BATCH_LINES || Date.now() - lastFlush >= BATCH_MS) flush();
}

// Runs while the program loops or calls functions, so output waiting in
// `pending` is still sent if the program then runs for a long time (or
// forever) without displaying anything else.
function tick() {
  if (pending.length > 0 && Date.now() - lastFlush >= BATCH_MS) flush();
}

const { source, fileName } = workerData;

try {
  run(source, { output, tick });
  flush();
  parentPort.postMessage({ type: 'done' });
} catch (err) {
  flush();
  if (err instanceof OmegaError) {
    parentPort.postMessage({
      type: 'error',
      error: {
        kind: err.kind,
        message: err.message,
        line: err.line,
        column: err.column,
        report: formatError(err, source, fileName),
      },
    });
  } else {
    parentPort.postMessage({ type: 'internal-error', message: (err && err.stack) || String(err) });
  }
}
