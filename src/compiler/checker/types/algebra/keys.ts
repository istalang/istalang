/**
 * The keys the algebra knows types and questions by: a type's identity key
 * (../identity/type-keys.ts), which reads no program's rules, and a question's, its positive and
 * negative types' keys as two sets, so a question is one whatever order its types came in; and the
 * order it lists types in.
 */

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

/**
 * Two types in the one order the algebra lists types in: as they read, then by key. A key numbers
 * declarations by when their modules were first keyed, which differs between runs, so it orders only
 * types reading alike, and a printed meet or `any` type reads the same in every run.
 */
export function byKey(first: Type, second: Type): number {
  return ordinal(typeText(first), typeText(second)) || ordinal(keyOf(first), keyOf(second));
}

/** Two strings in UTF-16 code unit order. */
function ordinal(first: string, second: string): number {
  if (first === second) {
    return 0;
  }
  return first < second ? -1 : 1;
}
