/**
 * Preload hook used by the mutation runner. When MUTANT_FILE / MUTANT_FIND /
 * MUTANT_REPLACE / MUTANT_OFFSET are set, MUTANT_FIND at character offset
 * MUTANT_OFFSET of that source file's compiled JavaScript is replaced as the
 * module loads (the runner picks an offset on a code line, never a comment).
 * Source files on disk are never modified.
 *
 * Must be required AFTER support/register.cjs so it sees sucrase's output.
 */
const Module = require('module');
const path = require('path');

const target = process.env.MUTANT_FILE && path.resolve(process.env.MUTANT_FILE);
if (target) {
  const find = process.env.MUTANT_FIND;
  const replace = process.env.MUTANT_REPLACE;
  const offset = Number(process.env.MUTANT_OFFSET);
  const load = Module._extensions['.ts'];
  Module._extensions['.ts'] = function (mod, filename) {
    if (path.resolve(filename) !== target) return load(mod, filename);
    const compile = mod._compile;
    mod._compile = function (code, name) {
      mod._compile = compile;
      if (code.substr(offset, find.length) !== find) {
        throw new Error(`Mutant not applicable: "${find}" not at offset ${offset} in ${filename}`);
      }
      return compile.call(this, code.slice(0, offset) + replace + code.slice(offset + find.length), name);
    };
    return load(mod, filename);
  };
}
