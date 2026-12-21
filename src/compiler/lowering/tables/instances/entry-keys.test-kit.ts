/** What a Definition's instances are known by across builds, read off it: their keys and fingerprints. */

import type { Definition } from '../../../../definition/tables/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';

/**
 * The fingerprint of each instance a program persists, by its key: each entry's own, but a shared
 * one's, whose instances are their dictionaries' members, keyed by theirs (design §1).
 */
export function persistedFingerprints({
  functions,
  functionKeys,
  dictionaries,
  dictionaryKeys,
}: Definition): ReadonlyMap<bigint, bigint> {
  const keyed = (key: bigint | undefined, fingerprint: bigint | undefined) =>
    [
      key ?? unreachable('Every instance has a key.'),
      fingerprint ?? unreachable('Every instance has a fingerprint.'),
    ] as const;
  const shared = new Set(dictionaries.map((dictionary) => dictionary.function));
  return new Map([
    ...functions.flatMap((entry, at) =>
      shared.has(at) ? [] : [keyed(functionKeys[at], entry.fingerprint)],
    ),
    ...dictionaries.map((each, at) => keyed(dictionaryKeys[at], each.fingerprint)),
  ]);
}

/** The keys a program persists instances by. */
export function persistedKeys(definition: Definition): ReadonlySet<bigint> {
  return new Set(persistedFingerprints(definition).keys());
}
