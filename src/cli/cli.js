'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { runProgram } = require('../runner/program-runner');
const { version } = require('../../package.json');

/** Process exit codes used by the CLI. */
const ExitCode = Object.freeze({
  OK: 0,
  PROGRAM_ERROR: 1, // syntax, not-implemented or runtime error in the OMEGA program
  USAGE_ERROR: 2, // bad arguments, missing file, wrong extension
  INTERNAL_ERROR: 70, // a bug in OMEGA itself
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
 * The program runs in a worker thread with a large stack (see
 * ProgramRunner), so deep recursion behaves the same as in the desktop app.
 *
 * @param {string[]} args  Command-line arguments (without `node` and script).
 * @param {object} io
 * @param {(text: string) => void} io.stdout  Writes one line to standard output.
 * @param {(text: string) => void} io.stderr  Writes one line to standard error.
 * @returns {Promise<number>} exit code
 */
async function main(args, io) {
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

  const result = await runProgram(source, filePath, (lines) => {
    for (const line of lines) io.stdout(line);
  });

  switch (result.status) {
    case 'ok':
      return ExitCode.OK;
    case 'error':
      io.stderr(result.error.report);
      return ExitCode.PROGRAM_ERROR;
    default:
      // A bug in OMEGA itself, not in the user's program.
      io.stderr(`Internal error in OMEGA:\n${result.message}`);
      return ExitCode.INTERNAL_ERROR;
  }
}

/** True for a command-line option such as `-h` or `--version`. */
function isOption(arg) {
  return arg.length > 1 && arg.startsWith('-');
}

module.exports = { main, ExitCode };
