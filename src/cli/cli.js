'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { run, OmegaError, formatError } = require('../omega');
const { version } = require('../../package.json');

/** Process exit codes used by the CLI. */
const ExitCode = Object.freeze({
  OK: 0,
  PROGRAM_ERROR: 1, // syntax or runtime error in the OMEGA program
  USAGE_ERROR: 2, // bad arguments, missing file, wrong extension
});

const SOURCE_EXTENSION = '.omega';

const USAGE = `Usage: node src/index.js <file${SOURCE_EXTENSION}>

Runs an OMEGA program.

Options:
  -h, --help     Show this help
  -v, --version  Show the OMEGA version`;

/**
 * Command-line entry point. Kept free of process.exit() and global
 * process.stdout so it can be tested directly.
 *
 * @param {string[]} args  Command-line arguments (without `node` and script).
 * @param {object} io
 * @param {(text: string) => void} io.stdout  Writes one line to standard output.
 * @param {(text: string) => void} io.stderr  Writes one line to standard error.
 * @returns {number} exit code
 */
function main(args, io) {
  if (args.length === 0) {
    io.stderr(USAGE);
    return ExitCode.USAGE_ERROR;
  }

  if (args[0] === '-h' || args[0] === '--help') {
    io.stdout(USAGE);
    return ExitCode.OK;
  }

  if (args[0] === '-v' || args[0] === '--version') {
    io.stdout(`OMEGA ${version}`);
    return ExitCode.OK;
  }

  if (args.length > 1) {
    io.stderr(`Error: expected exactly one source file, got ${args.length} arguments\n\n${USAGE}`);
    return ExitCode.USAGE_ERROR;
  }

  const filePath = args[0];

  if (path.extname(filePath) !== SOURCE_EXTENSION) {
    io.stderr(`Error: OMEGA source files must end in '${SOURCE_EXTENSION}': ${filePath}`);
    return ExitCode.USAGE_ERROR;
  }

  let source;
  try {
    source = fs.readFileSync(filePath, 'utf8');
  } catch (err) {
    const reason = err.code === 'ENOENT' ? 'file not found' : err.message;
    io.stderr(`Error: cannot read '${filePath}': ${reason}`);
    return ExitCode.USAGE_ERROR;
  }

  try {
    run(source, { output: io.stdout });
  } catch (err) {
    if (err instanceof OmegaError) {
      io.stderr(formatError(err, source, filePath));
      return ExitCode.PROGRAM_ERROR;
    }
    throw err; // a bug in OMEGA itself: let it surface with a stack trace
  }

  return ExitCode.OK;
}

module.exports = { main, ExitCode };
