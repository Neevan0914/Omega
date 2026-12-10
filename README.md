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

## Status: Milestone 1

Supported today:

- String literals (`"text"`) and number literals (`10`, `3.14`)
- Variable declarations (`create x = ...`) and variable references
- Arithmetic: `+ - * /`, unary `-`, parentheses
- Output with `display`
- Syntax and runtime errors that show line, column and the source line

Planned for later milestones (these keywords are already reserved):
`when` / `otherwise` conditions, `repeat` loops, `define` functions and
`return`.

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
