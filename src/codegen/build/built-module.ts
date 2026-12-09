/**
 * The module `ista build` writes: the runtime library's `program` over the tables its run reads, as
 * definition/tables/run-tables.ts embeds them, and the program's code as a function of the module,
 * which the run instantiates (runtime/run/compiled/instantiation.ts). Being code, not text, it is
 * parsed with the module, and a page whose policy forbids evaluating text runs it.
 *
 * - A debug build keeps the code's debug information (../program-debug.ts), which traces read.
 * - A release build (§17.3) keeps none, and is minified (swc): its traces are empty (§12). Its
 *   tables are the debug build's, so both builds of a program are one program, of one hash.
 */

import { minifySync } from '@swc/core';
import type { Definition } from '../../definition/tables/index.ts';
import { embeddedText, runTablesOf } from '../../definition/tables/run-tables.ts';
import { emitProgram } from '../emit.ts';

/** The module of a debug build of `definition`, its code keeping its debug information. */
export function builtModule(definition: Definition): string {
  const { body, debug } = emitProgram(definition);
  return moduleOf(definition, `{ debug: ${JSON.stringify(debug)}, ${instantiator(body)} }`);
}

/** The module of a release build of `definition`. */
export function releaseModule(definition: Definition): string {
  const { body } = emitProgram(definition);
  return minified(moduleOf(definition, `{ ${instantiator(body)} }`));
}

/**
 * `text`, an ES module's, minified: names mangled and code compressed, every function keeping the
 * parameters it declares, which a plain entry's arity is (codegen/calling-convention.ts).
 */
function minified(text: string): string {
  return minifySync(text, {
    module: true,
    // biome-ignore lint/style/useNamingConvention: swc's option name.
    compress: { keep_fargs: true },
    mangle: true,
  }).code;
}

function instantiator(body: string): string {
  return `instantiate: function (rt) {\n${body}\n}`;
}

function moduleOf(definition: Definition, code: string): string {
  const text = JSON.stringify(embeddedText(runTablesOf(definition)));
  return `import { program } from "istalang/live";\n\nexport default program(${text}, ${code});\n`;
}
