/**
 * Substitutions as they are made, apart from applying one (substitution.ts): a declaration's type
 * parameters given their arguments, and a requirement's trait mapping joined with its function's
 * own. Each is the one way its kind is built, so no caller spells a `Map` of its own.
 */

import type { Invalid } from '../../../syntax/tree/node.ts';
import type { ParameterKey, Type } from '../type/index.ts';
import { errorType } from '../type/primitives.ts';
import type { Substitution } from './substitution.ts';

/**
 * `outer` and `own` as one substitution, `own` deciding a key both hold: a requirement's trait
 * mapping (`Self`, the trait's parameters) with what its function's own type parameters are.
 */
export function mappedWith(outer: Substitution, own: Substitution): Substitution {
  return outer.size === 0 ? own : new Map([...outer, ...own]);
}

/**
 * The substitution giving a declaration's type `parameters` its `typeArguments`, in order; a
 * parameter left without one stands for the error type.
 */
export function substitutionFor(
  parameters: readonly (ParameterKey | Invalid)[],
  typeArguments: readonly Type[],
): Substitution {
  const keys = parameters.filter((each): each is ParameterKey => each.kind !== 'Invalid');
  return new Map(keys.map((key, index) => [key, typeArguments[index] ?? errorType] as const));
}
