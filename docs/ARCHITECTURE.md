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
  reserved-keywords.test.js  Reserved-keyword and not-implemented errors
  desktop.test.js          Desktop app: program runner, editor text helpers
  fixtures/                Worker scripts used by desktop.test.js
desktop/                   Desktop app (Electron), see docs/DESKTOP.md
examples/                  Sample .omega programs (used by the CLI tests)
docs/
  SYNTAX.md                Language reference
  ARCHITECTURE.md          This file
  DESKTOP.md               The desktop app
```

## Modules

### Lexer (`src/lexer/`)

- Reads the source one character at a time and emits `Token`s:
  `{ type, lexeme, value, line, column }`.
- Lines and columns are 1-based; each token records where it **starts**.
  Columns count Unicode code points, so an emoji (two UTF-16 units) is
  one column; `advance()` always consumes a whole code point.
- A byte order mark at the start of the source is skipped and takes no
  column.
- Characters in error messages go through `describeCharacter()`:
  visible ones are quoted, invisible ones are shown by code point and
  name (`U+00A0 (no-break space)`).
- Newlines are significant (they end statements) and become `NEWLINE`
  tokens. Spaces, tabs and `\r` are skipped.
- Keywords are looked up in `KEYWORDS`. Future keywords (`when`,
  `otherwise`, `repeat`, `define`, `return`) are already lexed as keywords.
  `RESERVED_KEYWORDS` maps each one to the name of its feature
  (for example `REPEAT → 'loops'`). Remove a keyword from that map when
  its feature is implemented.
- On the first bad character, string or number:
  - `tokenize(source)` throws `OmegaSyntaxError` (the default).
  - `tokenize(source, { deferErrors: true })` stops instead and emits an
    `ERROR` token carrying the error, followed by `EOF`. The pipeline
    (`omega.js`) uses this mode.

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
- `peek()` throws the error carried by an `ERROR` token when the parser
  reaches it. Errors therefore come out in source order: in
  `when x > 3`, the parser reports `when` before the lexer's error for
  `>` is reached.
- Keywords where a variable name belongs (after `create`, or in an
  expression) → `OmegaKeywordNameError`, or its subclass
  `OmegaReservedKeywordError` for reserved keywords. Both are built by
  `keywordNameError()`.
- A reserved keyword at the start of a statement →
  `OmegaNotImplementedError`.
- Parentheses and unary `-` recurse, so their nesting is capped at
  `MAX_NESTING_DEPTH` (256). Deeper input gets an `OmegaSyntaxError`
  instead of overflowing the JavaScript stack. Operator chains are loops
  and are not limited.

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
- Binary operators are left-associative, so `1 + 2 + … + n` is a tree
  that leans left. `evaluateBinary()` walks down that left side in a
  loop instead of recursing, so long chains cannot overflow the stack.
  Recursion depth is bounded by the parser's nesting limit.
- Every arithmetic result is checked: a non-finite result (overflow)
  is an `OmegaRuntimeError`, so `Infinity` and `NaN` never appear.
- `display` prints numbers with `formatNumber()`: plain decimals, never
  exponent notation.
- Throws `OmegaRuntimeError` with the node's line and column.
- An unknown node type throws a plain `Error` ("Internal error"): that
  is a bug in OMEGA, not in the user's program.

### Errors (`src/errors/errors.js`)

- Hierarchy (each has `kind`, `message`, `line`, `column`):

  ```
  OmegaError
  ├── OmegaSyntaxError              kind "SyntaxError"
  │   └── OmegaKeywordNameError     kind "SyntaxError"      (+ keyword)
  │       └── OmegaReservedKeywordError                     (reserved keywords)
  ├── OmegaNotImplementedError      kind "NotImplementedError" (+ keyword, feature)
  └── OmegaRuntimeError             kind "RuntimeError"
  ```
- `formatError(error, source, filename)` renders the error with the
  source line and a caret. Only the CLI calls it; the core stages throw
  structured errors and never print.
- The caret is placed by terminal width, not character count: tabs are
  copied, wide characters (CJK, emoji) take two cells and combining
  marks take none (`displayWidth()`, an approximation of Unicode's East
  Asian Width).

### CLI (`src/cli/cli.js`, `src/index.js`)

- `main(args, io)` returns an exit code and writes only through
  `io.stdout` / `io.stderr`. It does not touch `process`, so it can be
  tested directly.
- Any argument starting with `-` is an option, wherever it appears.
  `--help` and `--version` win; any other option is a usage error.
- `src/index.js` is the launcher: it passes in the real process streams
  and sets `process.exitCode`.
- OMEGA errors are formatted and give exit code 1. Any other exception is
  rethrown with its stack trace, since it means a bug in OMEGA.

### Desktop app (`desktop/`)

A second host for the same pipeline, next to the CLI. It runs programs
through `run()` and `formatError()` in a worker thread and reads the
keyword list from `token.js` for highlighting, so it needs no changes
when the language grows (unless a feature adds new token kinds worth
highlighting). Details in [DESKTOP.md](DESKTOP.md).

## Adding a feature

A typical language feature touches the stages in pipeline order:

1. **Lexer**: new token types or keywords (`token.js`), and scanning
   logic if needed (`lexer.js`). Add lexer tests. If the feature uses a
   reserved keyword, remove that keyword from `RESERVED_KEYWORDS` and
   update `tests/reserved-keywords.test.js`.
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
