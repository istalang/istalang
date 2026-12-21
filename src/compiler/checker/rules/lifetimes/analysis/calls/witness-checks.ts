/**
 * Witnesses run with values the caller doesn't see (design.md §5.4): one a generic callee runs no
 * invocation of, a function named as a value, or a requirement whose witnesses nobody here can
 * name. Each one's writes are checked against the declaration graph for any values of its
 * parameters' types, where the call or the value is made.
 */

import type { NodeOf } from '../../../../../syntax/tree/node.ts';
import {
  allWitnessCalls,
  type FunctionCall,
  type RequirementCall,
  type ResolvedCall,
} from '../../../../surface/calls/resolved-call.ts';
import type { Conversion } from '../../../../types/fitting/any-conversions.ts';
import { membersOf, type Type } from '../../../../types/type/index.ts';
import type { Input } from '../../input.ts';
import { escapingCycles } from '../../summaries/escaping.ts';
import { emptySummary } from '../../summaries/summary.ts';
import type { At } from '../state/bindings.ts';
import { instantiated } from './composition.ts';

/**
 * The calls code this body doesn't see may make, with values it doesn't see (design.md §5.4): each
 * function's writes checked by types, and those of the witnesses it is given; a requirement call's
 * as its values put into its trait's `any` would be (`requiredEscaping`).
 */
export function checkEscapingCalls(
  at: At,
  calls: readonly ResolvedCall[],
  site: NodeOf<string>,
  kind: 'witness' | 'closure' = 'witness',
): void {
  if (!at.analysis.context.policy.findsCycles) {
    return;
  }
  for (const call of calls) {
    if (call.kind === 'function') {
      checkWitnesses(at, [call], site, kind);
      checkEscapingCalls(at, allWitnessCalls(call.witnesses), site);
    } else {
      requiredEscaping(at, call, site);
    }
  }
}

/**
 * A requirement call whose witnesses this body can't name: on a union holding a type not known
 * yet, or on a computed type, each member's witness runs on values nobody here sees, as if put
 * into the trait's `any`. A call through an `any` was checked where its values went in, and a
 * type parameter's by the call instantiating it, which gives its witnesses.
 */
export function requiredEscaping(
  at: At,
  { requirement }: RequirementCall,
  site: NodeOf<string>,
): void {
  if (requirement.kind !== 'traitBound') {
    putIntoAny(at, { to: requirement.through, member: requirement.on }, site);
  }
}

/**
 * `witnesses`, run with values the caller doesn't see by code its body can't see: the callee a
 * generic call gives them to, code calling through an `any` they were put into, or a function
 * named as a value (`closure`). Each one's writes are checked for any values of its parameters'
 * types, its summary as it instantiates it (design.md §5.4).
 */
function checkWitnesses(
  { analysis }: At,
  witnesses: readonly FunctionCall[],
  site: NodeOf<string>,
  kind: 'witness' | 'closure' = 'witness',
): void {
  const { context } = analysis;
  for (const witness of witnesses) {
    const summary = context.calleeSummary(witness) ?? emptySummary;
    const substituted = (type: Type) => context.substitute(type, witness);
    const parameters = context.parametersOf(witness.function);
    const typeOf = (input: Input) => {
      const type = input.kind === 'parameter' ? parameters[input.index]?.type : undefined;
      return type === undefined ? undefined : substituted(type);
    };
    const cycles = escapingCycles(context.facts, instantiated(summary, substituted), typeOf);
    for (const cycle of cycles) {
      analysis.violate({ kind }, site, cycle, witness.function);
    }
  }
}

/**
 * A value put into an `any` at `site`, or by a function called there: code nobody sees may call
 * the witnesses it puts in, so each is checked here; where only an instantiation names them,
 * each call instantiating this function checks them (design.md §5.4).
 */
export function putIntoAny(at: At, { to, member }: Conversion, site: NodeOf<string>): void {
  if (!at.analysis.context.policy.findsCycles) {
    return;
  }
  // A union goes in member by member, each with a witness of its own.
  for (const each of membersOf(member)) {
    const conversion = { to, member: each };
    const witnesses = at.analysis.context.witnessesPutIn(conversion);
    if (witnesses === undefined) {
      at.analysis.liftConversion(conversion);
    } else {
      checkWitnesses(at, witnesses, site);
    }
  }
}
