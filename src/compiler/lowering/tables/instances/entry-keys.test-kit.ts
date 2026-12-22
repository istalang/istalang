/**
 * What a Definition's instances are known by across builds, read off it: their keys, their
 * fingerprints and what their frames keep.
 */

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

/**
 * What a frame of each ista instance keeps at each of its parks, by the instance's key: each keep's
 * key, and its type spelled by keys, but for a shared entry's, whose registers state one member's.
 */
export function keptByInstance(definition: Definition): ReadonlyMap<bigint, readonly string[]> {
  const { functions, functionKeys, typeKeys, dictionaries, dictionaryKeys } = definition;
  const byKey = (_: string, part: unknown) =>
    typeof part === 'object' && part !== null && 'type' in part && typeof part.type === 'number'
      ? { ...part, type: String(typeKeys[part.type]) }
      : part;
  const keptIn = (index: number, typed: boolean) => {
    const entry = functions[index];
    return entry?.kind !== 'code' || entry.mode !== 'ista'
      ? undefined
      : entry.instructions
          .flatMap((each) =>
            each.kind === 'park'
              ? each.keeps.map(({ register, key }) =>
                  [
                    each.site,
                    key,
                    typed ? JSON.stringify(entry.registers[register], byKey) : '',
                  ].join(' '),
                )
              : [],
          )
          .toSorted();
  };
  const shared = new Set(dictionaries.map((dictionary) => dictionary.function));
  const rows = [
    ...functionKeys.map((key, at) => [key, shared.has(at) ? undefined : keptIn(at, true)] as const),
    ...dictionaryKeys.map(
      (key, at) => [key, keptIn(dictionaries[at]?.function ?? -1, false)] as const,
    ),
  ];
  return new Map(rows.flatMap(([key, kept]) => (kept === undefined ? [] : [[key, kept] as const])));
}
