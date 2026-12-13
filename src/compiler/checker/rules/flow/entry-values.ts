/**
 * The values of a flow holding a value at its entry, before any write of the flow's, and what gives
 * each: the one list the copy demands (a variable's origin, a `clone`'s value) and the lifetime
 * analysis (a function's inputs) read.
 */

import { memo } from '../../../../foundation/structures/memo/index.ts';
import { transientsOf } from '../../surface/flow/flow-graph.ts';
import type { FlowFunction, ValueId } from '../../surface/flow/flow-ir.ts';

/**
 * A value of `flow` holding a value at its entry, before any write of the flow's, and what gives it
 * that value: a parameter, a capture, `self`, a transient (the cell every execution shares).
 */
export type EntryValue =
  | { readonly role: 'parameter' | 'capture'; readonly index: number; readonly value: ValueId }
  | { readonly role: 'self' | 'transient'; readonly value: ValueId };

const entryValues = new WeakMap<FlowFunction, readonly EntryValue[]>();

/** `flow`'s entry values (`EntryValue`): its parameters, captures, `self` and transients, in order. */
export function entryValuesOf(flow: FlowFunction): readonly EntryValue[] {
  return memo(entryValues, flow, () => [
    ...flow.parameters.map((value, index): EntryValue => ({ role: 'parameter', index, value })),
    ...flow.captures.map((value, index): EntryValue => ({ role: 'capture', index, value })),
    ...(flow.self === undefined ? [] : [{ role: 'self', value: flow.self } as const]),
    ...transientsOf(flow).map((value): EntryValue => ({ role: 'transient', value })),
  ]);
}
