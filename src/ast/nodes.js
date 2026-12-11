'use strict';

/**
 * Abstract Syntax Tree node definitions.
 *
 * Nodes are plain objects with a `type` string, their own fields, and the
 * 1-based `line` / `column` where they start in the source. Builder
 * functions keep construction in one place so every node has a consistent
 * shape. A "body" is an array of statement nodes.
 */

const NodeType = Object.freeze({
  // Program root
  Program: 'Program',

  // Statements
  VariableDeclaration: 'VariableDeclaration',
  ChangeStatement: 'ChangeStatement',
  DisplayStatement: 'DisplayStatement',
  WhenStatement: 'WhenStatement',
  RepeatTimesStatement: 'RepeatTimesStatement',
  RepeatWhileStatement: 'RepeatWhileStatement',
  FunctionDefinition: 'FunctionDefinition',
  ReturnStatement: 'ReturnStatement',
  CallStatement: 'CallStatement',

  // Expressions
  NumberLiteral: 'NumberLiteral',
  StringLiteral: 'StringLiteral',
  BooleanLiteral: 'BooleanLiteral',
  Identifier: 'Identifier',
  BinaryExpression: 'BinaryExpression',
  LogicalExpression: 'LogicalExpression',
  UnaryExpression: 'UnaryExpression',
  CallExpression: 'CallExpression',
});

/** Location helper: copies line/column from a token or node. */
function at(position) {
  return { line: position.line, column: position.column };
}

// ----- statements -----

/** program: a list of statements. */
function Program(body) {
  return { type: NodeType.Program, body, line: 1, column: 1 };
}

/** create <name> = <initializer> */
function VariableDeclaration(name, initializer, position) {
  return { type: NodeType.VariableDeclaration, name, initializer, ...at(position) };
}

/** change <name> = <value> */
function ChangeStatement(name, value, position) {
  return { type: NodeType.ChangeStatement, name, value, ...at(position) };
}

/** display <expression> */
function DisplayStatement(expression, position) {
  return { type: NodeType.DisplayStatement, expression, ...at(position) };
}

/**
 * when <condition> … { otherwise when <condition> … } [ otherwise … ] end
 * @param {{ condition: object, body: object[] }[]} branches  In source order.
 * @param {object[]|null} otherwise  Body of the final `otherwise`, if any.
 */
function WhenStatement(branches, otherwise, position) {
  return { type: NodeType.WhenStatement, branches, otherwise, ...at(position) };
}

/** repeat <count> times … end */
function RepeatTimesStatement(count, body, position) {
  return { type: NodeType.RepeatTimesStatement, count, body, ...at(position) };
}

/** repeat while <condition> … end */
function RepeatWhileStatement(condition, body, position) {
  return { type: NodeType.RepeatWhileStatement, condition, body, ...at(position) };
}

/**
 * define <name>(<params>) … end
 * @param {{ name: string, line: number, column: number }[]} params
 */
function FunctionDefinition(name, params, body, position) {
  return { type: NodeType.FunctionDefinition, name, params, body, ...at(position) };
}

/** return [<value>]; value is null for a bare `return`. */
function ReturnStatement(value, position) {
  return { type: NodeType.ReturnStatement, value, ...at(position) };
}

/** A function call on its own line, e.g. `greet("Ada")`. */
function CallStatement(call) {
  return { type: NodeType.CallStatement, call, line: call.line, column: call.column };
}

// ----- expressions -----

function NumberLiteral(value, position) {
  return { type: NodeType.NumberLiteral, value, ...at(position) };
}

function StringLiteral(value, position) {
  return { type: NodeType.StringLiteral, value, ...at(position) };
}

function BooleanLiteral(value, position) {
  return { type: NodeType.BooleanLiteral, value, ...at(position) };
}

/** A reference to a variable by name. */
function Identifier(name, position) {
  return { type: NodeType.Identifier, name, ...at(position) };
}

/**
 * <left> <operator> <right>, operator is one of
 *   + - * /  (arithmetic)   &  (join)   == != < <= > >=  (comparison)
 * `position` is the operator token, so runtime errors point at it.
 */
function BinaryExpression(operator, left, right, position) {
  return { type: NodeType.BinaryExpression, operator, left, right, ...at(position) };
}

/** <left> and|or <right>; the right side is evaluated only if needed. */
function LogicalExpression(operator, left, right, position) {
  return { type: NodeType.LogicalExpression, operator, left, right, ...at(position) };
}

/** <operator> <operand>, operator is '-' or 'not'. */
function UnaryExpression(operator, operand, position) {
  return { type: NodeType.UnaryExpression, operator, operand, ...at(position) };
}

/** <callee>(<args>); `callee` is the function's name. */
function CallExpression(callee, args, position) {
  return { type: NodeType.CallExpression, callee, args, ...at(position) };
}

module.exports = {
  NodeType,
  Program,
  VariableDeclaration,
  ChangeStatement,
  DisplayStatement,
  WhenStatement,
  RepeatTimesStatement,
  RepeatWhileStatement,
  FunctionDefinition,
  ReturnStatement,
  CallStatement,
  NumberLiteral,
  StringLiteral,
  BooleanLiteral,
  Identifier,
  BinaryExpression,
  LogicalExpression,
  UnaryExpression,
  CallExpression,
};
