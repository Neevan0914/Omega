'use strict';

/**
 * Abstract Syntax Tree node definitions.
 *
 * Nodes are plain objects with a `type` string, their own fields, and the
 * 1-based `line` / `column` where they start in the source. Builder
 * functions keep construction in one place so every node has a consistent
 * shape.
 */

const NodeType = Object.freeze({
  // Program root
  Program: 'Program',

  // Statements
  VariableDeclaration: 'VariableDeclaration',
  DisplayStatement: 'DisplayStatement',

  // Expressions
  NumberLiteral: 'NumberLiteral',
  StringLiteral: 'StringLiteral',
  Identifier: 'Identifier',
  BinaryExpression: 'BinaryExpression',
  UnaryExpression: 'UnaryExpression',
});

/** Location helper: copies line/column from a token or node. */
function at(position) {
  return { line: position.line, column: position.column };
}

/** program: a list of statements. */
function Program(body) {
  return { type: NodeType.Program, body, line: 1, column: 1 };
}

/** create <name> = <initializer> */
function VariableDeclaration(name, initializer, position) {
  return { type: NodeType.VariableDeclaration, name, initializer, ...at(position) };
}

/** display <expression> */
function DisplayStatement(expression, position) {
  return { type: NodeType.DisplayStatement, expression, ...at(position) };
}

function NumberLiteral(value, position) {
  return { type: NodeType.NumberLiteral, value, ...at(position) };
}

function StringLiteral(value, position) {
  return { type: NodeType.StringLiteral, value, ...at(position) };
}

/** A reference to a variable by name. */
function Identifier(name, position) {
  return { type: NodeType.Identifier, name, ...at(position) };
}

/**
 * <left> <operator> <right>, operator is one of + - * /.
 * `position` is the operator token, so runtime errors point at it.
 */
function BinaryExpression(operator, left, right, position) {
  return { type: NodeType.BinaryExpression, operator, left, right, ...at(position) };
}

/** <operator> <operand>, operator is '-'. */
function UnaryExpression(operator, operand, position) {
  return { type: NodeType.UnaryExpression, operator, operand, ...at(position) };
}

module.exports = {
  NodeType,
  Program,
  VariableDeclaration,
  DisplayStatement,
  NumberLiteral,
  StringLiteral,
  Identifier,
  BinaryExpression,
  UnaryExpression,
};
