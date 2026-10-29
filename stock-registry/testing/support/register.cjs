/**
 * Preloaded with `node -r` before every test file.
 *  - sucrase/register compiles .ts/.tsx on the fly (same loader `npm test` uses)
 *  - `@/...` imports (tsconfig "paths") resolve to src/, as they do under Next.js
 */
require('sucrase/register');

const Module = require('module');
const path = require('path');

const SRC = path.resolve(__dirname, '../../src');
const resolve = Module._resolveFilename;

Module._resolveFilename = function (request, ...rest) {
  if (request.startsWith('@/')) {
    request = path.join(SRC, request.slice(2));
  }
  return resolve.call(this, request, ...rest);
};
