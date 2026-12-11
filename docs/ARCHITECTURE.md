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

The command line and the desktop app both run programs through
`ProgramRunner` (`src/runner/`), which runs the pipeline in a worker
thread with a large stack. `run()` in `src/omega.js` runs it directly on
the calling thread (used by tests and anyone embedding OMEGA).

## Directory layout

```
src/
  index.js                 CLI launcher: `node src/index.js file.omega`
  omega.js                 Public API: parseSource(), run(), error classes
  cli/cli.js               Argument handling, file reading, exit codes
  runner/program-runner.js ProgramRunner: runs a program in a worker thread
  runner/worker.js         The worker: calls run() and streams output back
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
  keywords.test.js         Keywords as names; reserved / not-implemented mechanism
  runner.test.js           ProgramRunner: output, errors, Stop, deep recursion
  desktop.test.js          Desktop app: editor text helpers, language info
  fixtures/                Worker scripts used by runner.test.js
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

- A block's statements are a plain array (`body`).

Statements: `Program`, `VariableDeclaration` (create), `ChangeStatement`,
`DisplayStatement`, `WhenStatement` (`branches[]` of `{ condition, body }`
plus `otherwise`), `RepeatTimesStatement`, `RepeatWhileStatement`,
`FunctionDefinition` (`params[]`, `body`), `ReturnStatement`,
`CallStatement`.

Expressions: `NumberLiteral`, `StringLiteral`, `BooleanLiteral`,
`Identifier`, `BinaryExpression` (arithmetic, `&`, comparisons),
`LogicalExpression` (`and` / `or`, short-circuit), `UnaryExpression`
(`-` / `not`), `CallExpression`.

### Parser (`src/parser/parser.js`)

- Recursive descent: **one method per grammar rule** (the grammar is in
  the file header and in `docs/SYNTAX.md`).
- Operator precedence comes from the rule nesting
  (`or` → `and` → `not` → `comparison` → `join` → `additive` →
  `multiplicative` → `unary` → `primary`).
- `body(closers)` parses statements until one of the closing keywords
  (`end`, `otherwise`) or the end of the file; each block statement then
  consumes its own `end`. A missing `end` is reported at the keyword that
  opened the block.
- `functionDepth` tracks whether the parser is inside a `define`, so
  `return` elsewhere is a syntax error.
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
- Parentheses, unary `-` / `not`, call arguments and blocks recurse, so
  their combined nesting is capped at `MAX_NESTING_DEPTH` (256). Deeper
  input gets an `OmegaSyntaxError` instead of overflowing the JavaScript
  stack. Operator chains are loops and are not limited.
- Errors include hints for common slips: `x = 5` (use `create` /
  `change`), `when x = 5` (use `==`), chained comparisons.

### Runtime environment (`src/runtime/environment.js`)

- `Environment` maps names to values and has an optional `parent`;
  lookups fall through to the parent. Scopes form a chain: the global
  scope, one scope per function call, and one per run of a block.
- The global scope and each call's scope are *function scopes*.
  `hasInFunction(name)` looks up to the nearest one; the interpreter uses
  it so `create` cannot make a second variable with a name the current
  function can already see. `assign()` updates a variable wherever in the
  chain it was declared (`change`).
- It does not know about source positions. The interpreter checks
  `has()` / `hasOwn()` first and raises the OMEGA error itself, so error
  locations always come from the AST.

### Interpreter (`src/interpreter/interpreter.js`)

- `execute(statement, env)` and `evaluate(expression, env)` dispatch on
  `node.type`. Each run of a block gets a new `Environment`.
- OMEGA numbers, strings and booleans are the JS equivalents; functions
  are `OmegaFunction` objects holding the definition and the scope they
  were defined in (closures).
- `return` throws a `ReturnSignal`, caught by the call that is returning.
  A call that ends without a value returns `NO_VALUE`; using that as a
  value is a runtime error.
- Calls are limited to `MAX_CALL_DEPTH` (1000) nested calls. A runtime
  error passing through a call records the call site in `error.trace`,
  which `formatError()` prints under the report.
- Conditions, `and`, `or` and `not` require booleans; there is no
  truthiness. `and` / `or` short-circuit, and long `and` / `or` chains
  are evaluated in a loop like arithmetic chains.
- The optional `tick()` callback is called on every loop iteration and
  function call, so a host can do periodic work while a program runs
  (the worker uses it to send buffered output).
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
  source line and a caret, plus the call trace of a runtime error (runs
  of the same call collapsed, at most 10 lines). Only hosts call it; the
  core stages throw structured errors and never print.
- The caret is placed by terminal width, not character count: tabs are
  copied, wide characters (CJK, emoji) take two cells and combining
  marks take none (`displayWidth()`, an approximation of Unicode's East
  Asian Width).

### CLI (`src/cli/cli.js`, `src/index.js`)

- `main(args, io)` resolves to an exit code and writes only through
  `io.stdout` / `io.stderr`. It does not touch `process`, so it can be
  tested directly.
- It runs the program with `runProgram()` (a `ProgramRunner` worker), so
  recursion depth matches the desktop app.
- Any argument starting with `-` is an option, wherever it appears.
  `--help` and `--version` win; any other option is a usage error.
- `src/index.js` is the launcher: it passes in the real process streams
  and sets `process.exitCode`.
- OMEGA errors are formatted and give exit code 1. A crash inside OMEGA
  itself is printed with its stack trace and gives exit code 70.

### Program runner (`src/runner/`)

- `ProgramRunner.start(source, fileName, { onOutput, onFinish })` runs a
  program in a worker thread; `stop()` terminates it. Starting a new run
  stops the previous one. `runProgram()` wraps one run in a promise.
- The worker has a 64 MB stack: each OMEGA call can use a few dozen
  JavaScript frames, so the default ~1 MB stack would run out before
  `MAX_CALL_DEPTH`. It also has a 512 MB heap limit.
- Output is sent in batches (every 200 lines or 50 ms). The interpreter's
  `tick()` flushes waiting output during long loops, so output appears
  even if the program then runs forever.
- `onFinish` receives `{ status: 'ok' | 'error' | 'stopped' | 'crashed',
  durationMs }`; an `'error'` result carries the OMEGA error's fields and
  its formatted `report`.

### Desktop app (`desktop/`)

A second host, next to the CLI. It runs programs with `ProgramRunner`
and takes its highlighting keyword list from `token.js` (via
`language-info.js`), so it needs no changes when keywords change (unless
a feature adds new token kinds worth highlighting). Details in
[DESKTOP.md](DESKTOP.md).

## Adding a feature

A typical language feature touches the stages in pipeline order:

1. **Lexer**: new token types or keywords (`token.js`), and scanning
   logic if needed (`lexer.js`). Add lexer tests. If the feature uses a
   reserved keyword, remove that keyword from `RESERVED_KEYWORDS`. New
   keywords appear in `tests/keywords.test.js`, which checks they cannot
   be used as names.
2. **AST**: add the node type and builder (`nodes.js`).
3. **Parser**: add or extend a grammar rule, and update the grammar
   comment. Add parser tests, including error cases.
4. **Interpreter**: add a case to `execute` or `evaluate`. Add execution
   and runtime-error tests. Long-running constructs should call
   `this.tick()`.
5. **Docs**: update `docs/SYNTAX.md` and add an example.

## Testing

```
npm test
```

This uses Node's built-in `node:test` runner and needs no dependencies.
