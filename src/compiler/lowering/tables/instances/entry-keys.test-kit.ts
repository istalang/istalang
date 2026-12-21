/** What a Definition's instances are known by across builds, read off it: their keys and fingerprints. */

import type { Definition } from '../../../../definition/tables/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';

/** Each instance a program persists by key: an entry, or a shared entry's dictionaries' members. */
function persistedInstances({
  functions,
  functionKeys,
  dictionaries,
  dictionaryKeys,
}: Definition): readonly (readonly [key: bigint, fingerprint: bigint | undefined])[] {
  const keyOf = (keys: readonly bigint[], at: number) =>
    keys[at] ?? unreachable('Every instance has a key.');
  const shared = new Set(dictionaries.map((dictionary) => dictionary.function));
  return [
    ...functions.flatMap((entry, at) =>
      shared.has(at)
        ? []
        : [
            [
              keyOf(functionKeys, at),
              entry.kind === 'code' ? entry.fingerprint : undefined,
            ] as const,
          ],
    ),
    ...dictionaries.map(({ fingerprint }, at) => [keyOf(dictionaryKeys, at), fingerprint] as const),
  ];
}

/** The keys a program persists instances by. */
export function persistedKeys(definition: Definition): ReadonlySet<bigint> {
  return new Set(persistedInstances(definition).map(([key]) => key));
}

/** The fingerprint of each ista instance, by its key. */
export function persistedFingerprints(definition: Definition): ReadonlyMap<bigint, bigint> {
  return new Map(
    persistedInstances(definition).flatMap(([key, fingerprint]) =>
      fingerprint === undefined ? [] : [[key, fingerprint] as const],
    ),
  );
}
