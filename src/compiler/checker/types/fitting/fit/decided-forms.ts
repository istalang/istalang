/**
 * A value converted into a difference, or a meet over a type not known yet (Rule 6, index.ts
 * `convertedInto`): the conversion is chosen by the form the type has now, and the one value it
 * makes is then tested against the rest. A meet's parts known now decide its form, since a part
 * holding a type not known yet decides nothing until an instantiation does; a difference is laid
 * out as its left side. Testing the value made, not the value given, keeps a conversion from making
 * a value the rest refuses: `(0,)` taken out to `0` where `Int - 0` is expected.
 */

import { meetOfAll } from '../../algebra/index.ts';
import { areDisjoint } from '../../algebra/questions.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import { budgetReadingOf, mustHold } from '../../type/answers.ts';
import type { Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';

/** What testing a converted value against the rest reads: `exact`, which bounds while inferring. */
interface DecidedFormRules extends TypeRules {
  readonly exact: (expected: Type, found: Type) => boolean;
}

/**
 * The form a value is converted into where `expected` is: a difference's left side; a meet over a
 * type not known yet, its parts known now, undefined where none is; else `expected` itself.
 */
export function decidedFormOf(expected: Type, rules: TypeRules): Type | undefined {
  if (expected.kind === 'difference') {
    return expected.of;
  }
  if (expected.kind !== 'meet' || expected.parts.every(isKnownNow)) {
    return expected;
  }
  const known = expected.parts.filter(isKnownNow);
  return known.length === 0 ? undefined : meetOfAll(known, rules);
}

/**
 * Whether a value of `value`, converted into `expected`'s form (`decidedFormOf`), is a value of the
 * rest of `expected`: of none of what a difference takes out, and of each part of a meet holding a
 * type not known yet, which bounds it while inferring.
 */
export function holdsConverted(expected: Type, value: Type, rules: DecidedFormRules): boolean {
  if (expected.kind === 'difference') {
    return mustHold(areDisjoint(value, expected.minus, rules), budgetReadingOf(rules));
  }
  return (
    expected.kind !== 'meet' ||
    expected.parts.every((part) => isKnownNow(part) || rules.exact(part, value))
  );
}

/** Whether `part` holds no type not known yet. */
function isKnownNow(part: Type): boolean {
  return openKeysIn(part).length === 0;
}
