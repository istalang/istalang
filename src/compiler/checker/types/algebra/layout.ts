/**
 * What a value is laid out as (Rule 6, design 8): a value of `A - P` is an `A`, so a type drops its
 * differences, its unions and meets built again; lowering's edge applies it once. Apart from the
 * constructors (index.ts), since a recursive type is stripped by mapping its graph
 * (recursion/index.ts), which builds through them. The elements of the tuple a value's outer
 * layout is, a meet's parts' met, are read here too, as patterns, flow and `t.0` take them; its
 * fields are ../traits/fields/'s.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { Type } from '../type/index.ts';
import { tupleElements } from '../type/tuples.ts';
import { isLeafType, typeChildren, withChildrenAsWritten } from '../type/type-children.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { askLaidOut } from '../type/value-guarantees.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { meetOfAll, unionOf } from './index.ts';
import { mapRecursive } from './recursion/index.ts';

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

/**
 * The elements of the tuple a value of `type` is laid out as at its outer level, its parts' tuples
 * met (the banner), none of `Unit` (§4.5); a part of no tuple form, a type parameter, tells
 * nothing. Undefined where none is a tuple.
 */
export function laidOutElementsOf(type: Type, rules: AlgebraRules): readonly Type[] | undefined {
  const tuples = askLaidOut(
    type,
    (part): readonly Type[] => (tupleElements(part) === undefined ? [] : [part]),
    (answers) => answers.flat(),
  );
  return tuples.length === 0 ? undefined : tupleElements(meetOfAll(tuples, rules));
}
