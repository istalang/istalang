/**
 * Which traits `Never` meets (§8.2, proposal 21 Rule 12): every trait none of whose requirements
 * runs without a value. A generic function instantiated with `Never` runs with no value of it, so a
 * requirement taking one can never be called. Each judgment here is pure; the witness is chosen by
 * the caller (conformance.ts), as a union's is.
 *
 * - A required function with no function declared for it is met where it can't run: one of its
 *   parameters holds no value with `Self` as `Never` (Rule 8), as a receiver does. It is called as a
 *   union's members meet a trait (union-traits.ts), `Never` being the union of none, so lowering
 *   writes a dispatch with no case. A static function, or one whose parameters all hold values,
 *   would run, so it isn't met.
 * - Its associated types are `Never` (types/traits/known-constraints.ts), which meets their trait
 *   bounds as any type does; a member bound takes no `Never`, which is no member (shortfalls.ts).
 * - A required field is read off a value, so it asks no getter, and a derived trait no rule: what
 *   they would judge is a value, of which there is none.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { isEmpty } from '../../types/algebra/questions.ts';
import { type Substitution, substitute } from '../../types/parts/substitution.ts';

/**
 * Whether `required`, with its trait's parameters and `Self` as `substitution` maps them for
 * `Never`, can be called: none of its parameters is empty.
 */
export function runsWithoutValue(
  checker: CheckerContext,
  required: FunctionDeclaration,
  substitution: Substitution,
): boolean {
  const rules = checker.typeRules;
  return !checker
    .parametersOf(required)
    .some(({ type }) => isEmpty(substitute(type, substitution, rules), rules).kind === 'yes');
}
