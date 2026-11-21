/**
 * The keys the algebra knows types and questions by, and the one order it lists types in.
 *
 * - A type's identity key (../identity/type-keys.ts) reads no program's rules. A question's key is
 *   its positive and negative types' keys as two sets, so a question is one whatever order its
 *   types came in.
 * - An identity key numbers declarations by when their modules were first keyed, which differs
 *   between runs, so it orders nothing (note 3: never a creation counter). The algebra lists types
 *   by a key spelling each declaration by its module and name instead, unions' members sorted
 *   (`stableKeyOf`), the identity key ordering only declarations of one name in one module.
 * - A question walks its types in that order wherever it lists them (`canonical`): its positives
 *   and negatives, a union's members, a meet's parts. So one question walks its parts alike in
 *   every run, however it was asked or spelled, and stops at its search's cap alike (Rule 2).
 * - A printed meet or `any` type lists its parts in the same order (`byKey`).
 */

import { memo } from '../../../../foundation/structures/memo.ts';
import { type IdentitySpelling, typeKeys } from '../identity/type-keys.ts';
import type { ParameterKey, Type } from '../type/index.ts';
import { typeChildren } from '../type/type-children.ts';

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

/** Declarations spelled by their module and name, the same in every run (the banner). */
const namedIdentities: IdentitySpelling = {
  entity: (entity) => `${entity.module}.${entity.declaration.name.text}`,
  trait: (trait) => trait.name.text,
  parameter: (type, key) =>
    `'${nameOf(type.declaration)}${type.within === undefined ? '' : ` in ${key(type.within)}`}`,
  unreduced: (type, key) => `${type.kind}(${typeChildren(type).map(key).join(',')})`,
};

/** How a type parameter's key is written, as far as a name tells it: else by its kind. */
function nameOf(declaration: ParameterKey): string {
  return 'name' in declaration ? declaration.name.text : declaration.kind;
}

const stableKeys = new WeakMap<Type, string>();

/** `type`'s key with each declaration spelled by its module and name (the banner). */
function stableKeyOf(type: Type): string {
  return memo(stableKeys, type, () => typeKeys.keyWith(type, namedIdentities, stableKeyOf));
}

/** Two types in the listing order (the banner). */
export function byKey(first: Type, second: Type): number {
  return ordinal(stableKeyOf(first), stableKeyOf(second)) || ordinal(keyOf(first), keyOf(second));
}

/** `types` in the listing order, each type once (the banner). */
export function canonical(types: readonly Type[]): readonly Type[] {
  const keys = new Set<string>();
  return [...types].sort(byKey).filter((type) => {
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
