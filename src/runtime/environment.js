'use strict';

/**
 * Variable storage for a running OMEGA program.
 *
 * An Environment maps names to values and has an optional parent; lookups
 * that miss fall through to the parent. Scopes form a chain:
 *
 *   global scope            (function scope: the top level)
 *   └── function call scope (function scope: parameters and locals)
 *       └── block scope     (one per run of a when / repeat body)
 *
 * A "function scope" (the global scope or a function call) is a boundary
 * for `create`: a name may be created only once between the current scope
 * and the nearest function scope, so a block cannot accidentally create a
 * second variable with the same name as one it can already see.
 *
 * The Environment knows nothing about source positions: it returns
 * plain success/failure, and the interpreter turns that into an
 * OmegaRuntimeError at the right line/column.
 */
class Environment {
  /**
   * @param {Environment|null} [parent]
   * @param {object} [options]
   * @param {boolean} [options.functionScope]  True for a function call's
   *   scope. The global scope (no parent) is always a function scope.
   */
  constructor(parent = null, options = {}) {
    this.parent = parent;
    this.values = new Map();
    this.isFunctionScope = parent === null || Boolean(options.functionScope);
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
   * True if `name` is declared in this scope or an enclosing block of the
   * same function (up to and including the nearest function scope).
   */
  hasInFunction(name) {
    for (let env = this; env !== null; env = env.parent) {
      if (env.values.has(name)) return true;
      if (env.isFunctionScope) return false;
    }
    return false;
  }

  /**
   * Declare a new variable in this environment.
   * The caller must check hasInFunction() first; redeclaring is a caller bug.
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

  /**
   * Give an existing variable a new value, in whichever environment of
   * the chain declares it. The caller must check has() first.
   */
  assign(name, value) {
    for (let env = this; env !== null; env = env.parent) {
      if (env.values.has(name)) {
        env.values.set(name, value);
        return;
      }
    }
    throw new Error(`Internal error: variable '${name}' is not defined`);
  }
}

module.exports = { Environment };
