/**
 * A decision as an instantiation reads it (surface/body/decisions.ts): its types made concrete, and
 * decided by them where checking left it to them. Where its types as checked already decide it and
 * checking still didn't, as for a case its earlier ones leave nothing for once a local is settled,
 * the code runs as checked, so the instance's types decide nothing either.
 */

import {
  type Decision,
  decidedByRoutes,
  mappedDecision,
  type TestRoutes,
} from '../../../surface/body/decisions.ts';
import type { AlgebraRules } from '../../../types/algebra/algebra-rules.ts';
import { isEmpty } from '../../../types/algebra/questions.ts';
import { mustHold } from '../../../types/type/answers.ts';
import type { Type } from '../../../types/type/index.ts';

/** `decision` as an instantiation reads it, its types made `concrete`. */
export function instantiatedDecision(
  decision: Decision,
  { concrete, rules }: { readonly concrete: (type: Type) => Type; readonly rules: AlgebraRules },
): Decision {
  const read = mappedDecision(decision, concrete);
  const decided = (routes: TestRoutes) => decidedByTypes(routes, rules);
  const value = decision.value ?? (decided(decision) === undefined ? decided(read) : undefined);
  return { ...read, value };
}

/** The value a test whose routes learn `routes` has by them; undefined where they don't fix one. */
function decidedByTypes(
  { holding, failing }: TestRoutes,
  rules: AlgebraRules,
): boolean | undefined {
  return decidedByRoutes(runsWith(holding, rules), runsWith(failing, rules));
}

/**
 * Whether a route learning `types` may run: none of them holds no value (Rule 1's emptiness), as a
 * tuple with a part of none doesn't, while an `Array<Never>`, holding the empty array, does.
 */
function runsWith(types: readonly Type[], rules: AlgebraRules): boolean {
  return !types.some((type) => mustHold(isEmpty(type, rules), 'fails'));
}
