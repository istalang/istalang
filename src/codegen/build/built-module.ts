/**
 * The module `ista build` writes: the runtime library's `program` over the Definition, as the text
 * definition/definition.ts embeds it, and the program's code as a function of the module, which
 * the run instantiates (runtime/run/compiled/instantiation.ts). Being code, not text, it is parsed
 * with the module, and a page whose policy forbids evaluating text runs it.
 *
 * - A debug build maps each line of its code to the instruction it runs, which traces read.
 * - A release build (§17.3) embeds its Definition without what only traces and messages read
 *   (codegen/build/release.ts), maps no lines, and is minified (swc): its traces are empty (§12).
 */

import { minifySync } from '@swc/core';
import {
  type EncodedDefinition,
  embeddedText,
  encodeDefinition,
} from '../../definition/definition.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { emitProgram } from '../emit.ts';
import { releaseDefinition } from './release.ts';

/** The module of a debug build of `definition`, its code mapping its lines to instructions. */
export function builtModule(definition: Definition): string {
  const encoded = encodeDefinition(definition);
  const { body, lines } = emitProgram(definition);
  return moduleOf(encoded, `{ lines: ${JSON.stringify(lines)}, ${instantiator(body)} }`);
}

/** The module of a release build of `definition`. */
export function releaseModule(definition: Definition): string {
  const encoded = encodeDefinition(releaseDefinition(definition));
  const { body } = emitProgram(encoded.definition);
  return minified(moduleOf(encoded, `{ ${instantiator(body)} }`));
}

/** `text`, an ES module's, minified: names mangled and code compressed. */
function minified(text: string): string {
  return minifySync(text, { module: true, compress: true, mangle: true }).code;
}

function instantiator(body: string): string {
  return `instantiate: function (rt) {\n${body}\n}`;
}

function moduleOf(encoded: EncodedDefinition, code: string): string {
  const text = JSON.stringify(embeddedText(encoded));
  return `import { program } from "istalang/live";\n\nexport default program(${text}, ${code});\n`;
}
