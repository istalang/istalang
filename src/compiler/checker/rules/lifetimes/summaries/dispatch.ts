/**
 * What a call through a requirement runs, where the body making it can't name one witness
 * (design.md §5.4).
 *
 * - **On a union, or a computed type an instantiation made known:** each member's witness, or its
 *   own, which the call site applies as one call's (`witnessesOf`).
 * - **Through an `any` value:** code nobody sees, judged by types like a call of an unknown
 *   function value. Its witnesses are checked where a value is put into an `any` instead
 *   (`convertedWitnesses`): code nobody sees may call any of them, with any values of their
 *   parameters' types. Which values a program puts into an `any` is the whole program's to say,
 *   so a call through one never reads it: an edit putting another value in changes only the
 *   function putting it in.
 * - **What a copy puts into an `any`** is read off the checker's fit of it
 *   (types/fitting/any-conversions.ts). A value of a type not known yet, or of another `any`, puts
 *   in no witness known here: the call instantiating a generic checks the witnesses it gives
 *   (analysis/calls/calls.ts), and what went into the other `any` was checked as it went in.
 */

import type { CheckerContext } from '../../../contexts/context.ts';
import type { WrittenFit } from '../../../surface/body/checked-fit.ts';
import { functionCallsWithin } from '../../../surface/calls/call-walks.ts';
import {
  type FunctionCall,
  type RequirementCall,
  witnessCalls,
} from '../../../surface/calls/resolved-call.ts';
import { memberWitness } from '../../../surface/calls/witness-closing/index.ts';
import type { FlowFunction, Operation, OperationOf } from '../../../surface/flow/flow-ir.ts';
import { type Conversion, conversionsOf } from '../../../types/fitting/any-conversions.ts';
import type { PartRules } from '../../../types/fitting/conversion-parts.ts';
import { isKnown } from '../../../types/parts/knowing.ts';
import { mentionsError } from '../../../types/parts/type-parts.ts';
import { anyOfTrait, membersOf, type Type } from '../../../types/type/index.ts';

export type DispatchRules = PartRules & Pick<CheckerContext, 'traitObjects'>;

/**
 * The witnesses `call` runs where it is made: on a union, each member's; on a computed type made
 * known, its own. Undefined where they can't be known here: through an `any`, or a type
 * parameter's requirement.
 */
export function witnessesOf(
  rules: DispatchRules,
  call: RequirementCall,
): readonly FunctionCall[] | undefined {
  const { requirement } = call;
  if (requirement.kind === 'traitBound') {
    return undefined;
  }
  const members = requirement.kind === 'members' ? membersOf(requirement.on) : [requirement.on];
  return members.every(isKnown)
    ? members.filter(hasWitnesses).flatMap((member) => {
        const witness = memberWitness(rules, requirement, member);
        return witness?.kind === 'function' ? [witness] : [];
      })
    : undefined;
}

/**
 * The witnesses `conversion` puts into its `any`, each with the calls it makes of its own
 * witnesses; undefined where some can't be named here, a type parameter's or a computed type's,
 * for each call instantiating the function to name. A value of another `any` puts in none.
 */
export function witnessesPutIn(
  rules: DispatchRules,
  { to, member }: Conversion,
): readonly FunctionCall[] | undefined {
  if (member.kind === 'any') {
    return [];
  }
  const calls = to.traitBounds.flatMap((traitBound) =>
    witnessCalls(rules.traitObjects.memberWitnesses(anyOfTrait(traitBound), member) ?? []),
  );
  const named =
    calls.every((call) => call.kind === 'function') && (calls.length > 0 || isKnown(member));
  return named ? calls.flatMap(functionCallsWithin) : undefined;
}

/** The witnesses `operation` of `flow` puts into an `any`, a copy converting a value into one. */
export function witnessesConvertedBy(
  rules: DispatchRules,
  flow: FlowFunction,
  operation: Operation,
): readonly FunctionCall[] {
  const copied = operation.op === 'copy' ? copiedTypes(flow, operation) : undefined;
  return copied === undefined
    ? []
    : conversionsOf(rules, copied).flatMap((conversion) => witnessesPutIn(rules, conversion) ?? []);
}

/** A copy's types and fit, where checking fitted it and both its values' types are known. */
export function copiedTypes(
  flow: FlowFunction,
  { from, into, fit }: OperationOf<'copy'>,
): { readonly from: Type; readonly into: Type; readonly fit: WrittenFit } | undefined {
  const fromType = flow.values[from]?.type;
  const intoType = flow.values[into]?.type;
  return fit === undefined || fromType === undefined || intoType === undefined
    ? undefined
    : { from: fromType, into: intoType, fit };
}

/**
 * Whether values of `type` carry witnesses the program gives: its types known, and no mistake in
 * it, which checking reported and which meets no trait.
 */
function hasWitnesses(type: Type): boolean {
  return isKnown(type) && !mentionsError(type);
}
