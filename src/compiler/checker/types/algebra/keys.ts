/**
 * The keys the algebra knows types and questions by, and the one order it lists types in.
 *
 * - A type's identity key (../identity/type-keys.ts) reads no program's rules. A question's key is
 *   its positive and negative types' keys as two sets, so a question is one whatever order its
 *   types came in.
 * - Types list as they read, then by key. A key numbers declarations by when their modules were
 *   first keyed, which differs between runs, so it orders only types reading alike, and a printed
 *   meet or `any` type reads the same in every run.
 * - A question walks its types in identity-key order (`canonical`) wherever it lists them: its
 *   positives and negatives, a union's members, a meet's parts. A question's key is its types'
 *   keys, so one question walks its parts alike, and spends its budget alike, however it was asked
 *   or spelled (Rule 2).
 */

import { memo } from '../../../../foundation/structures/memo.ts';
import { typeKeys } from '../identity/type-keys.ts';
import { typeText } from '../text/type-text.ts';
import type { Type } from '../type/index.ts';

/** The identity key of `type`. */
export function keyOf(type: Type): string {
  return typeKeys.typeKey(type);
}

/** The key of the question whether `pos` without `neg` is empty. */
export function clauseKey(pos: readonly Type[], neg: readonly Type[]): string {
  return JSON.stringify([sortedKeys(pos), sortedKeys(neg)]);
}

function sortedKeys(types: readonly Type[]): readonly string[] {
  return [...new Set(types.map(keyOf))].sort(ordinal);
}

/** Each type's place in the listing order: how it reads, then its key. */
const listingKeys = new WeakMap<Type, string>();

function listingKeyOf(type: Type): string {
  return memo(listingKeys, type, () => `${typeText(type)}\u0000${keyOf(type)}`);
}

/** Two types in the listing order (the banner). */
export function byKey(first: Type, second: Type): number {
  return ordinal(listingKeyOf(first), listingKeyOf(second));
}

/** `types` in identity-key order, each type once (the banner). */
export function canonical(types: readonly Type[]): readonly Type[] {
  const keys = new Set<string>();
  return [...types]
    .sort((first, second) => ordinal(keyOf(first), keyOf(second)))
    .filter((type) => {
      const key = keyOf(type);
      if (keys.has(key)) {
        return false;
      }
      keys.add(key);
      return true;
    });
}

/** Two strings in UTF-16 code unit order. */
function ordinal(first: string, second: string): number {
  if (first === second) {
    return 0;
  }
  return first < second ? -1 : 1;
}
