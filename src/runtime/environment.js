'use strict';

/**
 * Variable storage for a running OMEGA program.
 *
 * An Environment maps variable names to values. It can have a parent
 * environment; lookups that miss fall through to the parent. Milestone 1
 * only uses a single global environment, but keeping the parent link here
 * means later scopes (functions, blocks) won't need a rewrite.
 *
 * The Environment knows nothing about source positions: it returns
 * plain success/failure, and the interpreter turns that into an
 * OmegaRuntimeError at the right line/column.
 */
class Environment {
  /** @param {Environment|null} [parent] */
  constructor(parent = null) {
    this.parent = parent;
    this.values = new Map();
  }

  /** True if `name` is declared in this environment (not its parents). */
  hasOwn(name) {
    return this.values.has(name);
  }

  /** True if `name` is declared here or in any parent environment. */
  has(name) {
    return this.values.has(name) || (this.parent !== null && this.parent.has(name));
  }

  /**
   * Declare a new variable in this environment.
   * The caller must check hasOwn() first; redeclaring is a caller bug.
   */
  define(name, value) {
    if (this.values.has(name)) {
      throw new Error(`Internal error: variable '${name}' is already defined`);
    }
    this.values.set(name, value);
  }

  /**
   * Read a variable, searching parent environments.
   * The caller must check has() first.
   */
  get(name) {
    if (this.values.has(name)) return this.values.get(name);
    if (this.parent !== null) return this.parent.get(name);
    throw new Error(`Internal error: variable '${name}' is not defined`);
  }
}

module.exports = { Environment };
