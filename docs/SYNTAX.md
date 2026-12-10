# OMEGA Language Reference — Milestone 1

This document describes **everything OMEGA supports today**. Anything not
listed here is not part of the language yet.

## Source files

- OMEGA programs are UTF-8 text files with the extension **`.omega`**.
- Run a program with:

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
| number | shortest decimal form; no trailing `.0`      | `50`, `3.5`, `0.25`, `-4`    |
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

| Keyword     | Status                                   |
| ----------- | ---------------------------------------- |
| `create`    | supported: variable declaration          |
| `display`   | supported: output                        |
| `when`      | reserved for a future milestone          |
| `otherwise` | reserved for a future milestone          |
| `repeat`    | reserved for a future milestone          |
| `define`    | reserved for a future milestone          |
| `return`    | reserved for a future milestone          |

Reserved keywords cannot be used as variable names, so programs written
today will keep working when those features arrive. Using one gives:

```
SyntaxError: 'when' is a reserved keyword that is not supported yet
```

## Values

OMEGA milestone 1 has two kinds of values: **numbers** and **strings**.

### Number literals

- Written as digits, optionally followed by `.` and more digits:
  `10`, `0`, `3.14`, `007` (equals `7`).
- A `.` must be followed by a digit: `3.` is an error. `.5` is not valid
  either; write `0.5`.
- There is no exponent notation (`1e3`) and no separators (`1_000`).
- Negative numbers are written with unary minus: `-5`.
- All numbers are double-precision floating point.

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

### Arithmetic rules

- `+ - * /` and unary `-` work on **numbers only**. Using them with a
  string is a runtime error. (String concatenation is not part of
  milestone 1.)
- `/` is true division: `7 / 2` is `3.5`.
- Dividing by zero is a runtime error.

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
caret under the problem:

```
SyntaxError: Expected ')' to close '(' opened at line 2, column 13 but found end of line
 --> examples/errors/syntax-error.omega:2:19
  |
2 | display x * (2 + 3
  |                   ^
```

### Syntax errors

Found before the program runs; **nothing is printed** when there is a
syntax error anywhere in the file.

| Situation                         | Example                |
| --------------------------------- | ---------------------- |
| Unknown character                 | `display 5 @ 2`        |
| Unterminated string               | `display "hello`       |
| Unknown escape in string          | `display "a\q"`        |
| Malformed number                  | `create x = 3.`, `12abc` |
| Line doesn't start with a statement keyword | `x = 5`      |
| Missing name, `=`, or value       | `create = 5`, `create x 5`, `create x =` |
| Keyword used as a name            | `create display = 1`   |
| Missing operand                   | `display 1 +`          |
| Unbalanced parentheses            | `display (1 + 2`, `display 1)` |
| Two statements on one line        | `display 1 display 2`  |
| Reserved keyword used             | `when x`               |

### Runtime errors

Found while the program runs; lines printed **before** the error stay
printed.

| Situation                         | Example                          |
| --------------------------------- | -------------------------------- |
| Undeclared variable               | `display missing`                |
| Variable declared twice           | `create x = 1` then `create x = 2` |
| Arithmetic on a string            | `display "a" + 1`                |
| Division by zero                  | `display 10 / 0`                 |

### Command-line exit codes

| Code | Meaning                                                |
| ---- | ------------------------------------------------------ |
| 0    | program ran successfully                               |
| 1    | syntax or runtime error in the OMEGA program           |
| 2    | usage error: no file, wrong extension, file not found  |
