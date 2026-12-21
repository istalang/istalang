/** The keys a persisted number can name, read off a Definition. */

import type { Definition } from '../../../../definition/tables/index.ts';

/**
 * The keys a program persists instances by: each entry's own, but a shared one's, whose instances
 * are their dictionaries' members, keyed by theirs (design §1).
 */
export function persistedKeys(definition: Definition): ReadonlySet<bigint> {
  const shared = new Set(definition.dictionaries.map((dictionary) => dictionary.function));
  const own = definition.functionKeys.filter((_, at) => !shared.has(at));
  return new Set([...own, ...definition.dictionaryKeys]);
}
