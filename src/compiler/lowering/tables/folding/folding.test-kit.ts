/**
 * What folding tests read of a compiled program: which entries its instances share, and the
 * names of entries, so a test states what folds without spelling a Definition's tables.
 */

import type { Definition } from '../../../../definition/tables/index.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';

/** The Definition of a program whose `main` gives `result` by `body`, beside `declarations`. */
export function definitionOf(result: string, body: string, declarations: string): Definition {
  return compiledEncoded(
    lines(
      declarations,
      "import * as runtime from '/std/runtime'",
      `live async fn main() -> ${result}: await runtime.run(runtime.id()) _main()`,
      `ista async fn _main() -> ${result}:`,
      ...body.split('\n').map((line) => `  ${line}`),
    ),
  ).definition;
}

/** The names of `definition`'s entries a dictionary is of, each with how many it has. */
export function sharedEntries(definition: Definition): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { function: shared } of definition.dictionaries) {
    const name = definition.functions[shared]?.name ?? '';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/** The names of `definition`'s entries starting with `prefix`. */
export function entriesNamed(definition: Definition, prefix: string): string[] {
  return definition.functions.flatMap(({ name }) => (name?.startsWith(prefix) ? [name] : []));
}
