/**
 * Whether a rest parameter standing for a pack is kept only as one is handed on (§6.4, §8.1): a
 * pack carries each item's words, so spreading it into a function value's call, or passing it to a
 * declared callee's own pack, passes each item as its words say, and keeps none of it beyond what
 * those words allow; nor does a call whose summary keeps nothing of it (a `clone`). Any other use,
 * a push of the tuple among them, may keep the tuple itself.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { NestedParameter } from '../../check.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import type { FlowFunction, Operation, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import { parameterFilledBy } from '../flow/passed-places.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import { boundTo } from './bound-to.ts';
import { keepsParameter } from './kept.ts';

/** What the check reads of callees: how a declared one's parameters are, and what a call does. */
interface Callees {
  readonly restsOf: (declaration: FunctionDeclaration) => readonly Pick<NestedParameter, 'rest'>[];
  readonly summaryAt: (call: FunctionCall) => Summary | undefined;
}

/** Whether `flow` keeps its parameter at `index`, a pack, only as it hands it on (the banner). */
export function forwardsPackOnly(flow: FlowFunction, index: number, callees: Callees): boolean {
  const parameter = flow.parameters[index];
  if (parameter === undefined) {
    return false;
  }
  const { holders, copies } = boundTo(flow, parameter);
  const named = new Set([...holders, ...copies]);
  return [...named].every((value) =>
    (usesOf(flow).reads.get(value) ?? []).every(({ block, index: at }) => {
      const operation = flow.blocks[block]?.operations[at];
      return operation === undefined || handsOn(operation, { value, named, callees });
    }),
  );
}

/**
 * Whether `operation`'s use of `value` keeps nothing of it but as a pack handed on: names it under
 * another name, hands it on, or passes it where its callee keeps nothing of it.
 */
function handsOn(
  operation: Operation,
  {
    value,
    named,
    callees,
  }: { readonly value: ValueId; readonly named: ReadonlySet<ValueId>; readonly callees: Callees },
): boolean {
  switch (operation.op) {
    case 'copy':
      return named.has(operation.into);
    case 'release':
      return true;
    case 'callValue':
    case 'call':
      return operation.arguments.every(
        (argument, position) =>
          argument.kind !== 'value' ||
          argument.value !== value ||
          (operation.op === 'callValue'
            ? operation.spreads.includes(position)
            : fillsPack(operation, position, callees) ||
              keepsNothing(operation, position, callees)),
      );
    default:
      return false;
  }
}

/** Whether a declared call's summary keeps nothing of its argument at `position`. */
function keepsNothing(
  call: Extract<Operation, { readonly op: 'call' }>,
  position: number,
  { summaryAt }: Callees,
): boolean {
  const parameter = parameterFilledBy(call, position);
  const summary = call.call.kind === 'function' ? summaryAt(call.call) : undefined;
  return parameter !== undefined && summary !== undefined && !keepsParameter(summary, parameter);
}

/** Whether the argument at `position` of a declared call fills its callee's own pack. */
function fillsPack(
  call: Extract<Operation, { readonly op: 'call' }>,
  position: number,
  { restsOf }: Callees,
): boolean {
  const parameter = parameterFilledBy(call, position);
  const callee = call.call.kind === 'function' ? call.call.function : undefined;
  return (
    parameter !== undefined &&
    callee !== undefined &&
    restsOf(callee)[parameter]?.rest?.kind === 'pack'
  );
}
