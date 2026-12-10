'use strict';

const { NodeType: N } = require('../ast/nodes');
const { Environment } = require('../runtime/environment');
const { OmegaRuntimeError } = require('../errors/errors');

/**
 * Tree-walking interpreter: executes a Program AST.
 *
 * OMEGA values map directly onto JavaScript values:
 *   number → JS number
 *   string → JS string
 *
 * The interpreter never builds or evaluates JavaScript source code; it
 * walks the AST and does each operation itself.
 */
class Interpreter {
  /**
   * @param {object} [options]
   * @param {(text: string) => void} [options.output]
   *        Receives each line printed by `display`. Defaults to stdout.
   * @param {Environment} [options.environment]
   *        Global variable storage. A fresh one is created by default.
   */
  constructor(options = {}) {
    this.output = options.output || ((text) => process.stdout.write(text + '\n'));
    this.globals = options.environment || new Environment();
  }

  /** Run every statement of a Program node in order. */
  run(program) {
    for (const statement of program.body) {
      this.execute(statement, this.globals);
    }
  }

  // ----- statements -----

  execute(node, env) {
    switch (node.type) {
      case N.VariableDeclaration:
        return this.executeVariableDeclaration(node, env);
      case N.DisplayStatement:
        return this.executeDisplay(node, env);
      default:
        throw new Error(`Internal error: unknown statement type '${node.type}'`);
    }
  }

  executeVariableDeclaration(node, env) {
    if (env.hasOwn(node.name)) {
      throw new OmegaRuntimeError(
        `Variable '${node.name}' is already declared`,
        node.line,
        node.column,
      );
    }
    const value = this.evaluate(node.initializer, env);
    env.define(node.name, value);
  }

  executeDisplay(node, env) {
    const value = this.evaluate(node.expression, env);
    this.output(stringify(value));
  }

  // ----- expressions -----

  evaluate(node, env) {
    switch (node.type) {
      case N.NumberLiteral:
      case N.StringLiteral:
        return node.value;
      case N.Identifier:
        return this.evaluateIdentifier(node, env);
      case N.UnaryExpression:
        return this.evaluateUnary(node, env);
      case N.BinaryExpression:
        return this.evaluateBinary(node, env);
      default:
        throw new Error(`Internal error: unknown expression type '${node.type}'`);
    }
  }

  evaluateIdentifier(node, env) {
    if (!env.has(node.name)) {
      throw new OmegaRuntimeError(
        `Variable '${node.name}' is not declared. Declare it first with 'create ${node.name} = ...'`,
        node.line,
        node.column,
      );
    }
    return env.get(node.name);
  }

  evaluateUnary(node, env) {
    const operand = this.evaluate(node.operand, env);
    switch (node.operator) {
      case '-':
        if (typeof operand !== 'number') {
          throw new OmegaRuntimeError(
            `Operator '-' cannot be applied to a ${typeName(operand)}`,
            node.line,
            node.column,
          );
        }
        return -operand;
      default:
        throw new Error(`Internal error: unknown unary operator '${node.operator}'`);
    }
  }

  /**
   * Evaluate a chain of binary operators such as `1 + 2 - 3 * 4`.
   *
   * Operators are left-associative, so a long chain is a tree that leans
   * left. Walking down its left side in a loop (instead of recursing into
   * `node.left`) keeps the call stack shallow however long the chain is.
   * Operands are still evaluated left to right.
   */
  evaluateBinary(node, env) {
    const chain = [];
    let leftmost = node;
    while (leftmost.type === N.BinaryExpression) {
      chain.push(leftmost);
      leftmost = leftmost.left;
    }

    let value = this.evaluate(leftmost, env);
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      const operation = chain[i];
      const right = this.evaluate(operation.right, env);
      value = this.applyBinary(operation, value, right);
    }
    return value;
  }

  /** Apply one binary operator node to already-evaluated operands. */
  applyBinary(node, left, right) {
    // Milestone 1 arithmetic is defined for numbers only.
    if (typeof left !== 'number' || typeof right !== 'number') {
      throw new OmegaRuntimeError(
        `Operator '${node.operator}' requires two numbers but got ` +
          `${typeName(left)} and ${typeName(right)}`,
        node.line,
        node.column,
      );
    }

    let result;
    switch (node.operator) {
      case '+':
        result = left + right;
        break;
      case '-':
        result = left - right;
        break;
      case '*':
        result = left * right;
        break;
      case '/':
        if (right === 0) {
          throw new OmegaRuntimeError('Division by zero', node.line, node.column);
        }
        result = left / right;
        break;
      default:
        throw new Error(`Internal error: unknown binary operator '${node.operator}'`);
    }

    // Operands are always finite, so a non-finite result means overflow.
    if (!Number.isFinite(result)) {
      throw new OmegaRuntimeError(
        `Result of '${node.operator}' is too large to represent`,
        node.line,
        node.column,
      );
    }
    return result;
  }
}

/** OMEGA type name of a runtime value, for error messages. */
function typeName(value) {
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return 'string';
  return 'unknown';
}

/** Text shown by `display` for a runtime value. */
function stringify(value) {
  if (typeof value === 'number') return formatNumber(value);
  return String(value);
}

/**
 * Plain decimal text for a finite number, never exponent notation, so
 * every displayed number is also a valid OMEGA number literal (apart from
 * a leading '-'). Uses the same shortest digits that round-trip as
 * JavaScript's String(), only moving the decimal point:
 *   1e+23 → "100000000000000000000000"   1.5e-7 → "0.00000015"
 */
function formatNumber(value) {
  if (Object.is(value, -0)) return '0';
  const text = String(value);
  const match = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text);
  if (!match) return text;

  const [, sign, firstDigit, fraction = '', exponent] = match;
  const digits = firstDigit + fraction;
  const point = 1 + Number(exponent); // decimal point position within `digits`

  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length) return `${sign}${digits}${'0'.repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

module.exports = { Interpreter, stringify, formatNumber };
