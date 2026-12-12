/**
 * What a call opens and writes at the `nodes` grain (proposal 25B, rule 5), as its summary says:
 * what the callee opens or writes of its inputs, opened or written in what the call bound them to
 * (../callers/inputs.ts). A place given by `&` that lies behind a handle is that handle's state, so
 * opening or reassigning it writes the handle.
 */

import type { Type } from '../../../../types/type/index.ts';
import type { Input } from '../../input.ts';
import type { Summary } from '../../summaries/summary.ts';
import { opened, written } from '../callers/inputs.ts';
import type { At, Bound } from '../state/bindings.ts';

/** What a call's `summary` opens and writes, in what `bound` binds its inputs to. */
export function openedAndWritten(
  at: At,
  summary: Summary,
  {
    bound,
    substitute,
  }: { readonly bound: (input: Input) => Bound; readonly substitute: (type: Type) => Type },
): void {
  for (const opening of summary.opens) {
    const { nodes, owner } = bound(opening.input);
    if (owner?.kind === 'heap') {
      written(at, [owner.holder.node], owner.holder.type);
    } else {
      opened(
        at,
        owner === undefined ? nodes : [...nodes, owner.variable],
        substitute(opening.type),
      );
    }
  }
  for (const input of summary.reassigns) {
    const { owner } = bound(input);
    if (owner?.kind === 'heap') {
      at.analysis.context.policy.heapPlaceReassigned(at, owner.holder);
    }
  }
  for (const write of summary.writes) {
    const { nodes, owner } = bound(write.input);
    const holders = owner?.kind === 'heap' ? [...nodes, owner.holder.node] : nodes;
    written(at, holders, substitute(write.type));
  }
}
