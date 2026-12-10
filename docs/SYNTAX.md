# OMEGA Language Reference — Milestone 1

This document describes **everything OMEGA supports today**. Anything not
listed here is not part of the language yet.

## Source files

- OMEGA programs are UTF-8 text files with the extension **`.omega`**.
  A byte order mark (BOM) at the start of the file, which some editors
  add, is ignored.
- Run a program with (options `-h`/`--help` and `-v`/`--version` may go
  before or after the file name; any other option is an error):

  ```
  node src/index.js path/to/program.omega
  ```

## Program structure

A program is a sequence of **statements, one per line**.

- A statement ends at the end of its line (or the end of the file).
- Blank lines are allowed anywhere and are ignored.
- Spaces and tabs between tokens are ignored; indentation has no meaning.
- Both `\n` (Unix) and `\r\n` (Windows) line endings are accepted.
- Two statements on the same line are a syntax error.
- A statement cannot continue onto the next line.

```omega
create a = 1

display a
```

## Statements

### `create` — declare a variable

```
create <name> = <expression>
```

Evaluates the expression and stores the result in a new variable.

```omega
create name = "OMEGA"
create number = 10
create result = number * 5
```

Rules:

- A variable must be declared with `create` before it is used.
- Each name can be declared **only once**. `create x = 1` followed by
  `create x = 2` is a runtime error. (Milestone 1 has no reassignment.)
- A declaration cannot refer to itself: `create x = x + 1` is an error
  because `x` does not exist yet while its value is computed.

### `display` — print a value

```
display <expression>
```

Evaluates the expression and prints the result on its own line.

```omega
display "Hello"
display 2 + 3
display result
```

How values are printed:

| Value  | Printed as                                   | Example                      |
| ------ | -------------------------------------------- | ---------------------------- |
| number | plain decimal, never exponent notation; no trailing `.0` | `50`, `3.5`, `0.25`, `-4`, `100000000000000000000000`, `0.0000001` |
| string | its characters, without quotes               | `OMEGA`                      |

## Names (identifiers)

- Start with a letter (`a`–`z`, `A`–`Z`) or underscore `_`.
- Continue with letters, digits (`0`–`9`) or underscores.
- Are **case-sensitive**: `total` and `Total` are different variables.
- Cannot be a keyword.

Valid: `name`, `_tmp`, `value2`, `totalPrice`, `created`
Invalid: `2fast`, `my-name`, `display`

## Keywords

Keywords are lowercase and case-sensitive (`Create` is an ordinary name).

| Keyword     | Status                                              |
| ----------- | --------------------------------------------------- |
| `create`    | supported: variable declaration                     |
| `display`   | supported: output                                   |
| `when`      | reserved: conditional statements (future milestone) |
| `otherwise` | reserved: conditional statements (future milestone) |
| `repeat`    | reserved: loops (future milestone)                  |
| `define`    | reserved: function definitions (future milestone)   |
| `return`    | reserved: return statements (future milestone)      |

### Reserved keywords

No keyword can be used as a variable name. An active keyword gives:

```
create display = 5
```
```
SyntaxError: 'display' is a keyword and cannot be used as a variable name
 --> program.omega:1:8
  |
1 | create display = 5
  |        ^
```

Reserved keywords are already part of the language's vocabulary, so they
**cannot be used as variable names** either. Programs written today will keep
working when those features arrive. They are still ordinary text inside
strings, and only the exact lowercase word is reserved: `whenever`,
`repeated`, `_return` and `When` are all valid names.

There are two different errors, depending on where the word appears.

**Where a variable name belongs** (after `create`, or as a value in an
expression), you get a *reserved keyword* syntax error:

```
create when = 5
display repeat + 1
```
```
SyntaxError: 'when' is a reserved keyword and cannot be used as a variable name
 --> program.omega:1:8
  |
1 | create when = 5
  |        ^
```

**At the start of a statement** (trying to use the feature), you get a
*not implemented yet* error:

```
repeat 3 times:
  display "hi"
```
```
NotImplementedError: 'repeat' is recognized, but loops are not implemented yet
 --> program.omega:1:1
  |
1 | repeat 3 times:
  | ^
```

The not-implemented error is reported even when the rest of the line uses
syntax OMEGA does not understand yet (such as `>` or `:` above). If an
earlier line has an error, that one is reported first.

## Values

OMEGA milestone 1 has two kinds of values: **numbers** and **strings**.

### Number literals

- Written as digits, optionally followed by `.` and more digits:
  `10`, `0`, `3.14`, `007` (equals `7`).
- A `.` must be followed by a digit: `3.` is an error. `.5` is not valid
  either; write `0.5`.
- There is no exponent notation (`1e3`) and no separators (`1_000`).
- Negative numbers are written with unary minus: `-5`.
- All numbers are double-precision floating point. Very small literals
  round to `0`; a literal too large to store (beyond about 1.8 × 10³⁰⁸)
  is a syntax error.
- Decimal fractions are approximate, as in most languages:
  `display 0.1 + 0.2` prints `0.30000000000000004`.

### String literals

