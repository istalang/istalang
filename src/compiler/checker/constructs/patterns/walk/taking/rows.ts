/** What the parts a pattern takes become in the exhaustiveness matrix: a row per part, and what a part is surely taken as. */

import type { AlgebraRules } from '../../../../types/algebra/algebra-rules.ts';
import { meetOf, unionOf } from '../../../../types/algebra/index.ts';
import type { Type } from '../../../../types/type/index.ts';
import { neverType } from '../../../../types/type/primitives.ts';
import { anyShape, eitherOf, guardShape, type Shape } from '../../exhaustiveness/shape-forms.ts';
import { memberShape, selectedShape } from '../../exhaustiveness/shapes.ts';
import type { PartTaken, Take } from './takes.ts';

/** The rows `parts` take for exhaustiveness, each of its own part. */
export function rowsOf(rules: AlgebraRules, parts: readonly PartTaken[]): readonly Shape[] {
  return parts.map(({ own, take }) => rowOf(rules, own, take));
}

/**
 * The row `take` is for exhaustiveness of a part whose own type is `own`. A part in error takes
 * anything: its one mistake was reported where it arose. A take of `whole`, the type the part was
 * walked as, takes every value of `own` too, which is that type or another split of its values.
 */
export function rowOf(rules: AlgebraRules, own: Type, take: Take, whole: Type = own): Shape {
  if (own.kind === 'error') {
    return anyShape;
  }
  switch (take.kind) {
    case 'typed':
      return take.type === own || take.type === whole
        ? anyShape
        : (selectedShape(rules, own, take.type) ?? guardShape);
    case 'shaped':
      return take.shape;
    case 'selected':
      return memberShape(take.type, rowOf(rules, take.type, take.inner));
    case 'alternatives':
      return eitherOf(take.takes.map((each) => rowOf(rules, own, each, whole)));
    default: {
      const unhandled: never = take;
      return unhandled;
    }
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
