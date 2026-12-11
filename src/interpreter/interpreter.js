'use strict';

const { NodeType: N } = require('../ast/nodes');
const { Environment } = require('../runtime/environment');
const { OmegaRuntimeError } = require('../errors/errors');

/**
 * Maximum depth of function calls (a function calling a function calling
 * a function …). Deeper calls, usually a function that calls itself
 * forever, are a runtime error instead of a JavaScript stack overflow.
 */
const MAX_CALL_DEPTH = 1000;

/** A function created by `define`. */
class OmegaFunction {
  /**
   * @param {object} node      The FunctionDefinition node.
   * @param {Environment} closure  The scope the function was defined in.
   */
  constructor(node, closure) {
    this.name = node.name;
    this.params = node.params.map((param) => param.name);
    this.body = node.body;
    this.closure = closure;
  }
}

/** Thrown by `return` and caught by the function call it returns from. */
class ReturnSignal {
  constructor(value) {
    this.value = value;
  }
}

/** What a function call produces when the function returns no value. */
const NO_VALUE = Symbol('no value');

/**
 * Tree-walking interpreter: executes a Program AST.
 *
 * OMEGA values map onto JavaScript values:
 *   number   → JS number (always finite)
 *   string   → JS string
 *   boolean  → JS boolean (true / false)
 *   function → OmegaFunction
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
   * @param {() => void} [options.tick]
   *        Called on every loop iteration and function call, so a host can
   *        do periodic work (such as sending buffered output) while a long
   *        or endless program runs. Keep it cheap.
   */
  constructor(options = {}) {
    this.output = options.output || ((text) => process.stdout.write(text + '\n'));
    this.globals = options.environment || new Environment();
    this.tick = options.tick || (() => {});
    this.callDepth = 0;
  }

  /** Run every statement of a Program node in order. */
  run(program) {
    this.executeStatements(program.body, this.globals);
  }

  // ----- statements -----

  executeStatements(statements, env) {
    for (const statement of statements) {
      this.execute(statement, env);
    }
  }

  /** Run a block (a when / repeat body) in a new scope of its own. */
  executeBlock(statements, env) {
    this.executeStatements(statements, new Environment(env));
  }

  execute(node, env) {
    switch (node.type) {
      case N.VariableDeclaration:
        return this.executeVariableDeclaration(node, env);
      case N.ChangeStatement:
        return this.executeChange(node, env);
      case N.DisplayStatement:
        return this.output(stringify(this.evaluate(node.expression, env)));
      case N.WhenStatement:
        return this.executeWhen(node, env);
      case N.RepeatTimesStatement:
        return this.executeRepeatTimes(node, env);
      case N.RepeatWhileStatement:
        return this.executeRepeatWhile(node, env);
      case N.FunctionDefinition:
        return this.executeFunctionDefinition(node, env);
      case N.ReturnStatement:
        throw new ReturnSignal(node.value === null ? NO_VALUE : this.evaluate(node.value, env));
      case N.CallStatement:
        this.callFunction(node.call, env); // any returned value is ignored
        return undefined;
      default:
        throw new Error(`Internal error: unknown statement type '${node.type}'`);
    }
  }

  executeVariableDeclaration(node, env) {
    if (env.hasInFunction(node.name)) {
      throw new OmegaRuntimeError(
        `Variable '${node.name}' is already declared. ` +
          `To give it a new value, use 'change ${node.name} = …'`,
        node.line,
        node.column,
      );
    }
    const value = this.evaluate(node.initializer, env);
    env.define(node.name, value);
  }

  executeChange(node, env) {
    if (!env.has(node.name)) {
      throw new OmegaRuntimeError(
        `Variable '${node.name}' is not declared, so it cannot be changed. ` +
          `Create it first with 'create ${node.name} = …'`,
        node.line,
        node.column,
      );
    }
    env.assign(node.name, this.evaluate(node.value, env));
  }

  executeWhen(node, env) {
    for (const branch of node.branches) {
      if (this.evaluateCondition(branch.condition, env, 'when')) {
        this.executeBlock(branch.body, env);
        return;
      }
    }
    if (node.otherwise !== null) this.executeBlock(node.otherwise, env);
  }

  executeRepeatTimes(node, env) {
    const count = this.evaluate(node.count, env);
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      const shown = typeof count === 'number' ? ` ${formatNumber(count)}` : '';
      throw new OmegaRuntimeError(
        `'repeat … times' needs a whole number that is 0 or more, but got ${describeValue(count)}${shown}`,
        node.count.line,
        node.count.column,
      );
    }
    for (let i = 0; i < count; i += 1) {
      this.tick();
      this.executeBlock(node.body, env);
    }
  }

  executeRepeatWhile(node, env) {
    while (this.evaluateCondition(node.condition, env, 'repeat while')) {
      this.tick();
      this.executeBlock(node.body, env);
    }
  }

  executeFunctionDefinition(node, env) {
    if (env.hasInFunction(node.name)) {
      throw new OmegaRuntimeError(
        `'${node.name}' is already declared, so a function cannot have that name`,
        node.line,
        node.column,
      );
    }
    env.define(node.name, new OmegaFunction(node, env));
  }

  /** Evaluate a `when` / `repeat while` condition, which must be true or false. */
  evaluateCondition(expression, env, keyword) {
    const value = this.evaluate(expression, env);
    if (typeof value !== 'boolean') {
      throw new OmegaRuntimeError(
        `The condition of '${keyword}' must be true or false, but got ${describeValue(value)}`,
        expression.line,
        expression.column,
      );
    }
    return value;
  }

  // ----- expressions -----

  evaluate(node, env) {
    switch (node.type) {
      case N.NumberLiteral:
      case N.StringLiteral:
      case N.BooleanLiteral:
        return node.value;
      case N.Identifier:
        return this.evaluateIdentifier(node, env);
      case N.UnaryExpression:
        return this.evaluateUnary(node, env);
      case N.BinaryExpression:
        return this.evaluateBinary(node, env);
      case N.LogicalExpression:
        return this.evaluateLogical(node, env);
      case N.CallExpression: {
        const result = this.callFunction(node, env);
        if (result === NO_VALUE) {
          throw new OmegaRuntimeError(
            `Function '${node.callee}' did not return a value`,
            node.line,
            node.column,
          );
        }
        return result;
      }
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
      case 'not':
        if (typeof operand !== 'boolean') {
          throw new OmegaRuntimeError(
            `Operator 'not' needs true or false, but got ${describeValue(operand)}`,
            node.line,
            node.column,
          );
        }
        return !operand;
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
    switch (node.operator) {
      case '&':
        return toText(left, node) + toText(right, node);
      case '==':
        return left === right;
      case '!=':
        return left !== right;
      default:
        break;
    }

    // Arithmetic and ordering are defined for numbers only.
    if (typeof left !== 'number' || typeof right !== 'number') {
      const joinHint =
        node.operator === '+' && (typeof left === 'string' || typeof right === 'string')
          ? ". To join text, use '&'"
          : '';
      throw new OmegaRuntimeError(
        `Operator '${node.operator}' requires two numbers but got ` +
          `${typeName(left)} and ${typeName(right)}${joinHint}`,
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
      case '<':
        return left < right;
      case '<=':
        return left <= right;
      case '>':
        return left > right;
      case '>=':
        return left >= right;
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

  /**
   * Evaluate `and` / `or`, which only evaluate their right side when it
   * can change the answer. Like evaluateBinary, a long chain is walked in
   * a loop rather than by recursion.
   */
  evaluateLogical(node, env) {
    const chain = [];
    let leftmost = node;
    while (leftmost.type === N.LogicalExpression) {
      chain.push(leftmost);
      leftmost = leftmost.left;
    }

    let value = this.logicalOperand(chain[chain.length - 1], this.evaluate(leftmost, env));
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      const operation = chain[i];
      const decided = operation.operator === 'and' ? !value : value;
      if (!decided) {
        value = this.logicalOperand(operation, this.evaluate(operation.right, env));
      }
    }
    return value;
  }

  /** Check that an operand of `and` / `or` is true or false. */
  logicalOperand(node, value) {
    if (typeof value !== 'boolean') {
      throw new OmegaRuntimeError(
        `Operator '${node.operator}' needs true or false on both sides, but got ${describeValue(value)}`,
        node.line,
        node.column,
      );
    }
    return value;
  }

  // ----- functions -----

  /**
   * Call the function named by a CallExpression node. Returns its value,
   * or NO_VALUE if it finished without returning one.
   */
  callFunction(node, env) {
    if (!env.has(node.callee)) {
      throw new OmegaRuntimeError(
        `Function '${node.callee}' is not defined. Define it first with 'define ${node.callee}(…)'`,
        node.line,
        node.column,
      );
    }
    const fn = env.get(node.callee);
    if (!(fn instanceof OmegaFunction)) {
      throw new OmegaRuntimeError(
        `'${node.callee}' is ${describeValue(fn)}, not a function, so it cannot be called`,
        node.line,
        node.column,
      );
    }

    const args = node.args.map((arg) => this.evaluate(arg, env));
    if (args.length !== fn.params.length) {
      throw new OmegaRuntimeError(
        `Function '${fn.name}' expects ${countOf(fn.params.length, 'argument')} ` +
          `but got ${args.length}`,
        node.line,
        node.column,
      );
    }
    if (this.callDepth >= MAX_CALL_DEPTH) {
      throw new OmegaRuntimeError(
        `Too many nested function calls (more than ${MAX_CALL_DEPTH}). ` +
          'Does a function keep calling itself without stopping?',
        node.line,
        node.column,
      );
    }

    this.tick();
    const scope = new Environment(fn.closure, { functionScope: true });
    fn.params.forEach((param, i) => scope.define(param, args[i]));

    this.callDepth += 1;
    try {
      this.executeStatements(fn.body, scope);
      return NO_VALUE;
    } catch (err) {
      if (err instanceof ReturnSignal) return err.value;
      if (err instanceof RangeError && /call stack/i.test(err.message)) {
        // JavaScript ran out of stack before MAX_CALL_DEPTH: report it the same way.
        err = new OmegaRuntimeError(
          'Too many nested function calls. Does a function keep calling itself without stopping?',
          node.line,
          node.column,
        );
      }
      if (err instanceof OmegaRuntimeError) {
        // Record where this call came from, innermost call first.
        err.trace = err.trace || [];
        err.trace.push({ name: fn.name, line: node.line, column: node.column });
      }
      throw err;
    } finally {
      this.callDepth -= 1;
    }
  }
}

// ----- values -----

/** OMEGA type name of a runtime value, for error messages. */
function typeName(value) {
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return 'string';
  if (typeof value === 'boolean') return 'boolean';
  if (value instanceof OmegaFunction) return 'function';
  return 'unknown';
}

/** "a number", "a string", "true", "the function 'f'" … for error messages. */
function describeValue(value) {
  if (typeof value === 'boolean') return String(value);
  if (value instanceof OmegaFunction) return `the function '${value.name}'`;
  return `a ${typeName(value)}`;
}

function countOf(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Text of a value for `&`; functions cannot be joined. */
function toText(value, node) {
  if (value instanceof OmegaFunction) {
    throw new OmegaRuntimeError(
      `Operator '&' cannot join ${describeValue(value)}. Did you mean to call it, '${value.name}(…)'?`,
      node.line,
      node.column,
    );
  }
  return stringify(value);
}

/** Text shown by `display` for a runtime value. */
function stringify(value) {
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value instanceof OmegaFunction) return `<function ${value.name}>`;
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

module.exports = { Interpreter, OmegaFunction, stringify, formatNumber, MAX_CALL_DEPTH };
