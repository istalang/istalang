/**
 * Whether a function changes a by-value parameter's value, which a `mut` parameter must (§7.1's
 * warning, as rule 4 of proposal 25B extends it): reassigned, written into, passed by `&`, handed to
 * a callee's `mut` parameter, or so through a variable it was bound to (`let ys = xs; ys.push(1)`),
 * or opened, as its summary says, by what it calls.
 *
 * Read off the flow, so a part with no unbounded node, which no summary follows, counts too
 * (`p.x = 1`). A variable bound to it is followed through the copies binding it, as far as the
 * flow says; one bound through anything else (a read part, a call's result) is a value of its own.
 */

import type { FlowFunction, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { writeCountOf } from '../../surface/flow/uses.ts';
import type { Passing } from '../../types/type/functions/passing.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { isOwnPartOf } from './kept.ts';

/** How the parameters a flow's calls fill take their arguments, which only the checker knows. */
export type PassingOf = (
  flow: FlowFunction,
  call: OperationOf<'call'> | OperationOf<'callValue'>,
  parameter: number,
) => Passing | undefined;

/** Whether `flow` changes its parameter at `index` (the banner), `summary` being its own. */
export function changesParameter(
  flow: FlowFunction,
  index: number,
  { summary, passingOf }: { readonly summary: Summary; readonly passingOf: PassingOf },
): boolean {
  const parameter = flow.parameters[index];
  if (parameter === undefined) {
    return false;
  }
  if (writeCountOf(flow, parameter) > 0) {
    return true;
  }
  if (summary.opens.some(({ input }) => isOwnPartOf(input, index))) {
    return true;
  }
  const { holders, copies } = boundTo(flow, parameter);
  return flow.blocks.some(({ operations }) =>
    operations.some((operation) => {
      switch (operation.op) {
        case 'write':
          return holders.has(operation.place.root);
        case 'call':
        case 'callValue':
          return operation.arguments.some((argument, position) => {
            if (argument.kind === 'place') {
              return holders.has(argument.place.root);
            }
            const filled = parameterFilledBy(operation, position);
            const passing = filled === undefined ? undefined : passingOf(flow, operation, filled);
            return copies.has(argument.value) && passing?.kind === 'value' && passing.mut;
          });
        default:
          return false;
      }
    }),
  );
}

/**
 * The variables holding `parameter`'s value, it among them, bound through copies, and the
 * temporaries copied out of any of them.
 */
function boundTo(
  flow: FlowFunction,
  parameter: ValueId,
): { readonly holders: ReadonlySet<ValueId>; readonly copies: ReadonlySet<ValueId> } {
  const holders = new Set([parameter]);
  const copies = new Set<ValueId>();
  const copied = flow.blocks.flatMap(({ operations }) =>
    operations.filter((operation): operation is OperationOf<'copy'> => operation.op === 'copy'),
  );
  let grew = true;
  while (grew) {
    grew = false;
    for (const { from, into } of copied) {
      const target = flow.values[into]?.kind === 'variable' ? holders : copies;
      if ((holders.has(from) || copies.has(from)) && !target.has(into)) {
        target.add(into);
        grew = true;
      }
    }
  }
  return { holders, copies };
}
