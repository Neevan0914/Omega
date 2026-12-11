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

/**
 * Raised by the interpreter when a valid program fails while running.
 *
 * `trace` lists the function calls the error passed through, innermost
 * first: { name, line, column } of each call site. Empty at top level.
 */
class OmegaRuntimeError extends OmegaError {
  constructor(message, line, column) {
    super('RuntimeError', message, line, column);
    this.name = 'OmegaRuntimeError';
    this.trace = [];
  }
}

/** At most this many call-trace lines are shown under an error report. */
const MAX_TRACE_LINES = 10;

/**
 * Approximate number of terminal cells a character occupies: 0 for
 * combining marks and invisible format characters, 2 for wide characters
 * (CJK and emoji), 1 otherwise. This covers the common ranges of Unicode's
 * East Asian Width property; it is only used to place the caret.
 */
function displayWidth(ch) {
  if (/[\p{Mn}\p{Me}\p{Cf}]/u.test(ch)) return 0;
  const cp = ch.codePointAt(0);
  const wide =
    (cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo
    (cp >= 0x2e80 && cp <= 0x303e) || // CJK radicals, punctuation
    (cp >= 0x3041 && cp <= 0x33ff) || // Kana, CJK symbols
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Extension A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified Ideographs
    (cp >= 0xa000 && cp <= 0xa4cf) || // Yi
    (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK compatibility ideographs
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK compatibility forms
    (cp >= 0xff00 && cp <= 0xff60) || // Fullwidth forms
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1f64f) || // Emoji: symbols, emoticons
    (cp >= 0x1f680 && cp <= 0x1f6ff) || // Emoji: transport, map
    (cp >= 0x1f900 && cp <= 0x1faff) || // Emoji: supplemental
    (cp >= 0x20000 && cp <= 0x3fffd); // CJK Extensions B and later
  return wide ? 2 : 1;
}

/**
 * Whitespace that puts the caret under `column` (1-based, counted in
 * characters) of `line`. Tabs are copied so the caret lines up whatever
 * the terminal's tab width.
 */
function caretPadding(line, column) {
  let padding = '';
  let current = 1;
  for (const ch of line) {
    if (current >= column) break;
    padding += ch === '\t' ? '\t' : ' '.repeat(displayWidth(ch));
    current += 1;
  }
  return padding;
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
 * A runtime error inside a function adds one line per call it passed
 * through, innermost first:
 *
 *      = in 'divide', called from program.omega:7:9
 *
 * @param {OmegaError} error
 * @param {string} source     The full program text.
 * @param {string} [filename] Shown in the location line, if given.
 * @returns {string}
 */
function formatError(error, source, filename) {
  const header = `${error.kind}: ${error.message}`;
  const where = `${filename ? filename + ':' : 'line '}${error.line}:${error.column}`;

  // A leading byte order mark is not part of the program (the lexer skips it).
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  const sourceLine = lines[error.line - 1];
  const trace = error.trace || [];
  const location = (line, column) => `${filename ? filename + ':' : 'line '}${line}:${column}`;
  const traceLines = (gutter) => {
    // Collapse runs of the same call (typical of a function calling itself).
    const groups = [];
    for (const call of trace) {
      const last = groups[groups.length - 1];
      const same =
        last && last.name === call.name && last.line === call.line && last.column === call.column;
      if (same) last.count += 1;
      else groups.push({ ...call, count: 1 });
    }
    const shown = groups.slice(0, MAX_TRACE_LINES).map((call) => {
      const repeated = call.count > 1 ? ` (${call.count} times)` : '';
      return `${gutter} = in '${call.name}', called from ${location(call.line, call.column)}${repeated}`;
    });
    if (groups.length > MAX_TRACE_LINES) {
      const hidden = groups.slice(MAX_TRACE_LINES).reduce((sum, call) => sum + call.count, 0);
      shown.push(`${gutter} = … and ${hidden} more calls`);
    }
    return shown;
  };

  if (sourceLine === undefined) {
    return [header, `  --> ${where}`, ...traceLines(' ')].join('\n');
  }

  const lineLabel = String(error.line);
  const gutter = ' '.repeat(lineLabel.length);
  const caretPad = caretPadding(sourceLine, error.column);

  return [
    header,
    `${gutter}--> ${where}`,
    `${gutter} |`,
    `${lineLabel} | ${sourceLine}`,
    `${gutter} | ${caretPad}^`,
    ...traceLines(gutter),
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
