/**
 * What a value of a type is a value of by the type's form (proposal 21, Rule 6): a value of `A & B`
 * is a value of each part, and one of `A - P` a value of `A`. The rule's one home, in two answers:
 *
 * - Bounds, what a value is at least: a question asked of every part, through meets and differences
 *   at any depth (`T & ((Int, Int) - (0, 0))` is `((Int, Int) & T) - (0, 0)`, whose left side is a
 *   meet again), each part as it is (`askGuaranteed`: what a type meets, disposal) or laid out
 *   (`askLaidOut`: fields, items, keys). Every guarantee a part gives holds of the value, but a
 *   part may hold more than the value does, since an instance may narrow another part.
 *   `guaranteedTypesOf` is this one step down, for the value walk, which visits each part itself.
 * - The exact type, what a value is (`valueLayoutOf`): a difference's left side and a recursive
 *   type's unfolding are the value's own layout; a meet has none, each part only bounding it. A
 *   question that lets a generic write a part, writing it or meeting a struct constraint, asks this.
 *
 * A union is none of these forms: a value of `A | B` is a value of one member.
 */

import {
  isOpaque,
  type LaidOutType,
  laidOutThrough,
  outerLayoutOf,
  unfolded,
} from './computed-types.ts';
import type { DifferenceType, MeetType, Type } from './index.ts';

/**
 * A type a value is a value of that is no meet, nor a difference but one narrowing an open type
 * (`narrowsOpen`): what `askGuaranteed` asks.
 */
export type Guaranteed = Exclude<Type, MeetType>;

/** A type a value is laid out as that is no meet, but a narrowing difference: what `askLaidOut` asks. */
export type LaidOutPart = Exclude<LaidOutType, MeetType> | DifferenceType;

/** The types a value of `type` is a value of, one step down: a meet's parts, a difference's left side. */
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
 * `ask` of every type a value of `type` is a value of, each as it is, the answers combined. A
 * difference narrowing an open type is asked whole: what it takes out narrows what is known of the
 * open type (proposal 22 Rule 3), which has no layout of its own to read instead.
 */
export function askGuaranteed<A>(
  type: Type,
  ask: (part: Guaranteed) => A,
  combine: (answers: readonly A[]) => A,
): A {
  const parts = (each: Type): readonly Guaranteed[] =>
    each.kind === 'meet' || (each.kind === 'difference' && !narrowsOpen(each))
      ? guaranteedTypesOf(each).flatMap(parts)
      : [each];
  return combine(parts(type).map(ask));
}

/**
 * `askGuaranteed`, each part laid out as a value of it is (`outerLayoutOf`): a recursive part
 * unfolded and asked through again, so `combine` also combines its own answers, which must hold
 * as one answer of the outer list (flattening, a meet or union, `some`).
 */
export function askLaidOut<A>(
  type: Type,
  ask: (part: LaidOutPart) => A,
  combine: (answers: readonly A[]) => A,
): A {
  return askGuaranteed(
    type,
    (part) => (part.kind === 'recursive' ? askLaidOut(unfolded(part), ask, combine) : ask(part)),
    combine,
  );
}

/** Whether `type` is a difference laid out as an open type, which what it takes out narrows. */
export function narrowsOpen(type: Type): type is DifferenceType {
  const { laidOut, takenOut } = laidOutThrough(type);
  return takenOut.length > 0 && isOpaque(laidOut);
}

/**
 * How a value is laid out, read through its differences and recursive unfoldings: as exactly a type,
 * or bounded only, by a meet's parts (the banner); with the right sides of the differences passed,
 * what the value is known not to be.
 */
export type ValueLayout = { readonly takenOut: readonly Type[] } & (
  | { readonly kind: 'exact'; readonly type: LaidOutPart }
  | { readonly kind: 'bounded'; readonly meet: MeetType }
);

/** How a value of `type` is laid out (`ValueLayout`), read in `outerLayoutOf`'s one walk. */
export function valueLayoutOf(type: Type): ValueLayout {
  const { laidOut, takenOut } = laidOutThrough(type);
  return laidOut.kind === 'meet'
    ? { kind: 'bounded', meet: laidOut, takenOut }
    : { kind: 'exact', type: laidOut, takenOut };
}

/**
 * Whether a value of `type` is read through what constraints say of it: a type known only per
 * instantiation, or a meet or difference with such a part (§8.1).
 */
export function readsThroughConstraints(type: Type): boolean {
  return askGuaranteed(
    type,
    (part) => isOpaque(outerLayoutOf(part)),
    (answers) => answers.some(Boolean),
  );
}
