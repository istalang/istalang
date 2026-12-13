/**
 * The values a kind of call gives a flow, through the copies handing them on: the one answer to
 * "came from `clone`" (proposal 25B, rule 2) and to "is an async call's future" (rule 3's table),
 * which the copy demands (../copies/) and the lifetime analysis (../lifetimes/analysis/) both read.
 *
 * - **A value is given by such calls** where every write of it is one, or a copy of such a value,
 *   and it holds no value at the flow's entry (entry-values.ts), which it would hold before any write.
 * - **Each maps to the calls behind it,** so a reader can judge each call apart (a `clone` lowering
 *   hands its source on through counts as none for the copy demands).
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { FunctionCall } from '../../surface/calls/resolved-call.ts';
import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import { entryValuesOf } from './entry-values.ts';

type Call = OperationOf<'call'>;

/** The values the calls `gives` picks give `flow`, each with those calls behind it (the banner). */
function valuesGivenBy(
  flow: FlowFunction,
  gives: (call: Call) => boolean,
): ReadonlyMap<ValueId, readonly Call[]> {
  const entries = new Set(entryValuesOf(flow).map(({ value }) => value));
  const cloned = new Map<ValueId, readonly Call[]>();
  const writes = [...usesOf(flow).writes].map(([value, positions]) => ({
    value,
    operations: positions.map(({ block, index }) => flow.blocks[block]?.operations[index]),
  }));
  for (let grew = true; grew; ) {
    grew = false;
    const pending = writes.filter(({ value }) => !(cloned.has(value) || entries.has(value)));
    for (const { value, operations } of pending) {
      const calls = operations.map((operation): readonly Call[] | undefined => {
        if (operation?.op === 'copy') {
          return cloned.get(operation.from);
        }
        return operation?.op === 'call' && gives(operation) ? [operation] : undefined;
      });
      if (calls.every((each) => each !== undefined)) {
        cloned.set(value, [...new Set(calls.flat())]);
        grew = true;
      }
    }
  }
  return cloned;
}

/** Whether `operation` calls an async function, whose frame holds what it is given (the banner). */
export function isAsyncCall(
  operation: Operation | undefined,
): operation is OperationOf<'call'> & { readonly call: FunctionCall } {
  return (
    operation?.op === 'call' &&
    operation.call.kind === 'function' &&
    operation.call.function.qualifiers.async !== undefined
  );
}

const futures = new WeakMap<FlowFunction, ReadonlyMap<ValueId, readonly Call[]>>();

/** The futures of async calls `flow` holds, each with the calls behind it (`valuesGivenBy`). */
export function futuresOf(flow: FlowFunction): ReadonlyMap<ValueId, readonly Call[]> {
  return memo(futures, flow, () => valuesGivenBy(flow, isAsyncCall));
}

const clones = new WeakMap<FlowFunction, ReadonlyMap<ValueId, readonly Call[]>>();

/**
 * The values `clone` gives `flow`, each with the `clone` calls behind it (`valuesGivenBy`);
 * `isClone` names the program's `clone`, one answer for every flow of it.
 */
export function clonesOf(
  flow: FlowFunction,
  isClone: (callee: FunctionDeclaration) => boolean,
): ReadonlyMap<ValueId, readonly Call[]> {
  return memo(clones, flow, () =>
    valuesGivenBy(flow, ({ call }) => call.kind === 'function' && isClone(call.function)),
  );
}
