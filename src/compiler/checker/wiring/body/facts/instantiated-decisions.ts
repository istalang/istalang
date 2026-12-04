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
import type { Type } from '../../../types/type/index.ts';
import { isPrimitive } from '../../../types/type/primitives.ts';

/** `decision` as an instantiation reads it, its types made `concrete`. */
export function instantiatedDecision(decision: Decision, concrete: (type: Type) => Type): Decision {
  const read = mappedDecision(decision, concrete);
  const value =
    decision.value ?? (decidedByTypes(decision) === undefined ? decidedByTypes(read) : undefined);
  return { ...read, value };
}

/** The value a test whose routes learn `routes` has by them; undefined where they don't fix one. */
function decidedByTypes({ holding, failing }: TestRoutes): boolean | undefined {
  return decidedByRoutes(runsWith(holding), runsWith(failing));
}

/** Whether a route learning `types` may run: none of them holds no value. */
function runsWith(types: readonly Type[]): boolean {
  return !types.some((type) => isPrimitive(type, 'Never'));
}
