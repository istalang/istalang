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
 */

import type { AlgebraRules } from '../../algebra/algebra-rules.ts';
import { unionOf } from '../../algebra/index.ts';
import { unfolded } from '../../type/computed-types.ts';
import { membersOf, type Type } from '../../type/index.ts';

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
    const taken = membersOf(minus).flatMap((member) => {
      const taking = unfolded(member);
      const at = taking.kind === 'tuple' ? taking.elements[index] : undefined;
      return taking.kind === 'tuple' && taking.elements.length === length && at !== undefined
        ? [at]
        : [];
    });
    if (taken.length === 0) {
      return;
    }
    const takenThere = unionOf(taken, rules);
    if (element.kind !== 'variable') {
      adviseTupleLiterals(element, takenThere, { advise, rules });
      return;
    }
    advise(element, takenThere);
  });
}
