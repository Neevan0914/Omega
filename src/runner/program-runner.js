'use strict';

const path = require('node:path');
const { Worker } = require('node:worker_threads');

const DEFAULT_WORKER = path.join(__dirname, 'worker.js');

/**
 * Stack size for the program's thread. Each OMEGA function call uses a
 * few dozen JavaScript stack frames (more when its body has nested
 * blocks), so the default ~1 MB stack would run out long before
 * MAX_CALL_DEPTH. Stack memory is only used as it grows.
 */
const DEFAULT_STACK_MB = 64;

/**
 * Runs OMEGA programs one at a time, each in its own worker thread.
 *
 * Starting a new run stops the previous one. Every run ends with exactly
 * one call to `onFinish(result)`, where result.status is:
 *   'ok'       the program finished
 *   'error'    an OMEGA error; result.error has kind, message, line,
 *              column and a formatted `report`
 *   'stopped'  stop() was called (or a newer run replaced it)
 *   'crashed'  an internal failure; result.message explains it
 * and result.durationMs is the run time.
 *
 * Used by both the command line (src/cli) and the desktop app; it has no
 * Electron dependency.
 */
class ProgramRunner {
  /**
   * @param {object} [options]
   * @param {string} [options.workerPath]   Script to run in the worker.
   * @param {number} [options.memoryLimitMb] Heap limit for one program.
   * @param {number} [options.stackSizeMb]   Stack size of the program's thread.
   */
  constructor(options = {}) {
    this.workerPath = options.workerPath || DEFAULT_WORKER;
    this.memoryLimitMb = options.memoryLimitMb || 512;
    this.stackSizeMb = options.stackSizeMb || DEFAULT_STACK_MB;
    this.current = null;
  }

  get running() {
    return this.current !== null;
  }

  /**
   * @param {string} source
   * @param {string} fileName  Shown in error reports.
   * @param {object} handlers
   * @param {(lines: string[]) => void} handlers.onOutput
   * @param {(result: object) => void} handlers.onFinish
   */
  start(source, fileName, handlers) {
    this.stop();

    const worker = new Worker(this.workerPath, {
      workerData: { source, fileName },
      resourceLimits: { maxOldGenerationSizeMb: this.memoryLimitMb, stackSizeMb: this.stackSizeMb },
      stdout: true, // keep stray worker console output out of the app's terminal
      stderr: true,
    });
    const job = { worker, startedAt: Date.now(), finished: false, finish: null };
    this.current = job;

    job.finish = (result) => {
      if (job.finished) return;
      job.finished = true;
      if (this.current === job) this.current = null;
      worker.terminate();
      handlers.onFinish({ ...result, durationMs: Date.now() - job.startedAt });
    };

    worker.on('message', (message) => {
      if (job.finished) return;
      switch (message.type) {
        case 'output':
          handlers.onOutput(message.lines);
          break;
        case 'done':
          job.finish({ status: 'ok' });
          break;
        case 'error':
          job.finish({ status: 'error', error: message.error });
          break;
        case 'internal-error':
          job.finish({ status: 'crashed', message: message.message });
          break;
        default:
          job.finish({ status: 'crashed', message: `Unknown runner message '${message.type}'` });
      }
    });

    worker.on('error', (err) => {
      const message =
        err && err.code === 'ERR_WORKER_OUT_OF_MEMORY'
          ? `The program ran out of memory (limit ${this.memoryLimitMb} MB)`
          : (err && err.stack) || String(err);
      job.finish({ status: 'crashed', message });
    });

    worker.on('exit', () => {
      job.finish({ status: 'crashed', message: 'The program runner stopped unexpectedly' });
    });
  }

  /** Stop the running program, if any. */
  stop() {
    if (this.current) this.current.finish({ status: 'stopped' });
  }
}

/**
 * Run one program to completion. Resolves with the onFinish result.
 * @param {string} source
 * @param {string} fileName
 * @param {(lines: string[]) => void} onOutput
 * @param {object} [options]  ProgramRunner options.
 */
function runProgram(source, fileName, onOutput, options) {
  const runner = new ProgramRunner(options);
  return new Promise((resolve) => {
    runner.start(source, fileName, { onOutput, onFinish: resolve });
  });
}

module.exports = { ProgramRunner, runProgram };
