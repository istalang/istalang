/**
 * What a scope's placeholder waits on before it can be judged (constraint-scope/index.ts): what
 * must be fixed of what is expected of it, read off the expectation's shape alone, so the scope's
 * judging order and its reduction of computed types ask one rule.
 */

import { builtFrom, expectedFunction } from '../../../../types/fitting/expected/index.ts';
import { formDecidedBy, isComputed } from '../../../../types/type/computed/computed-types.ts';
import type { Type } from '../../../../types/type/index.ts';
import { tupleType } from '../../../../types/type/tuples.ts';

/**
 * What must be fixed before a value can be checked against `expectation`: a function's inputs, and
 * what decides the type a computed one reduces to (`formDecidedBy`); undefined for any other.
 */
export function waitedOnBy(expectation: Type | undefined): Type | undefined {
  const shape = expectedFunction(expectation);
  if (shape !== undefined) {
    return inputsOf(shape);
  }
  const target = builtFrom(expectation);
  return target !== undefined && isComputed(target) ? formDecidedBy(target) : undefined;
}

/**
 * What a function of `shape` takes: its parameters' types, its pack and its context (§6.1), as one
 * tuple.
 */
function inputsOf(shape: NonNullable<ReturnType<typeof expectedFunction>>): Type {
  return tupleType([
    ...shape.parameters.map((parameter) => parameter.type),
    ...(shape.pack === undefined ? [] : [shape.pack]),
    ...(shape.context === undefined ? [] : [shape.context]),
  ]);
}
