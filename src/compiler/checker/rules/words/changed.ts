/**
 * Whether a function changes a by-value parameter's value, which a `mut` parameter must (§7.1's
 * warning, as rule 4 of proposal 25B extends it): reassigned, written into, passed by `&`, handed to
 * a callee's `mut` parameter, or so through a variable it was bound to (`let ys = xs; ys.push(1)`)
 * or by a closure capturing it, which shares its cell, or opened, as its summary says, by what it
 * calls.
 *
 * Read off the flow, so a part with no unbounded node, which no summary follows, counts too
 * (`p.x = 1`). A variable bound to it is followed through the copies binding it, as far as the
 * flow says; one bound through anything else (a read part, a call's result) is a value of its own.
 */

import type { FlowFunction, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { writeCountOf } from '../../surface/flow/uses.ts';
import { argumentParameter, type ParametersOf } from '../flow/passed-places.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { boundTo } from './bound-to.ts';
import { isOwnPartOf } from './kept.ts';

/** Whether `flow` changes its parameter at `index` (the banner), `summary` being its own. */
export function changesParameter(
  flow: FlowFunction,
  index: number,
  { summary, parametersOf }: { readonly summary: Summary; readonly parametersOf: ParametersOf },
): boolean {
  const parameter = flow.parameters[index];
  if (parameter === undefined) {
    return false;
  }
  return (
    summary.opens.some(({ input }) => isOwnPartOf(input, index)) ||
    changesValue(flow, parameter, parametersOf)
  );
}

/**
 * Whether `flow` changes `value`, a parameter or a capture of it: writes it or a variable bound to
 * it, passes one by `&` or to a `mut` parameter, or makes a closure capturing one that does.
 */
function changesValue(flow: FlowFunction, value: ValueId, parametersOf: ParametersOf): boolean {
  if (writeCountOf(flow, value) > 0) {
    return true;
  }
  const { holders, copies } = boundTo(flow, value);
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
            const passing = argumentParameter(flow, operation, position, parametersOf)?.passing;
            return copies.has(argument.value) && passing?.kind === 'value' && passing.mut;
          });
        case 'make':
          return capturesChanged(operation, holders, parametersOf);
        default:
          return false;
      }
    }),
  );
}

/** Whether the closure `make` makes changes a capture of one of `holders`, a cell it shares. */
function capturesChanged(
  { made, parts }: OperationOf<'make'>,
  holders: ReadonlySet<ValueId>,
  parametersOf: ParametersOf,
): boolean {
  if (made.kind !== 'closure') {
    return false;
  }
  const inner = made.function;
  return parts.some((part, position) => {
    const capture = inner.captures[position];
    return holders.has(part) && capture !== undefined && changesValue(inner, capture, parametersOf);
  });
}
