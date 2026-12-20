/**
 * The type of a function named as a value (§6.4), from the signature it is chosen by: one rule for
 * a name a body checks as a value (constructs/expressions/access/function-values/), for a witness
 * a requirement named as a value closes to (`closureTypeOf`), whose type may differ from the
 * requirement's, as a plain witness's of an async requirement does, and for that witness standing
 * in for a call through the requirement (lowering/calls/fitted-calls.ts).
 */

import type { TakenParameters } from '../../check.ts';
import type { Binding } from '../../surface/calls/call-bindings.ts';
import {
  type FunctionInstance,
  substitutionOf,
} from '../../surface/calls/witness-closing/index.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { namedFunctionType } from '../../types/type/functions/function-types.ts';
import type { FunctionType, Type } from '../../types/type/index.ts';
import { type Application, type SignatureReader, signatureOf } from './choice.ts';

/**
 * The type of `application`'s function as a value of `mark`, each type it declares `placed` as the
 * value has it: instantiated, or open in its inference. Its parameters are those it `takes`, its
 * result what its call gives, and its context its hidden parameter's (proposal 24).
 */
export function functionValueType(
  { signature, binding }: Pick<Application, 'signature' | 'binding'>,
  placed: (declared: Type) => Type,
  { mark, takes = 'positional' }: { readonly mark: Type; readonly takes?: TakenParameters },
): FunctionType {
  const context = signature.parameters.find((slot) => slot.hidden);
  return namedFunctionType({
    mark,
    parameters: signature.parameters
      .filter((slot, index) =>
        takes === 'filled'
          ? !slot.hidden && binding[index]?.kind !== 'default'
          : slot.rest?.kind === 'pack' || binding[index]?.kind === 'argument',
      )
      .map((slot) => ({ type: placed(slot.type), passing: slot.passing, rest: slot.rest })),
    result: placed(signature.result()),
    context: context === undefined ? undefined : placed(context.type),
  });
}

/** The type of `instance`'s function as a value bound by `binding`, taking what it `takes`. */
export function closureTypeOf(
  checker: SignatureReader,
  { instance, binding }: { readonly instance: FunctionInstance; readonly binding: Binding },
  takes: TakenParameters = 'positional',
): FunctionType {
  const signature = signatureOf(checker, instance.declaration);
  const substitution = substitutionOf(instance);
  const placed = (declared: Type) => substitute(declared, substitution, checker.typeRules);
  return functionValueType({ signature, binding }, placed, {
    mark: placed(signature.mark()),
    takes,
  });
}
