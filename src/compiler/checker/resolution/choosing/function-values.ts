/**
 * The type of a function named as a value (§6.4), from the signature it is chosen by: one rule for
 * a name a body checks as a value (constructs/expressions/access/function-values/) and for a
 * witness compile time computes in its place (rules/computation/).
 */

import { namedFunctionType } from '../../types/type/functions/function-types.ts';
import type { FunctionType, Type } from '../../types/type/index.ts';
import type { Application } from './choice.ts';

/**
 * The type of `application`'s function as a value of `mark`, each type it declares `placed` as the
 * value has it: instantiated, or open in its inference. Its parameters are those its arguments
 * fill, a pack's last, and its result what its call gives.
 */
export function functionValueType(
  { signature, binding }: Pick<Application, 'signature' | 'binding'>,
  placed: (declared: Type) => Type,
  mark: Type,
): FunctionType {
  return namedFunctionType({
    mark,
    parameters: signature.parameters
      .filter((slot, index) => slot.rest?.kind === 'pack' || binding[index]?.kind === 'argument')
      .map((slot) => ({ type: placed(slot.type), passing: slot.passing, rest: slot.rest })),
    result: placed(signature.result()),
  });
}
