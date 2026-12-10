#!/usr/bin/env node
'use strict';

/**
 * OMEGA command-line launcher.
 *
 *   node src/index.js examples/hello.omega
 */

const { main } = require('./cli/cli');

process.exitCode = main(process.argv.slice(2), {
  stdout: (text) => process.stdout.write(text + '\n'),
  stderr: (text) => process.stderr.write(text + '\n'),
});
