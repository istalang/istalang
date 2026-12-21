/**
 * The type of a function named as a value (§6.4), from the signature it is chosen by: one rule for
 * a name a body checks as a value (constructs/expressions/access/function-values/), for a witness
 * a requirement named as a value closes to (`closureTypeOf`), whose type may differ from the
 * requirement's, as a plain witness's of an async requirement does, and for that witness standing
 * in for a call through the requirement (lowering/calls/fitted-calls.ts).
 */

import type { TakenParameters } from '../../check.ts';
import type { ContextReading } from '../../contexts/body/context-records.ts';
import type { Binding } from '../../surface/calls/call-bindings.ts';
import {
  type FunctionInstance,
  substitutionOf,
} from '../../surface/calls/witness-closing/index.ts';
import { substitute } from '../../types/parts/substitution.ts';
import { namedFunctionType } from '../../types/type/functions/function-types.ts';
import type { FunctionType, Type } from '../../types/type/index.ts';
import { knownTypeOf, readContext } from './binding/signature-contexts.ts';
import { type Application, type Signature, type SignatureReader, signatureOf } from './choice.ts';

/**
 * The type of `application`'s function as a value of `mark`, each type it declares `placed` as the
 * value has it: instantiated, or open in its inference. Its parameters are those it `takes`, its
 * result what its call gives, and its context the signature's (proposal 24).
 */
export function functionValueType(
  { signature, binding }: Pick<Application, 'signature' | 'binding'>,
  placed: (declared: Type) => Type,
  {
    mark,
    takes = 'positional',
    reading = 'solved',
  }: {
    readonly mark: Type;
    readonly takes?: TakenParameters;
    /** How the body naming it reads contexts (`valueContextOf`). */
    readonly reading?: ContextReading;
  },
): FunctionType {
  return namedFunctionType({
    mark,
    parameters: signature.parameters
      .filter((slot, index) =>
        takes === 'filled'
          ? binding[index]?.kind !== 'default'
          : slot.rest?.kind === 'pack' || binding[index]?.kind === 'argument',
      )
      .map((slot) => ({ type: placed(slot.type), passing: slot.passing, rest: slot.rest })),
    result: placed(signature.result()),
    context: valueContextOf(signature, placed, reading),
  });
}

/**
 * The context `signature`'s function takes as a value, `placed` (§6.1): its solved one; or as a
 * provisional pass reads it, its written one, one still inferred taken as none, which the final
 * pass reads solved (constructs/declarations/body-passes.ts), so no type waits on a solution.
 */
function valueContextOf(
  signature: Signature,
  placed: (declared: Type) => Type,
  reading: ContextReading,
): Type | undefined {
  const taken = knownTypeOf(readContext(signature.context, reading));
  return taken && placed(taken);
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
