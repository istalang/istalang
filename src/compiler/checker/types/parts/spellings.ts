/**
 * Whether two types are one as written (aliases kept) or once their spelling is normalized. A
 * comparison, apart from the walks of type-parts.ts it is built on.
 */

import { mappedItems, sameItems } from '../../../../foundation/structures/equality.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { alreadyMerged, unionMergedBy } from '../identity/identity.ts';
import { typeKeys } from '../identity/type-keys.ts';
import type { Constraint, Type, UnionType } from '../type/index.ts';
import { mapParts } from './type-parts.ts';

/**
 * Whether two types are alike in every part: their spelled keys are equal (identity/type-keys.ts),
 * so they are the same type, written alike at every level, at the same nodes. A checker result
 * computed again is the one before only if its types are alike so (incremental-checking.md §1),
 * since a taken-over result keeps every node its types name.
 */
export function sameNormalFormSpelled(first: Type, second: Type): boolean {
  return first === second || typeKeys.spelledKey(first) === typeKeys.spelledKey(second);
}

/** Whether two answers that may be no type are the same type spelled alike, or both none. */
export function sameOptionalType(first: Type | undefined, second: Type | undefined): boolean {
  return (
    first === second ||
    (first !== undefined && second !== undefined && sameNormalFormSpelled(first, second))
  );
}

/**
 * Whether two trait constraints are one trait with arguments alike in every part
 * (`sameNormalFormSpelled`).
 */
export function sameConstraintSpelled(first: Constraint, second: Constraint): boolean {
  return (
    first.trait === second.trait &&
    sameItems(sameNormalFormSpelled)(first.arguments, second.arguments)
  );
}

/**
 * `type` written through no alias at any level: the type its key names (identity/type-keys.ts). A
 * result kept by a type's key is computed from it, so it never depends on how the type was spelled
 * where it was first asked for. A recursive type's graph is one spelling already, whatever aliases
 * its parts were written through (identity/type-keys.ts `spelledKey`), so only the alias it is
 * written through goes.
 */
export function unaliased<Written extends Exclude<Type, UnionType>>(type: Written): Written;
export function unaliased(type: Type): Type;
export function unaliased(type: Type): Type {
  return memo(unaliasedTypes, type, () => {
    const bare = type.alias === undefined ? type : { ...type, alias: undefined };
    switch (bare.kind) {
      case 'union': {
        const members = mappedItems(bare.members, unaliased);
        return members === bare.members ? bare : unionMergedBy(members, alreadyMerged);
      }
      case 'recursive':
        return bare;
      default:
        return mapParts(bare, unaliased);
    }
  });
}

/** Each type written through no alias at any level (`unaliased`). */
const unaliasedTypes = new WeakMap<Type, Type>();
