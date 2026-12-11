'use strict';

/**
 * OMEGA public API: the full execution pipeline in one place.
 *
 *   source ──► Lexer ──► tokens ──► Parser ──► AST ──► Interpreter
 *
 * Hosts (the CLI, tests, future tools such as a REPL) use these functions
 * instead of wiring the stages together themselves.
 */

const { tokenize } = require('./lexer/lexer');
const { parse } = require('./parser/parser');
const { Interpreter } = require('./interpreter/interpreter');
const errors = require('./errors/errors');

/**
 * Lex and parse source text into a Program AST without running it.
 * @param {string} source
 * @returns {object} Program node
 * @throws {errors.OmegaSyntaxError|errors.OmegaNotImplementedError}
 */
function parseSource(source) {
  // deferErrors: lexical errors surface when the parser reaches them, so
  // the first problem in source order is the one reported.
  return parse(tokenize(source, { deferErrors: true }));
}

/**
 * Run an OMEGA program.
 * @param {string} source
 * @param {object} [options]
 * @param {(text: string) => void} [options.output]  Receives each displayed line.
 * @param {() => void} [options.tick]  Called regularly while the program runs
 *   (every loop iteration and function call).
 * @throws {errors.OmegaSyntaxError|errors.OmegaNotImplementedError|errors.OmegaRuntimeError}
 */
function run(source, options = {}) {
  const program = parseSource(source);
  new Interpreter(options).run(program);
}

module.exports = {
  parseSource,
  run,
  ...errors,
};
