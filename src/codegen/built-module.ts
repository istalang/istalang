/**
 * The module `ista build` writes: the runtime library's `program` over the Definition, as the text
 * definition/definition.ts embeds it, and the program's code as a function of the module, which
 * the run instantiates (runtime/run/compiled/instantiation.ts). Being code, not text, it is parsed
 * with the module, and a page whose policy forbids evaluating text runs it.
 */

import { type EncodedDefinition, embeddedText } from '../definition/definition.ts';
import { emitProgram } from './emit.ts';

/** The module of a built program, its code with the instruction each of its lines runs. */
export function builtModule(encoded: EncodedDefinition): string {
  const { body, lines } = emitProgram(encoded.definition);
  const code = `{ lines: ${JSON.stringify(lines)}, instantiate: function (rt) {\n${body}\n} }`;
  return `import { program } from "istalang/live";\n\nexport default program(${JSON.stringify(embeddedText(encoded))}, ${code});\n`;
}
