'use strict';
// Test fixture: a "program" that prints one line, then never finishes.
const { parentPort } = require('node:worker_threads');
parentPort.postMessage({ type: 'output', lines: ['started'] });
for (;;) {
  // spin until terminated
}
