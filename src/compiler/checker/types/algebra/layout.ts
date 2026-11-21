/**
 * What a value is laid out as (Rule 6, design 8): a value of `A - P` is an `A`, so a type drops its
 * differences, its unions and meets built again; lowering's edge applies it once. Apart from the
 * constructors (index.ts), since a recursive type is stripped by mapping its graph (recursion.ts),
 * which builds through them.
 *
 * A value of `A & B` is a value of each part, so its items are read through the parts laid out as
 * tuples, met (`tupleItemsOf`), as its fields are through the parts having them
 * (../traits/struct-keys.ts `fieldTypeOf`); read only, since an instance may narrow them
 * (resolution/calls/places.ts).
 */

import { memo } from '../../../../foundation/structures/memo.ts';
import { outerLayoutOf } from '../type/computed-types.ts';
import type { TupleType, Type } from '../type/index.ts';
import { isLeafType, typeChildren, withChildrenAsWritten } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { guaranteedTypesOf } from '../type/value-guarantees.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { meetOfAll, unionOf } from './index.ts';
import { mapRecursive } from './recursion.ts';

/**
 * The type a value of `type` is laid out as: every `A - P` read as `A` (Rule 6), unions and meets
 * built again, so `Int - 1 | Int` lays out as `Int`; `type` itself where it holds no difference.
 */
export function withoutDifferences(type: Type, rules: TypeRules): Type {
  if (!holdsDifference(type)) {
    return type;
  }
  const strip = (each: Type) => withoutDifferences(each, rules);
  switch (type.kind) {
    case 'difference':
      return strip(type.of);
    case 'union':
      return unionOf(type.members.map(strip), rules);
    case 'meet':
      return meetOfAll(type.parts.map(strip), rules);
    case 'recursive':
      return mapRecursive(type, strip, rules);
    default:
      return withChildrenAsWritten(type, typeChildren(type).map(strip));
  }
}

/**
 * The items of the tuple a value of `type` is laid out as at its outer level (Rule 6): a tuple's
 * own, a difference's left side's, and a meet's those of its parts laid out as tuples, met, so `x.0`
 * on a `(Int, Int) & T` is an `Int`; a part of no tuple form, a type parameter, tells nothing.
 * Undefined where none is a tuple.
 */
export function tupleItemsOf(type: Type, rules: AlgebraRules): readonly Type[] | undefined {
  const laidOut = outerLayoutOf(type);
  if (laidOut.kind !== 'meet') {
    return laidOut.kind === 'tuple' ? laidOut.elements : undefined;
  }
  const tuples = guaranteedTypesOf(laidOut)
    .map(outerLayoutOf)
    .filter((part): part is TupleType => part.kind === 'tuple');
  const met = tuples.length === 0 ? undefined : meetOfAll(tuples, rules);
  return met?.kind === 'tuple' ? met.elements : undefined;
}

/** Whether `type` is, or is built from, a difference. */
function holdsDifference(type: Type): boolean {
  if (type.kind === 'difference') {
    return true;
  }
  return (
    !isLeafType(type) && memo(differencesHeld, type, () => typeChildren(type).some(holdsDifference))
  );
}

/** Whether each type holds a difference at any depth. */
const differencesHeld = new WeakMap<Type, boolean>();
