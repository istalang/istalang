/**
 * Where a function keeps a parameter's value directly, the sites a `clone` fix wraps (proposal 25B,
 * rule 4: "a plain parameter kept … writes `clone(x)`"): a use of the parameter's name passed to a
 * call whose summary keeps that argument, or written into a place outside the flow's own values,
 * behind a handle, a global, a `&` parameter's place or a captured cell.
 *
 * A use is of the parameter's name or a variable's bound to it (bound-to.ts), so `let y = x; keep(y)`
 * wraps `y`; a keep through a part read out of it is still found by the summary, and still
 * reported, with no site to wrap.
 */

import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { FlowFunction, OperationOf, Place, ValueId } from '../../surface/flow/flow-ir.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { boundTo } from './bound-to.ts';
import { keepsParameter } from './kept.ts';

/** What a call does, where its callee's summary is known. */
export type CallSummaryOf = (call: OperationOf<'call'>) => Summary | undefined;

/** The sites where `flow` keeps its parameter at `index` directly (the banner). */
export function keepSitesOf(
  flow: FlowFunction,
  index: number,
  {
    summaryOf,
    references,
  }: { readonly summaryOf: CallSummaryOf; readonly references: ReadonlySet<ValueId> },
): readonly AnchoredSpan[] {
  const parameter = flow.parameters[index];
  if (parameter === undefined) {
    return [];
  }
  const { copies } = boundTo(flow, parameter);
  const uses = new Map<ValueId, AnchoredSpan>();
  for (const { operations } of flow.blocks) {
    for (const operation of operations) {
      if (operation.op === 'copy' && copies.has(operation.into)) {
        uses.set(operation.into, operation.site.span);
      }
    }
  }
  return flow.blocks.flatMap(({ operations }) =>
    operations.flatMap((operation): readonly AnchoredSpan[] => {
      if (operation.op === 'write') {
        const site = uses.get(operation.value);
        return site !== undefined && isKeptPlace(flow, operation.place, references) ? [site] : [];
      }
      if (operation.op !== 'call') {
        return [];
      }
      const summary = summaryOf(operation);
      return operation.arguments.flatMap((argument, position) => {
        const site = argument.kind === 'value' ? uses.get(argument.value) : undefined;
        const filled = parameterFilledBy(operation, position);
        return site !== undefined &&
          summary !== undefined &&
          filled !== undefined &&
          keepsParameter(summary, filled)
          ? [site]
          : [];
      });
    }),
  );
}

/** Whether a value written into `place` outlives the flow: it is behind a handle, or not the flow's own. */
function isKeptPlace(flow: FlowFunction, place: Place, references: ReadonlySet<ValueId>): boolean {
  const root = flow.values[place.root];
  return (
    place.path.some(({ part }) => part.kind === 'behind') ||
    root?.kind === 'global' ||
    references.has(place.root) ||
    (root?.kind === 'variable' && root.inCell && flow.captures.includes(place.root))
  );
}
