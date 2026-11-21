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
 *   constructor of its part, keyed by that type, so two alike are one. Only a pattern comparing by
 *   more than `==`, testing a field twice, or a range (`guard`) covers nothing, as a guard does.
 */

import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import { constructorsTaken } from '../../../types/algebra/constructors-of.ts';
import { meetOf, unionOf } from '../../../types/algebra/index.ts';
import type { Type } from '../../../types/type/index.ts';
import { neverType } from '../../../types/type/primitives.ts';
import { anyShape, type Shape } from '../exhaustiveness/exhaustiveness.ts';
import { memberShape, takenShape } from '../exhaustiveness/shapes.ts';

/** What a pattern takes of its part (the banner). */
export type Take =
  | { readonly kind: 'typed'; readonly type: Type }
  | { readonly kind: 'shaped'; readonly shape: Shape }
  | { readonly kind: 'selected'; readonly type: Type; readonly inner: Take }
  | { readonly kind: 'alternatives'; readonly takes: readonly Take[] }
  | { readonly kind: 'guard' };

/** A take of the values of `type`, one of what a part's own type holds. */
export function typedTake(type: Type): Take {
  return { kind: 'typed', type };
}

/** The take of a pattern by `shape`, what no type says; a guard where it has none. */
export function shapedTake(shape: Shape | undefined): Take {
  return shape === undefined ? { kind: 'guard' } : { kind: 'shaped', shape };
}

/**
 * The row of what `take` surely takes for exhaustiveness, of a part whose own type is `own`;
 * undefined for a guard, and for alternatives one of which is, since a part's row is all its
 * parent's shape holds of it. A part in error takes anything: its one mistake was reported where
 * it arose.
 */
export function rowOf(rules: AlgebraRules, own: Type, take: Take): Shape | undefined {
  if (own.kind === 'error') {
    return anyShape;
  }
  switch (take.kind) {
    case 'typed':
      return take.type === own ? anyShape : takenShape(constructorsTaken(own, take.type, rules));
    case 'shaped':
      return take.shape;
    case 'selected': {
      const inside = rowOf(rules, take.type, take.inner);
      return inside === undefined ? undefined : memberShape(take.type, inside);
    }
    case 'alternatives': {
      const rows = take.takes.flatMap((each) => rowOf(rules, own, each) ?? []);
      return rows.length === take.takes.length ? { kind: 'or', alternatives: rows } : undefined;
    }
    case 'guard':
      return undefined;
    default: {
      const unhandled: never = take;
      return unhandled;
    }
  }
}

/**
 * What a case whose pattern takes `take` surely covers, of a subject whose own type is `own`: its
 * row, an or-pattern's those of its alternatives no guard, so `case true | S{a > 0}` covers `true`
 * (§11.3); undefined where none does.
 */
export function coversOf(rules: AlgebraRules, own: Type, take: Take): Shape | undefined {
  if (take.kind !== 'alternatives') {
    return rowOf(rules, own, take);
  }
  const rows = take.takes.flatMap((each) => coversOf(rules, own, each) ?? []);
  return rows.length > 0 ? { kind: 'or', alternatives: rows } : undefined;
}

/**
 * The row of the values that may reach `take`, of a part whose own type is `own`: its row, a guard
 * taking anything there, so no case is warned of that a guarded alternative may still match.
 */
export function reachOf(rules: AlgebraRules, own: Type, take: Take): Shape {
  switch (take.kind) {
    case 'selected':
      return own.kind === 'error'
        ? anyShape
        : memberShape(take.type, reachOf(rules, take.type, take.inner));
    case 'alternatives':
      return {
        kind: 'or',
        alternatives: take.takes.map((each) => reachOf(rules, own, each)),
      };
    default:
      return rowOf(rules, own, take) ?? anyShape;
  }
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
    case 'guard':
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
