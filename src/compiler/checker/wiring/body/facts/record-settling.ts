/**
 * Writing a body's records again once the type arguments its locals' uses decide have settled
 * (proposal 21, Rule 3; contexts/record-settling.ts): each kind of record substituted as recorded,
 * by the same steps an instantiation reads a record through (instantiation.ts), but never laid
 * out: no recursive type unfolded, no difference stripped, no fit patched, since the body is its
 * own still.
 */

import type { RecordSettling } from '../../../contexts/record-settling.ts';
import type { InstantiationReads } from '../../../surface/checked-body.ts';
import type { ResolvedCall } from '../../../surface/resolved-call.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import {
  instantiatedFunction,
  instantiatedPart,
  instantiatedPattern,
  instantiatedRead,
  instantiatedTarget,
  type Substituted,
  substitutedThen,
} from './instantiation.ts';

/**
 * How a body's records are written again once what its locals' uses decide has settled to
 * `settled` (contexts/record-settling.ts): substituted as recorded, never laid out; none where
 * nothing was open.
 */
export function settlingBy(
  settled: Substitution,
  checker: InstantiationReads,
): RecordSettling | undefined {
  if (settled.size === 0) {
    return undefined;
  }
  const substituted = substitutedThen(settled, checker, (laid) => laid);
  const { type } = substituted;
  return {
    type,
    field: (field) => ({ ...field, type: type(field.type) }),
    target: (binding) => instantiatedTarget(binding, substituted),
    // An assignment records its conversions once its types have settled (assignments.ts).
    assigned: (part) => instantiatedPart(part, substituted, (step) => [step]),
    function: (checked) => instantiatedFunction(checked, substituted),
    pattern: (checked) => instantiatedPattern(checked, substituted),
    iteration: (form) => ({ ...form, item: type(form.item) }),
    chain: (link) => ({ base: type(link.base), carried: type(link.carried) }),
    fieldRead: (read) => instantiatedRead(checker, read, type, substituted),
    call: (call) => settledCall(call, substituted),
  };
}

/** `call` with its types, and its witnesses' calls', as `substituted` makes them. */
function settledCall(call: ResolvedCall, substituted: Substituted): ResolvedCall {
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
