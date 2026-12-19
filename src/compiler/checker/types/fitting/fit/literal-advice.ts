/**
 * What a literal held open goes into where a difference over a tuple is expected (§4.3): each
 * element of the value that is still a variable, as a literal written in a tuple is while a scope
 * infers (constructs/agreement/placeholders.ts `freshPartOf`), is advised what the tuples taken out
 * hold at its position, whatever the left side is, known now or a type parameter's: the inference
 * advises the literal it holds its own base less that (types/inference/system/rules.ts), so
 * literals of several bases taken out at one position (`0 | ""`) each advise their own. Advice only
 * advises (types/inference/system/bounding/bounds/index.ts), and only a fresh literal takes it: `1`
 * agrees with `Int - 0` and settles keeping its literal type, so the whole is then told apart from
 * `(0, 0)`; `0` disagrees, the advice is set aside, and it settles to its base, the whole deciding.
 * No element is required to avoid what is taken out, which only the whole must.
 *
 * The one-element tuple conversion (§4.5) lays a value out as the other, so it is advised too: the
 * element of a `(1,)` going where `0` is taken out is advised `0`, which it would be compared with
 * once untupled (`only((1,), 2)` for `x: T - 0`), and a literal going where `(0,)` is taken out is
 * advised `0`, which its value tupled would hold (`((Int,), Int) - ((0,), 0)` taking `(1, 2)`).
 */

import type { AlgebraRules } from '../../algebra/algebra-rules.ts';
import { unionOf } from '../../algebra/index.ts';
import { membersOf, type Type } from '../../type/index.ts';
import { unfolded } from '../../type/recursive-types.ts';
import { singleElement } from '../../type/tuples.ts';

/** Advises `variable`, a variable of an inference, that what goes there may not be `takenOut`. */
export type Advise = (variable: Type, takenOut: Type) => void;

/**
 * Advises each variable `value`'s elements hold, at any depth of tuples, what `minus` takes out at
 * its position, by `advise`, as an inference does; with none, nothing.
 */
export function adviseTupleLiterals(
  value: Type,
  minus: Type,
  { advise, rules }: { readonly advise: Advise | undefined; readonly rules: AlgebraRules },
): void {
  if (advise === undefined || value.kind !== 'tuple') {
    return;
  }
  const { length } = value.elements;
  value.elements.forEach((element, index) => {
    const taken = membersOf(minus).flatMap((member) => takenAt(member, index, length) ?? []);
    if (taken.length === 0) {
      return;
    }
    if (element.kind !== 'variable') {
      adviseTupleLiterals(element, unionOf(taken, rules), { advise, rules });
      return;
    }
    advise(element, unionOf(taken.map(untupled), rules));
  });
}

/**
 * What `member`, taken out of a tuple of `length` elements, takes at `index`: its element there,
 * or, where the tuple has one element, `member` itself, which the element untupled would be.
 */
function takenAt(member: Type, index: number, length: number): Type | undefined {
  const taking = unfolded(member);
  if (taking.kind !== 'tuple') {
    return length === 1 ? member : undefined;
  }
  return taking.elements.length === length ? taking.elements[index] : undefined;
}

/** What a literal's value is compared with where `taken` is taken out: a one-element tuple's element. */
function untupled(taken: Type): Type {
  return singleElement(unfolded(taken)) ?? taken;
}
