/**
 * What a literal held open goes into where a difference over a tuple is expected (§4.3): each
 * element of the value that is still a variable, as a literal written in a tuple is while a scope
 * infers (rules/placeholders.ts `freshLiteralOf`), is advised the left side's element less what the
 * tuples taken out hold there. Advice only advises (types/inference/bounds.ts): `1` agrees with
 * `Int - 0` and settles keeping its literal type, so the whole is then told apart from `(0, 0)`;
 * `0` disagrees, the advice is set aside, and it settles to its base, the whole deciding. No element
 * is required to avoid what is taken out, which only the whole must.
 */

import type { AlgebraRules } from '../../algebra/algebra-rules.ts';
import { differenceOf, unionOf } from '../../algebra/index.ts';
import { unfolded } from '../../type/computed-types.ts';
import { membersOf, type Type } from '../../type/index.ts';

/** Advises `variable`, a variable of an inference, that `hint` would keep a literal it holds. */
export type Advise = (variable: Type, hint: Type) => void;

/**
 * Advises each variable `value`'s elements hold, at any depth of tuples, what the difference `of -
 * minus` takes out at its position, where `rules` advise, as an inference's do; else nothing.
 */
export function adviseTupleLiterals(
  value: Type,
  of: Type,
  minus: Type,
  rules: AlgebraRules & { readonly advise?: Advise | undefined },
): void {
  const left = unfolded(of);
  const { advise } = rules;
  if (advise === undefined || value.kind !== 'tuple' || left.kind !== 'tuple') {
    return;
  }
  const { length } = value.elements;
  value.elements.forEach((element, index) => {
    const leftElement = left.elements[index];
    const taken = membersOf(minus).flatMap((member) => {
      const taking = unfolded(member);
      const at = taking.kind === 'tuple' ? taking.elements[index] : undefined;
      return taking.kind === 'tuple' && taking.elements.length === length && at !== undefined
        ? [at]
        : [];
    });
    if (leftElement === undefined || taken.length === 0) {
      return;
    }
    const takenThere = unionOf(taken, rules);
    if (element.kind === 'variable') {
      advise(element, differenceOf(leftElement, takenThere, rules));
    } else {
      adviseTupleLiterals(element, leftElement, takenThere, rules);
    }
  });
}
