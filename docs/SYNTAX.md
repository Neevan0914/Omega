# OMEGA Language Reference — Milestone 2

This document describes **everything OMEGA supports today**. Anything not
listed here is not part of the language yet.

Contents: [source files](#source-files) · [program structure](#program-structure)
· [comments](#comments) · [variables](#variables-create-and-change)
· [display](#display) · [decisions](#decisions-when--otherwise)
· [loops](#loops-repeat) · [functions](#functions-define-and-return)
· [values](#values) · [expressions](#expressions) · [scope](#scope)
· [limits](#limits) · [keywords](#keywords) · [grammar](#grammar)
· [errors](#errors)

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

A program is a sequence of **statements, one per line**, run from top to
bottom.

- A statement ends at the end of its line (or the end of the file).
- Blank lines are allowed anywhere and are ignored.
- Spaces and tabs between tokens are ignored; **indentation has no
  meaning**. Indenting the inside of blocks is recommended for
  readability.
- Both `\n` (Unix) and `\r\n` (Windows) line endings are accepted.
- Two statements on the same line are a syntax error, and a statement
  cannot continue onto the next line.
- `when`, `repeat` and `define` start a **block**: the statements on the
  following lines, up to a line with `end`.

## Comments

`//` starts a comment: everything from there to the end of the line is
ignored. Inside a string, `//` is ordinary text.

```omega
// Work out the total
create total = 10 * 3   // price times quantity
display "http://example.com"   // prints the whole address
```

## Variables: `create` and `change`

```
create <name> = <expression>
change <name> = <expression>
```

`create` makes a new variable. `change` gives an existing variable a new
value.

```omega
create score = 0
change score = score + 10
display score            // 10
```

- A variable must be created before it is used or changed.
- `create` refuses a name that already exists in the same function (or at
  the top level), so you cannot accidentally make a second variable with
  the same name. Use `change` instead. See [scope](#scope).
- A variable can hold any kind of value, and `change` may give it a
  different kind: `change score = "done"`.
- A `create` cannot refer to its own variable: `create x = x + 1` is an
  error, because `x` does not exist yet while its value is computed.

## `display`

```
display <expression>
```

Evaluates the expression and prints the result on its own line.

| Value    | Printed as                                    | Example                           |
| -------- | --------------------------------------------- | --------------------------------- |
| number   | plain decimal, never exponent notation; no trailing `.0` | `50`, `3.5`, `-4`, `0.0000001`, `100000000000000000000000` |
| string   | its characters, without quotes                | `OMEGA`                           |
| boolean  | `true` or `false`                             | `true`                            |
| function | `<function name>`                             | `<function area>`                 |

## Decisions: `when` / `otherwise`

```
when <condition>
  …
otherwise when <condition>      (any number of these, optional)
  …
otherwise                       (optional, must come last)
  …
end
```

The first branch whose condition is `true` runs; the rest are skipped. If
none is true, the `otherwise` block runs (if there is one).

```omega
create temperature = 23

when temperature >= 30
  display "Hot"
otherwise when temperature >= 20
  display "Warm"          // this one runs
otherwise
  display "Cold"
end
```

- The condition is on the same line as `when`; the block starts on the
  next line. One `end` closes the whole `when … otherwise … end`.
- **A condition must be `true` or `false`.** OMEGA does not treat numbers
  or text as true or false: `when count` is a runtime error; write
  `when count > 0`.

## Loops: `repeat`

```
repeat <count> times          repeat while <condition>
  …                             …
end                           end
```

`repeat … times` runs its block a fixed number of times. The count is
worked out once, before the loop starts, and must be a whole number that
is 0 or more.

```omega
repeat 3 times
  display "Hip hip hooray!"
end
```

`repeat while` runs its block for as long as the condition is `true`,
checking it before each run. The condition must be `true` or `false`.

```omega
create countdown = 3
repeat while countdown > 0
  display countdown       // 3, 2, 1
  change countdown = countdown - 1
end
```

A `repeat while` whose condition never becomes `false` runs forever. Stop
it with **Ctrl+C** on the command line, or the **Stop** button in the
desktop app.

## Functions: `define` and `return`

```
define <name>(<parameter>, <parameter>, …)
  …
end
```

`define` creates a function. Call it with its name and arguments in
parentheses, either as a value in an expression or on its own line:

```omega
define area(width, height)
  return width * height
end

define greet(name)
  display "Hello, " & name & "!"
end

display area(8, 5)        // 40
greet("Ada")              // Hello, Ada!
```

- `return <value>` ends the function and gives back the value.
  A bare `return` ends it without a value, and so does reaching `end`.
- A function that gives back no value can only be called on its own
  line; using it as a value (`display greet("Ada")`) is a runtime error.
- A call must pass exactly as many arguments as the function has
  parameters. Arguments are worked out left to right before the call.
- `return` can only appear inside a `define`.
- A function must be defined (its `define` line must have run) before it
  is called.
- Functions can call themselves (recursion), up to 1000 calls deep:

  ```omega
  define factorial(n)
    when n <= 1
      return 1
    end
    return n * factorial(n - 1)
  end
  display factorial(10)   // 3628800
  ```

- Functions are values: a function's name can be stored in a variable,
  passed to another function, and compared with `==`. `display area`
  shows `<function area>`.
- A function can be defined inside another function, and can then use
  the outer function's parameters and variables.

## Values

OMEGA has four kinds of values: **numbers**, **strings** (text),
**booleans** (`true` / `false`) and **functions**.

### Numbers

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
  `display 0.1 + 0.2` prints `0.30000000000000004`, so
  `0.1 + 0.2 == 0.3` is `false`.

### Strings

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

### Booleans

`true` and `false`. Comparisons produce them, and `when`, `repeat while`,
`and`, `or` and `not` need them.

## Expressions

| Form                        | Meaning                                  | Works on           |
| --------------------------- | ---------------------------------------- | ------------------ |
| `42`, `"text"`, `true`      | literal                                  |                    |
| `name`                      | value of a variable                      |                    |
| `name(a, b)`                | call a function                          | functions          |
| `( expr )`                  | grouping                                 |                    |
| `- x`                       | negation                                 | numbers            |
| `a * b`, `a / b`            | multiplication, division                 | numbers            |
| `a + b`, `a - b`            | addition, subtraction                    | numbers            |
| `a & b`                     | join as text                             | numbers, strings, booleans |
| `a == b`, `a != b`          | equal, not equal                         | any values         |
| `a < b`, `a <= b`, `a > b`, `a >= b` | ordering                        | numbers            |
| `not x`                     | true becomes false and vice versa        | booleans           |
| `a and b`                   | true if both are true                    | booleans           |
| `a or b`                    | true if either is true                   | booleans           |

### Precedence (highest first)

1. Parentheses `( )` and function calls
2. Unary minus `-`
3. `*` `/` (left to right)
4. `+` `-` (left to right)
5. `&` (left to right)
6. Comparisons `==` `!=` `<` `<=` `>` `>=` (cannot be chained)
7. `not`
8. `and` (left to right)
9. `or` (left to right)

```omega
display 2 + 3 * 4               // 14
display (2 + 3) * 4             // 20
display "Total: " & 1 + 2       // Total: 3   (the maths happens first)
display 1 + 1 == 2              // true
display not 1 > 2 and 3 > 2     // true      ((not (1 > 2)) and (3 > 2))
```

### Arithmetic

- `+ - * /` and unary `-` work on **numbers only**. `+` does not join
  text; use `&`.
- `/` is true division: `7 / 2` is `3.5`.
- Dividing by zero is a runtime error.
- A result too large to store (beyond about 1.8 × 10³⁰⁸) is a runtime
  error. OMEGA never produces `Infinity` or `NaN`.

### Joining text: `&`

`&` turns both sides into text and joins them: numbers as `display` would
show them, booleans as `true` / `false`. Functions cannot be joined.

```omega
create age = 36
display "Age: " & age           // Age: 36
display 1 & 2                   // 12
display "Ready: " & (age > 18)  // Ready: true
```

### Comparisons

- `==` and `!=` work on any values. Values of different kinds are never
  equal: `5 == "5"` is `false`.
- `<`, `<=`, `>`, `>=` work on numbers only.
- Comparisons cannot be chained: write `a < b and b < c`, not `a < b < c`.
- `=` is not a comparison: `when x = 5` is a syntax error that suggests
  `==`.

### `and`, `or`, `not`

- Both sides must be `true` or `false`.
- The right side is only worked out when needed: in `false and …` and
  `true or …` it is skipped. So `x != 0 and 10 / x > 1` never divides by
  zero.

## Scope

Where a variable can be used:

- **Top level**: variables created outside any block or function can be
  used everywhere below, including inside functions.
- **Blocks** (`when`, `repeat`): a variable created inside a block exists
  only until that block's `end`. Each run of a loop's block starts fresh.
  A block can use and `change` variables from outside it.
- **Functions**: each call has its own variables: its parameters and
  whatever it creates. They disappear when the call ends. A function can
  use and `change` top-level variables.

`create` refuses a name that already exists in the current function (or
top level), including its enclosing blocks. This catches a common
mistake:

```
create total = 0
repeat 3 times
  create total = total + 1     // RuntimeError: Variable 'total' is already declared.
end                            //   To give it a new value, use 'change total = …'
```

A function's parameters and its own variables may reuse names of
top-level variables; inside the function, the function's own variable is
used.

## Limits

| Limit | Value | When exceeded |
| --- | --- | --- |
| Nesting of parentheses, unary `-`, `not`, call arguments and blocks | 256 levels | syntax error |
| Function calls inside function calls (recursion) | 1000 calls | runtime error |

Long chains such as `1 + 2 + 3 + …` or many statements in a row are not
nesting and have no limit. In the desktop app each program may use up to
512 MB of memory, and output shows at most 10,000 lines per run.

## Names (identifiers)

- Start with a letter (`a`–`z`, `A`–`Z`) or underscore `_`.
- Continue with letters, digits (`0`–`9`) or underscores.
- Are **case-sensitive**: `total` and `Total` are different variables.
- Cannot be a keyword.

Valid: `name`, `_tmp`, `value2`, `totalPrice`, `ending`
Invalid: `2fast`, `my-name`, `display`, `end`

Variables and functions share the same names: a function named `area`
and a variable named `area` cannot exist in the same scope.

## Keywords

Keywords are lowercase and case-sensitive (`End` is an ordinary name).
None of them can be used as a name.

| Keyword | Used in |
| --- | --- |
| `create`, `change` | variables |
| `display` | output |
| `when`, `otherwise`, `end` | decisions (`end` closes every block) |
| `repeat`, `times`, `while` | loops |
| `define`, `return` | functions |
| `and`, `or`, `not` | logic |
| `true`, `false` | boolean values |

Words that only contain a keyword are fine: `ending`, `notes`, `order`,
`whenever`.

```
create end = 5
```
```
SyntaxError: 'end' is a keyword and cannot be used as a variable name
 --> program.omega:1:8
  |
1 | create end = 5
  |        ^
```

OMEGA can also **reserve** a keyword for a future feature: it then
cannot be used as a name, and a statement starting with it reports
`NotImplementedError: '<word>' is recognized, but <feature> are not
implemented yet`. No keyword is reserved at the moment.

## Grammar

```
program        → body EOF
body           → { NEWLINE } { statement ( NEWLINE { NEWLINE } | EOF ) }
statement      → createStmt | changeStmt | displayStmt | whenStmt
               | repeatStmt | defineStmt | returnStmt | callStmt
createStmt     → "create" IDENTIFIER "=" expression
changeStmt     → "change" IDENTIFIER "=" expression
displayStmt    → "display" expression
whenStmt       → "when" expression NEWLINE body
                 { "otherwise" "when" expression NEWLINE body }
                 [ "otherwise" NEWLINE body ] "end"
repeatStmt     → "repeat" ( expression "times" | "while" expression )
                 NEWLINE body "end"
defineStmt     → "define" IDENTIFIER "(" [ IDENTIFIER { "," IDENTIFIER } ] ")"
                 NEWLINE body "end"
returnStmt     → "return" [ expression ]          (only inside define)
callStmt       → call

expression     → or
or             → and { "or" and }
and            → not { "and" not }
not            → "not" not | comparison
comparison     → join [ ( "==" | "!=" | "<" | "<=" | ">" | ">=" ) join ]
join           → additive { "&" additive }
additive       → multiplicative { ( "+" | "-" ) multiplicative }
multiplicative → unary { ( "*" | "/" ) unary }
unary          → "-" unary | primary
primary        → NUMBER | STRING | "true" | "false" | call | IDENTIFIER
               | "(" expression ")"
call           → IDENTIFIER "(" [ expression { "," expression } ] ")"
```

A body inside a block ends at the `end` (or `otherwise`) that closes it.
Comments (`//` to end of line) are removed before parsing.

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

A runtime error inside a function also lists the calls that led to it,
innermost first (repeated identical calls are shown once with a count):

```
RuntimeError: Division by zero
 --> average.omega:2:12
  |
2 |   return a / b
  |            ^
  = in 'divide', called from average.omega:5:10
  = in 'average', called from average.omega:7:9
```

### Syntax errors

Found before the program runs; **nothing is printed** when there is a
syntax error anywhere in the file.

| Situation | Example |
| --- | --- |
| Unknown character | `display 5 @ 2` |
| Character from another language (with a hint) | `#` (comments use `//`), `!x` (use `not`), `{ }` `:` (blocks use `end`), `;` |
| Invisible character (shown by code, e.g. `U+00A0 (no-break space)`) | a pasted non-breaking space |
| Curly quotes instead of `"` | `display “hi”` |
| Unterminated string / unknown escape | `display "hello`, `display "a\q"` |
| Malformed or too-large number | `create x = 3.`, `12abc`, a 400-digit literal |
| Line doesn't start with a statement | `x + 5`; `x = 5` (suggests `create` / `change`) |
| Missing name, `=`, or value | `create = 5`, `change x 5`, `create x =` |
| Keyword used as a name | `create end = 1`, `display while` |
| `=` used to compare | `when x = 5` (suggests `==`) |
| Chained comparison | `1 < x < 3` |
| Missing operand | `display 1 +`, `display not` |
| Unbalanced parentheses or call | `display (1 + 2`, `display f(1, 2` |
| Block without `end` (reported at the opening keyword) | `when x > 1` … end of file |
| `end` / `otherwise` without a block | `end` on its own |
| More after the final `otherwise` | `otherwise` … `otherwise` |
| Condition and block on one line | `when x > 1 display x` |
| `repeat` without `times` / `while` | `repeat 3`, `repeat` |
| Bad function header | `define f`, `define f(a b)`, `define f(a, a)` |
| `return` outside a function | `return 5` at the top level |
| Two statements on one line | `display 1 display 2` |
| Nested more than 256 levels | `display ((((…1…))))` |

### Runtime errors

Found while the program runs; lines printed **before** the error stay
printed.

| Situation | Example |
| --- | --- |
| Undeclared variable | `display missing`, `change missing = 1` |
| Name already declared (suggests `change`) | `create x = 1` then `create x = 2` |
| Arithmetic on non-numbers (suggests `&` for text) | `display "Age: " + 36` |
| Division by zero | `display 10 / 0` |
| Result too large to store | `display big * big` (big = 10²⁰⁰) |
| Condition is not `true` / `false` | `when 1`, `repeat while "yes"` |
| `and` / `or` / `not` on non-booleans | `display 1 and true` |
| Ordering non-numbers | `display "a" < "b"` |
| Bad repeat count | `repeat 2.5 times`, `repeat -1 times` |
| Function not defined, or not a function | `greet()` before `define greet`, `x()` |
| Wrong number of arguments | `add(1)` for `define add(a, b)` |
| Using a function that returned nothing | `display greet("Ada")` |
| Joining a function | `display "x" & area` |
| Too many nested calls | a function that always calls itself |

### Command-line exit codes

| Code | Meaning |
| ---- | ------- |
| 0    | program ran successfully |
| 1    | syntax, not-implemented or runtime error in the OMEGA program |
| 2    | usage error: no file, unknown option, more than one file, wrong extension, file not found |
| 70   | internal error: a bug in OMEGA itself |