- Written between **double quotes**: `"OMEGA"`, `""`.
- Single quotes are not string delimiters.
- A string must start and end on the same line.
- Escape sequences:

  | Escape | Meaning          |
  | ------ | ---------------- |
  | `\"`   | double quote     |
  | `\\`   | backslash        |
  | `\n`   | newline          |
  | `\t`   | tab              |

  Any other `\` sequence is a syntax error.

## Expressions

| Form              | Meaning                           |
| ----------------- | --------------------------------- |
| `42`, `"text"`    | literal                           |
| `name`            | value of a declared variable      |
| `( expr )`        | grouping                          |
| `- expr`          | negation                          |
| `a * b`, `a / b`  | multiplication, division          |
| `a + b`, `a - b`  | addition, subtraction             |

### Precedence (highest first)

1. Parentheses `( )`
2. Unary minus `-`
3. `*` `/` (left to right)
4. `+` `-` (left to right)

```omega
display 2 + 3 * 4        # 14
display (2 + 3) * 4      # 20
display 10 - 4 - 3       # 3
display 100 / 10 / 2     # 5
display -2 * 3           # -6
display 3 - -2           # 5
```

(The `#` notes above are explanations for this document. OMEGA does not
have comments yet.)

### Nesting limit

Parentheses and unary `-` can be nested at most **256 levels** deep
within one expression, for example `((((1))))` is 4 levels and `--1` is
2. Going deeper is a syntax error. Long chains of operators such as
`1 + 2 + 3 + …` are not nesting and have no limit.

### Arithmetic rules

- `+ - * /` and unary `-` work on **numbers only**. Using them with a
  string is a runtime error. (String concatenation is not part of
  milestone 1.)
- `/` is true division: `7 / 2` is `3.5`.
- Dividing by zero is a runtime error.
- A result too large to store (beyond about 1.8 × 10³⁰⁸) is a runtime
  error. OMEGA never produces `Infinity` or `NaN`.

## Grammar

```
program        → { NEWLINE } { statement ( NEWLINE { NEWLINE } | EOF ) } EOF
statement      → createStmt | displayStmt
createStmt     → "create" IDENTIFIER "=" expression
displayStmt    → "display" expression
expression     → additive
additive       → multiplicative { ( "+" | "-" ) multiplicative }
multiplicative → unary { ( "*" | "/" ) unary }
unary          → "-" unary | primary
primary        → NUMBER | STRING | IDENTIFIER | "(" expression ")"
```

## Errors

OMEGA reports the first error it finds and stops. Every error shows its
kind, a message, the file, line and column, and the source line with a
caret under the problem. Lines and columns start at 1, and columns count
characters, so an emoji or an accented letter is one column:

```
SyntaxError: Expected ')' to close '(' opened at line 2, column 13 but found end of line
 --> examples/errors/syntax-error.omega:2:19
  |
2 | display x * (2 + 3
  |                   ^
```

OMEGA reports the error that comes **first in the source**.

### Syntax errors

Found before the program runs; **nothing is printed** when there is a
syntax error anywhere in the file.

| Situation                         | Example                |
| --------------------------------- | ---------------------- |
| Unknown character                 | `display 5 @ 2`        |
| Invisible character (shown by code, e.g. `U+00A0 (no-break space)`) | a pasted non-breaking space |
| Curly quotes instead of `"`       | `display “hi”`         |
| Unterminated string               | `display "hello`       |
| Unknown escape in string          | `display "a\q"`        |
| Malformed number                  | `create x = 3.`, `12abc` |
| Number too large to store         | a literal with 400 digits |
| Line doesn't start with a statement keyword | `x = 5`      |
| Missing name, `=`, or value       | `create = 5`, `create x 5`, `create x =` |
| Keyword used as a name            | `create display = 1`, `display create` |
| Reserved keyword used as a name   | `create when = 1`, `display repeat` |
| Missing operand                   | `display 1 +`          |
| Unbalanced parentheses            | `display (1 + 2`, `display 1)` |
| Two statements on one line        | `display 1 display 2`  |
| Nested more than 256 levels       | `display ((((…1…))))`  |

### Not-implemented errors

Reported as `NotImplementedError`. Like syntax errors, they are found
before the program runs, so **nothing is printed**.

| Keyword at start of a statement | Message                                                              |
| ------------------------------- | -------------------------------------------------------------------- |
| `when`                          | `'when' is recognized, but conditional statements are not implemented yet` |
| `otherwise`                     | `'otherwise' is recognized, but conditional statements are not implemented yet` |
| `repeat`                        | `'repeat' is recognized, but loops are not implemented yet`          |
| `define`                        | `'define' is recognized, but function definitions are not implemented yet` |
| `return`                        | `'return' is recognized, but return statements are not implemented yet` |

### Runtime errors

Found while the program runs; lines printed **before** the error stay
printed.

| Situation                         | Example                          |
| --------------------------------- | -------------------------------- |
| Undeclared variable               | `display missing`                |
| Variable declared twice           | `create x = 1` then `create x = 2` |
| Arithmetic on a string            | `display "a" + 1`                |
| Division by zero                  | `display 10 / 0`                 |
| Result too large to store         | `display big * big` (big = 10²⁰⁰) |

### Command-line exit codes

| Code | Meaning                                                |
| ---- | ------------------------------------------------------ |
| 0    | program ran successfully                               |
| 1    | syntax, not-implemented or runtime error in the OMEGA program |
| 2    | usage error: no file, unknown option, more than one file, wrong extension, file not found |
