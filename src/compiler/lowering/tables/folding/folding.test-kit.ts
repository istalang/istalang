/**
 * What folding tests read of a compiled program: which entries its instances share, and the
 * names of entries, so a test states what folds without spelling a Definition's tables.
 */

import type { Definition } from '../../../../definition/tables/index.ts';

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
