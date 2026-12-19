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
import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import { entryValuesOf } from './entry-values.ts';

/** A call giving a value: of a function, or of a function value. */
export type GivingCall = OperationOf<'call'> | OperationOf<'callValue'>;

type Call = GivingCall;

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
        const isCall = operation?.op === 'call' || operation?.op === 'callValue';
        return isCall && gives(operation) ? [operation] : undefined;
      });
      if (calls.every((each) => each !== undefined)) {
        cloned.set(value, [...new Set(calls.flat())]);
        grew = true;
      }
    }
  }
  return cloned;
}

/**
 * Whether `operation` calls an async function, whose frame holds what it is given (the banner). A
 * named call answers by its declaration; a function value has none, so the flow records what its
 * type allows (`callValue.async`), counting a plain function giving a future as async: a yes there
 * only keeps an argument held longer.
 */
export function isAsyncCall(
  operation: Operation | undefined,
): operation is OperationOf<'call' | 'callValue'> {
  switch (operation?.op) {
    case 'call':
      return operation.call.function.qualifiers.async !== undefined;
    case 'callValue':
      return operation.async;
    default:
      return false;
  }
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
    valuesGivenBy(flow, (call) => {
      const callee = calledFunctionOf(flow, call);
      return callee !== undefined && isClone(callee);
    }),
  );
}

/**
 * The function `call` calls, where the flow names it: a call's own, or the function a function
 * value called was made of (`madeOf`); a test build's `clone` copies so, called or as a function
 * value.
 */
function calledFunctionOf(flow: FlowFunction, call: Call): FunctionDeclaration | undefined {
  if (call.op === 'call') {
    return call.call.kind === 'function' ? call.call.function : undefined;
  }
  const made = madeOf(flow, call.callee)?.made;
  return made?.kind === 'function' && made.call.kind === 'function'
    ? made.call.function
    : undefined;
}

/** The `make` that made `value`, through the copies handing it on, each value written once. */
export function madeOf(flow: FlowFunction, value: ValueId): OperationOf<'make'> | undefined {
  const { writes } = usesOf(flow);
  const writerOf = (each: ValueId): Operation | undefined => {
    const [only, ...more] = writes.get(each) ?? [];
    return only === undefined || more.length > 0
      ? undefined
      : flow.blocks[only.block]?.operations[only.index];
  };
  const seen = new Set<ValueId>();
  for (let at: ValueId | undefined = value; at !== undefined && !seen.has(at); ) {
    seen.add(at);
    const operation = writerOf(at);
    if (operation?.op === 'make') {
      return operation;
    }
    at = operation?.op === 'copy' ? operation.from : undefined;
  }
  return undefined;
}
