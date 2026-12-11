# OMEGA

OMEGA is an original general-purpose interpreted programming language,
implemented in JavaScript for Node.js.

```omega
create name = "OMEGA"
create number = 10
create result = number * 5
display name
display result
```

```
$ node src/index.js examples/hello.omega
OMEGA
50
```

## Status: Milestone 2

Supported today:

- Numbers, strings (`"text"`) and booleans (`true`, `false`)
- Variables: `create x = …`, and `change x = …` to update them
- Arithmetic `+ - * /`, joining text with `&`, comparisons
  `== != < <= > >=`, and `and` / `or` / `not`
- Output with `display`
- Decisions: `when … otherwise when … otherwise … end`
- Loops: `repeat 3 times … end` and `repeat while … end`
- Functions: `define name(a, b) … return … end`, including recursion
- Comments: `// …`
- Syntax and runtime errors that show line, column and the source line,
  plus the chain of function calls for errors inside functions

```omega
define greet(name)
  display "Hello, " & name & "!"
end

create count = 1
repeat while count <= 3
  greet("friend " & count)
  change count = count + 1
end
```

See [docs/SYNTAX.md](docs/SYNTAX.md) for the full language and
`examples/` for more programs.

## Desktop app

OMEGA also comes as a desktop editor (Electron) with syntax
highlighting, a Run button, and errors marked in the code. It can be
built as a Windows `.exe`:

```bash
npm install
```

```bash
npm run desktop
```

```bash
npm run dist:win
```

See [docs/DESKTOP.md](docs/DESKTOP.md) for features, shortcuts and build
notes.

## Requirements

- Node.js 18 or newer. The command-line interpreter has no npm
  dependencies; `npm install` is only needed for the desktop app.

## Usage

```bash
node src/index.js examples/hello.omega
```

```bash
node src/index.js --help
```

Exit codes: `0` success, `1` error in the OMEGA program, `2` usage error.

## Tests

```bash
npm test
```

## Documentation

- [docs/SYNTAX.md](docs/SYNTAX.md): language reference covering all
  implemented syntax, the grammar and the error catalogue
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the interpreter is
  built and how to add a feature
- [docs/DESKTOP.md](docs/DESKTOP.md): the desktop app
