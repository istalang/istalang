/**
 * Writing a body's records again once the type arguments its locals' uses decide have settled
 * (proposal 21, Rule 3; contexts/body/record-settling.ts): each kind of record substituted as
 * recorded, by the same steps an instantiation reads a record through (instantiation.ts), but never
 * laid out: no recursive type unfolded, no difference stripped, no fit patched, since the body is
 * its own still.
 */

import type { RecordSettling } from '../../../contexts/body/record-settling.ts';
import type { InstantiationReads } from '../../../surface/body/checked-body.ts';
import type { ResolvedCall } from '../../../surface/calls/resolved-call.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { type FactSubstitution, factSubstitution, mapFactSlots } from './fact-substitution.ts';

/**
 * How a body's records are written again once what its locals' uses decide has settled to
 * `settled` (contexts/body/record-settling.ts): substituted as recorded, never laid out; none where
 * nothing was open.
 */
export function settlingBy(
  settled: Substitution,
  checker: InstantiationReads,
): RecordSettling | undefined {
  if (settled.size === 0) {
    return undefined;
  }
  const substituted = factSubstitution(settled, checker.typeRules, (type) => type);
  return {
    type: substituted.type,
    ...mapFactSlots(checker, substituted, substituted.type, (step) => [step]),
    call: (call) => settledCall(call, substituted),
  };
}

/** `call` with its types, and its witnesses' calls', as `substituted` makes them. */
function settledCall(call: ResolvedCall, substituted: FactSubstitution): ResolvedCall {
  const typeArguments = call.typeArguments.map(substituted.type);
  const witnesses = new Map(
    [...call.witnesses].map(([parameter, met]) => [
      parameter,
      met.map((made) => made.map((each) => settledCall(each, substituted))),
    ]),
  );
  if (call.kind === 'function') {
    return { ...call, typeArguments, witnesses };
  }
  const substitution = new Map(
    [...call.substitution].map(([key, type]) => [key, substituted.type(type)]),
  );
  const origin = call.requirement;
  const requirement =
    origin.kind === 'computed'
      ? { ...origin, on: substituted.type(origin.on), through: substituted.any(origin.through) }
      : origin;
  return { ...call, typeArguments, witnesses, substitution, requirement };
}
