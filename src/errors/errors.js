'use strict';

/**
 * Error types raised while processing an OMEGA program.
 *
 * Every OMEGA error carries the 1-based line and column where the problem
 * was found, so the CLI (or any other host) can point the user at it.
 */

class OmegaError extends Error {
  /**
   * @param {string} kind     Human-readable category, e.g. "SyntaxError".
   * @param {string} message  Description of the problem.
   * @param {number} line     1-based line number.
   * @param {number} column   1-based column number.
   */
  constructor(kind, message, line, column) {
    super(message);
    this.name = 'OmegaError';
    this.kind = kind;
    this.line = line;
    this.column = column;
  }
}

/** Raised by the lexer and parser when source text is not valid OMEGA. */
class OmegaSyntaxError extends OmegaError {
  constructor(message, line, column) {
    super('SyntaxError', message, line, column);
    this.name = 'OmegaSyntaxError';
  }
}

/**
 * Raised when any keyword appears where a variable name is expected:
 * the name after `create`, or a value in an expression, e.g.
 * `create display = 1` or `display create`.
 */
class OmegaKeywordNameError extends OmegaSyntaxError {
  /**
   * @param {string} keyword  The keyword as written.
   * @param {number} line
   * @param {number} column
   * @param {string} [description]  How to describe the word; "keyword" by default.
   */
  constructor(keyword, line, column, description = 'keyword') {
    super(`'${keyword}' is a ${description} and cannot be used as a variable name`, line, column);
    this.name = 'OmegaKeywordNameError';
    this.keyword = keyword;
  }
}

/**
 * The OmegaKeywordNameError raised for a reserved keyword (one kept for a
 * future feature), e.g. `create when = 1` or `display repeat`.
 */
class OmegaReservedKeywordError extends OmegaKeywordNameError {
  /**
   * @param {string} keyword  The reserved word as written.
   */
  constructor(keyword, line, column) {
    super(keyword, line, column, 'reserved keyword');
    this.name = 'OmegaReservedKeywordError';
  }
}

/**
 * Raised when a program uses a language feature that OMEGA recognises but
 * does not implement yet, e.g. a statement starting with `when`.
 * Reported before the program runs, like a syntax error, but with its own
 * kind so users can tell "not valid" apart from "not available yet".
 */
class OmegaNotImplementedError extends OmegaError {
  /**
   * @param {string} keyword  The keyword that introduces the feature.
   * @param {string} feature  Plural feature name, e.g. "conditional statements".
   */
  constructor(keyword, feature, line, column) {
    super(
      'NotImplementedError',
      `'${keyword}' is recognized, but ${feature} are not implemented yet`,
      line,
      column,
    );
    this.name = 'OmegaNotImplementedError';
    this.keyword = keyword;
    this.feature = feature;
  }
}

/** Raised by the interpreter when a valid program fails while running. */
class OmegaRuntimeError extends OmegaError {
  constructor(message, line, column) {
    super('RuntimeError', message, line, column);
    this.name = 'OmegaRuntimeError';
  }
}

/**
 * Render an OmegaError as a multi-line report that shows the location and
 * the offending source line with a caret under the error column:
 *
 *   SyntaxError: Unexpected character '@'
 *     --> program.omega:3:14
 *      |
 *    3 | create x = 5 @ 2
 *      |              ^
 *
 * @param {OmegaError} error
 * @param {string} source     The full program text.
 * @param {string} [filename] Shown in the location line, if given.
 * @returns {string}
 */
function formatError(error, source, filename) {
  const header = `${error.kind}: ${error.message}`;
  const where = `${filename ? filename + ':' : 'line '}${error.line}:${error.column}`;

  const lines = source.split(/\r?\n/);
  const sourceLine = lines[error.line - 1];
  if (sourceLine === undefined) {
    return `${header}\n  --> ${where}`;
  }

  const lineLabel = String(error.line);
  const gutter = ' '.repeat(lineLabel.length);
  // Keep tabs from the source line so the caret lines up in any terminal.
  const caretPad = sourceLine.slice(0, Math.max(0, error.column - 1)).replace(/[^\t]/g, ' ');

  return [
    header,
    `${gutter}--> ${where}`,
    `${gutter} |`,
    `${lineLabel} | ${sourceLine}`,
    `${gutter} | ${caretPad}^`,
  ].join('\n');
}

module.exports = {
  OmegaError,
  OmegaSyntaxError,
  OmegaKeywordNameError,
  OmegaReservedKeywordError,
  OmegaNotImplementedError,
  OmegaRuntimeError,
  formatError,
};
