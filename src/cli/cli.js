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
  // Anything starting with '-' is an option, wherever it appears.
  const options = args.filter(isOption);
  const files = args.filter((arg) => !isOption(arg));

  if (options.some((option) => option === '-h' || option === '--help')) {
    io.stdout(USAGE);
    return ExitCode.OK;
  }

  if (options.some((option) => option === '-v' || option === '--version')) {
    io.stdout(`OMEGA ${version}`);
    return ExitCode.OK;
  }

  if (options.length > 0) {
    io.stderr(`Error: unknown option '${options[0]}'\n\n${USAGE}`);
    return ExitCode.USAGE_ERROR;
  }

  if (files.length === 0) {
    io.stderr(USAGE);
    return ExitCode.USAGE_ERROR;
  }

  if (files.length > 1) {
    io.stderr(`Error: expected exactly one source file, got ${files.length}\n\n${USAGE}`);
    return ExitCode.USAGE_ERROR;
  }

  const filePath = files[0];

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

/** True for a command-line option such as `-h` or `--version`. */
function isOption(arg) {
  return arg.length > 1 && arg.startsWith('-');
}

module.exports = { main, ExitCode };
