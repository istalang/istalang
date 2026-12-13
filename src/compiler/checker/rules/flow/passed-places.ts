/** What a call is passed (§6.1, §7.3): the parameter each argument fills, and whether a place it is passed by `&` is lent, reaching through a slot its container or handle can move (proposal 25B, rule 7). The lend rule and the summaries of lends read both alike. */

import { parameterOfArgument } from '../../surface/calls/call-bindings.ts';
import type { OperationOf, Place } from '../../surface/flow/flow-ir.ts';

/**
 * The parameter the argument at `index` of `call` fills: as checking bound it for a function's call,
 * in order for a function value's.
 */
export function parameterFilledBy(
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  index: number,
): number | undefined {
  return call.op === 'callValue' ? index : parameterOfArgument(call.call.binding).get(index);
}

/**
 * Whether `place` reaches through an element or a handle's value: a slot its container or handle
 * can move or remove, which a call passed it by `&` is lent (proposal 25B, rule 7).
 */
export function isLentPlace(place: Place): boolean {
  return place.path.some(({ part }) => part.kind === 'element' || part.kind === 'behind');
}
