/**
 * A call on a union's trait, or on a computed type an instantiation made known (design.md §5.4):
 * what each member's witness does, over the required function's parameters, joined and applied as
 * one call's, the witnesses each member's body calls given by that member. A union names few
 * members, so the join is made where the call runs.
 */

import type { FunctionCall, RequirementCall } from '../../../../surface/calls/resolved-call.ts';
import type { OperationOf } from '../../../../surface/flow/flow-ir.ts';
import { joinedSummaries } from '../../summaries/summary.ts';
import { type At, functionBindings } from '../state/bindings.ts';
import { applySummary } from './calls.ts';
import { boundBy } from './composition.ts';
import { withDefaults } from './given.ts';

/** `operation`, a call through `call`'s requirement, as a call of each of `witnesses`. */
export function dispatchedCall(
  at: At,
  operation: OperationOf<'call'>,
  call: RequirementCall,
  witnesses: readonly FunctionCall[],
): void {
  const { into, site, arguments: args } = operation;
  const { context } = at.analysis;
  const isAsync = witnesses.some((witness) => witness.function.qualifiers.async !== undefined);
  const made = { site, into, instance: { kind: 'members', calls: witnesses }, isAsync } as const;
  const bindings = withDefaults(at, operation, functionBindings(at, call, args));
  const joined = joinedSummaries(
    witnesses.flatMap((witness) => {
      const summary = context.calleeSummary(witness);
      return summary === undefined
        ? []
        : [boundBy(summary, witness.binding, (type) => context.substitute(type, witness))];
    }),
  );
  applySummary(at, made, joined, bindings);
}
