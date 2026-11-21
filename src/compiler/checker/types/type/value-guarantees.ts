/**
 * What a value of a type is a value of by the type's form (proposal 21, Rule 6): a value of `A & B`
 * is a value of each part, and one of `A - P` a value of `A`, so each of those types' guarantees
 * holds of it. The rule's one home, so a question asked of a meet or a difference reads it here
 * rather than taking either apart.
 *
 * - `askGuaranteed` asks a question of every type a value is a value of, descending until no meet or
 *   difference is left (`T & ((Int, Int) - (0, 0))` is `((Int, Int) & T) - (0, 0)`, whose left
 *   side is a meet again), and combines the answers: what a type is known to meet
 *   (../traits/known-constraints.ts), disposal (../traits/disposable.ts). `askLaidOut` asks the same of each part as a value of
 *   it is laid out (`outerLayoutOf`), for what a value holds: fields, items, keys
 *   (../traits/fields/).
 * - `guaranteedTypesOf` is the rule one step down, for what visits a type's immediate parts: the
 *   value walk's cycle-aware fold (../properties/value-walk.ts).
 *
 * Every other form is the default: a value of it is a value of that type alone. A union is not one
 * of these forms, since a value of `A | B` is a value of one member, not of each.
 */

import { type LaidOutType, outerLayoutOf } from './computed-types.ts';
import type { DifferenceType, MeetType, Type } from './index.ts';

/** A type a value is a value of that is no meet or difference: what `askGuaranteed` asks. */
export type Guaranteed = Exclude<Type, MeetType | DifferenceType>;

/** A type a value is laid out as that is no meet: what `askLaidOut` asks. */
export type LaidOutPart = Exclude<LaidOutType, MeetType>;

/**
 * The types a value of `type` is a value of, one step down: a meet's parts, a difference's left side,
 * any other type itself (the banner).
 */
export function guaranteedTypesOf(type: Type): readonly Type[] {
  switch (type.kind) {
    case 'meet':
      return type.parts;
    case 'difference':
      return [type.of];
    default:
      return [type];
  }
}

/**
 * `ask` of every type a value of `type` is a value of, through meets and differences at any depth,
 * the answers combined: a part as it is, a recursive one not unfolded.
 */
export function askGuaranteed<A>(
  type: Type,
  ask: (part: Guaranteed) => A,
  combine: (answers: readonly A[]) => A,
): A {
  return combine(guaranteedParts(type).map(ask));
}

/**
 * `ask` of every type a value of `type` is laid out as, through meets and differences at any depth,
 * each part read at its outer layout (`outerLayoutOf`), the answers combined.
 */
export function askLaidOut<A>(
  type: Type,
  ask: (part: LaidOutPart) => A,
  combine: (answers: readonly A[]) => A,
): A {
  return combine(laidOutParts(type).map(ask));
}

/** The parts `askGuaranteed` asks of `type`. */
function guaranteedParts(type: Type): readonly Guaranteed[] {
  switch (type.kind) {
    case 'meet':
      return type.parts.flatMap(guaranteedParts);
    case 'difference':
      return guaranteedParts(type.of);
    default:
      return [type];
  }
}

/** The parts `askLaidOut` asks of `type`. */
function laidOutParts(type: Type): readonly LaidOutPart[] {
  const laidOut = outerLayoutOf(type);
  return laidOut.kind === 'meet' ? laidOut.parts.flatMap(laidOutParts) : [laidOut];
}
