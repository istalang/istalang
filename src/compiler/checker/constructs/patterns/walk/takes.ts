/**
 * What a pattern takes of its part (§11.3, Rule 14.4): the one answer each pattern walks to, from
 * which what it surely matches, which later cases' binders no longer hold, and its row for
 * exhaustiveness are both read, so the two agree by construction.
 *
 * - A take a type says (`typed`) is read by the algebra's rule for what a type takes of a part
 *   (types/algebra/constructors-of.ts `constructorsTaken`), which a difference's right side is read
 *   by too. Its type is of the part's own type, as a row is; what earlier cases left only narrows
 *   what it surely matches.
 * - One variant of several, or a tested item (`shaped`), is no type's values, so it surely matches
 *   nothing (§11.3); its row is the shape the walk built.
 * - A selection (`selected`) of a union's member or of a type inside an `any` value is a
 *   constructor of its part, keyed by that type, so two alike are one. A pattern comparing by more
 *   than `==`, testing a field twice, or a range is a guard shape (exhaustiveness.ts), at any
 *   depth.
 * - A typed take the algebra says takes nothing of its part acts as a guard. The walk rules out a
 *   pattern taking none of its part's values first, but the algebra reads a question past its
 *   budget as failing, so it may say none of a type that does overlap the part: the guard is then
 *   the sound answer, not an impossible one.
 */

import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import { constructorsTaken, type Taken } from '../../../types/algebra/constructors-of.ts';
import { meetOf, unionOf } from '../../../types/algebra/index.ts';
import type { Type } from '../../../types/type/index.ts';
import { neverType } from '../../../types/type/primitives.ts';
import { anyShape, guardShape, type Shape } from '../exhaustiveness/shape-forms.ts';
import { memberShape, takenShape } from '../exhaustiveness/shapes.ts';

/** What a pattern takes of its part (the banner). */
export type Take =
  | { readonly kind: 'typed'; readonly type: Type }
  | { readonly kind: 'shaped'; readonly shape: Shape }
  | { readonly kind: 'selected'; readonly type: Type; readonly inner: Take }
  | { readonly kind: 'alternatives'; readonly takes: readonly Take[] };

/** A take of the values of `type`, one of what a part's own type holds. */
export function typedTake(type: Type): Take {
  return { kind: 'typed', type };
}

/** The take of a pattern by `shape`, what no type says. */
export function shapedTake(shape: Shape): Take {
  return { kind: 'shaped', shape };
}

/**
 * The row `take` is for exhaustiveness of a part whose own type is `own`. A part in error takes
 * anything: its one mistake was reported where it arose.
 */
export function rowOf(rules: AlgebraRules, own: Type, take: Take): Shape {
  if (own.kind === 'error') {
    return anyShape;
  }
  switch (take.kind) {
    case 'typed':
      return take.type === own ? anyShape : typedRow(constructorsTaken(own, take.type, rules));
    case 'shaped':
      return take.shape;
    case 'selected':
      return memberShape(take.type, rowOf(rules, take.type, take.inner));
    case 'alternatives':
      return { kind: 'or', alternatives: take.takes.map((each) => rowOf(rules, own, each)) };
    default: {
      const unhandled: never = take;
      return unhandled;
    }
  }
}

/**
 * The row of a typed take, what the algebra says it `taken`: a guard where it says none (the
 * banner).
 */
function typedRow(taken: Taken): Shape {
  return taken.kind === 'none' ? guardShape : takenShape(taken);
}

/**
 * What every value of `left`, a part whose own type is `own`, that `take` takes is: values of it
 * pass every test the pattern makes, so a case taking them leaves the rest to later ones.
 */
export function surelyOf(
  rules: AlgebraRules,
  take: Take,
  { own, left }: { readonly own: Type; readonly left: Type },
): Type {
  switch (take.kind) {
    case 'typed':
      return within(rules, left, own, take.type);
    case 'selected':
      return surelyOf(rules, take.inner, {
        own: take.type,
        left: within(rules, left, own, take.type),
      });
    case 'alternatives':
      return unionOf(
        take.takes.map((each) => surelyOf(rules, each, { own, left })),
        rules,
      );
    case 'shaped':
      return neverType;
    default: {
      const unhandled: never = take;
      return unhandled;
    }
  }
}

/** What `left`, of the own type `own`, holds of `type`'s values. */
function within(rules: AlgebraRules, left: Type, own: Type, type: Type): Type {
  return type === own ? left : meetOf(left, type, rules);
}
