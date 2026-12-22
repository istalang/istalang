/**
 * The module `ista build` writes: the runtime library's `program` over the tables its run reads, as
 * definition/run/run-tables.ts embeds them, and the program's code as a function of the module,
 * which the run instantiates (runtime/run/compiled/instantiation.ts). Both are code, not text:
 * parsed with the module, so a start runs no decoder of its own, and a page whose policy forbids
 * evaluating text runs it.
 *
 * - A debug build keeps the code's debug information (../program-debug.ts), which traces read.
 * - A release build (§17.3) keeps none, and is minified (swc): its traces are empty (§12). Its
 *   tables are the debug build's, so both builds of a program are one program, of one hash. Its
 *   registers share JavaScript names where they never hold values at once (../registers/names.ts),
 *   as code compiled in process does: swc's mangling names variables but never merges them, and a
 *   large entry's hundreds of variables would take two-letter names that compress poorly. A debug
 *   build names each by its index, for its reader.
 */

import { minifySync } from '@swc/core';
import { keyedTablesOf } from '../../definition/run/program-identity.ts';
import { type EmbeddedTables, runTablesFormat } from '../../definition/run/run-tables.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { emitProgram } from '../emit.ts';
import { literal } from '../literal.ts';

/**
 * The module of a debug build of `definition`, its code keeping its debug information and naming
 * each register by its index, as the IR does.
 */
export function builtModule(definition: Definition): string {
  const { body, debug } = emitProgram(definition, { naming: 'indexed' });
  return moduleOf(definition, `{ debug: ${JSON.stringify(debug)}, ${instantiator(body)} }`);
}

/** The module of a release build of `definition`. */
export function releaseModule(definition: Definition): string {
  const { body } = emitProgram(definition);
  return minified(moduleOf(definition, `{ ${instantiator(body)} }`));
}

/** `text`, an ES module's, minified: names mangled and code compressed. */
function minified(text: string): string {
  return minifySync(text, { module: true, compress: true, mangle: true }).code;
}

function instantiator(body: string): string {
  return `instantiate: function (rt) {\n${body}\n}`;
}

function moduleOf(definition: Definition, code: string): string {
  const tables = literal(embeddedOf(definition));
  return `import { program } from "istalang/live";\n\nexport default program(${tables}, ${code});\n`;
}

/** What a built module embeds of `definition`. */
export function embeddedOf(definition: Definition): EmbeddedTables {
  const { name, version } = runTablesFormat;
  return { format: name, version, ...keyedTablesOf({ definition }) };
}
