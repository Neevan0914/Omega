# OMEGA Architecture

OMEGA is a tree-walking interpreter written in plain JavaScript (Node.js,
CommonJS, no dependencies). Source code goes through three stages:

```
 source text
     │
     ▼
 ┌────────┐   tokens   ┌────────┐    AST    ┌─────────────┐
 │ Lexer  │──────────► │ Parser │─────────► │ Interpreter │──► output
 └────────┘            └────────┘           └──────┬──────┘
                                                   │ variables
                                            ┌──────▼──────┐
                                            │ Environment │
                                            └─────────────┘
```

OMEGA programs are never turned into JavaScript source: there is no
`eval()` or `new Function()`. The interpreter walks the AST and performs
each operation itself.

## Directory layout

```
src/
  index.js                 CLI launcher: `node src/index.js file.omega`
  omega.js                 Public API: parseSource(), run(), error classes
  cli/cli.js               Argument handling, file reading, exit codes
  lexer/token.js           TokenType, keywords, Token class
  lexer/lexer.js           Source text → Token[]
  ast/nodes.js             AST node types and builder functions
  parser/parser.js         Token[] → Program AST (recursive descent)
  interpreter/interpreter.js  Executes the AST
  runtime/environment.js   Variable storage (scope chain)
  errors/errors.js         OmegaSyntaxError, OmegaRuntimeError, formatError()
tests/
  lexer.test.js            Lexer, on its own
  parser.test.js           Parser and AST shape
  interpreter.test.js      Execution semantics, runtime errors, Environment
  cli.test.js              End-to-end runs of src/index.js, error formatting
examples/                  Sample .omega programs (used by the CLI tests)
docs/
  SYNTAX.md                Language reference
  ARCHITECTURE.md          This file
```

## Modules

### Lexer (`src/lexer/`)

- Reads the source one character at a time and emits `Token`s:
  `{ type, lexeme, value, line, column }`.
- Lines and columns are 1-based; each token records where it **starts**.
- Newlines are significant (they end statements) and become `NEWLINE`
  tokens. Spaces, tabs and `\r` are skipped.
- Keywords are looked up in `KEYWORDS`. Future keywords (`when`,
  `otherwise`, `repeat`, `define`, `return`) are already lexed as keywords
  and listed in `RESERVED_KEYWORDS`.
- Throws `OmegaSyntaxError` on the first bad character, string or number.

### AST (`src/ast/nodes.js`)

- Nodes are plain objects: `{ type, ...fields, line, column }`.
- Every node is built by a builder function (`VariableDeclaration(...)`,
  `BinaryExpression(...)`, ...), so node shapes are defined in one file.
- `BinaryExpression` and `UnaryExpression` take their position from the
  **operator**, so errors such as division by zero point at the operator.

Current node types: `Program`, `VariableDeclaration`, `DisplayStatement`,
`NumberLiteral`, `StringLiteral`, `Identifier`, `BinaryExpression`,
`UnaryExpression`.

### Parser (`src/parser/parser.js`)

- Recursive descent: **one method per grammar rule** (the grammar is in
  the file header and in `docs/SYNTAX.md`).
- Operator precedence comes from the rule nesting
  (`additive` → `multiplicative` → `unary` → `primary`).
- Stops at the first error and throws `OmegaSyntaxError` at the
  offending token, with a message naming what it expected and what it
  found.

### Runtime environment (`src/runtime/environment.js`)

- `Environment` maps names to values and has an optional `parent`.
  Lookups fall through to the parent, which later milestones will need
  for scopes.
- It does not know about source positions. The interpreter checks
  `has()` / `hasOwn()` first and raises the OMEGA error itself, so error
  locations always come from the AST.

### Interpreter (`src/interpreter/interpreter.js`)

- `execute(statement, env)` and `evaluate(expression, env)` dispatch on
  `node.type`.
- OMEGA numbers are JS numbers and OMEGA strings are JS strings.
- `display` output goes through an injected `output(text)` callback
  (stdout by default), so tests and other hosts can capture output.
- Throws `OmegaRuntimeError` with the node's line and column.
- An unknown node type throws a plain `Error` ("Internal error"): that
  is a bug in OMEGA, not in the user's program.

### Errors (`src/errors/errors.js`)

- `OmegaError` (base) → `OmegaSyntaxError`, `OmegaRuntimeError`. Each
  has `kind`, `message`, `line`, `column`.
- `formatError(error, source, filename)` renders the error with the
  source line and a caret. Only the CLI calls it; the core stages throw
  structured errors and never print.

### CLI (`src/cli/cli.js`, `src/index.js`)

- `main(args, io)` returns an exit code and writes only through
  `io.stdout` / `io.stderr`. It does not touch `process`, so it can be
  tested directly.
- `src/index.js` is the launcher: it passes in the real process streams
  and sets `process.exitCode`.
- OMEGA errors are formatted and give exit code 1. Any other exception is
  rethrown with its stack trace, since it means a bug in OMEGA.

## Adding a feature

A typical language feature touches the stages in pipeline order:

1. **Lexer**: new token types or keywords (`token.js`), and scanning
   logic if needed (`lexer.js`). Add lexer tests.
2. **AST**: add the node type and builder (`nodes.js`).
3. **Parser**: add or extend a grammar rule, and update the grammar
   comment. Add parser tests, including error cases.
4. **Interpreter**: add a case to `execute` or `evaluate`. Add execution
   and runtime-error tests.
5. **Docs**: update `docs/SYNTAX.md` and add an example.

## Testing

```
npm test
```

This uses Node's built-in `node:test` runner and needs no dependencies.
