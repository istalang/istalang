/**
 * The values `clone` gives a flow (proposal 25B, rule 2), through the copies handing them on: the
 * one answer to "came from `clone`" that the copy demands (../copies/flow-facts.ts `fromClone`, which
 * drops the clones lowering hands their source on through) and the lifetime analysis (a clone's
 * partners, ../lifetimes/analysis/grains/nodes.ts) read.
 *
 * - **A value is `clone`'s** where every write of it is a `clone` call or a copy of such a value, and
 *   it holds no value at the flow's entry (entry-values.ts), which it would hold before any write.
 * - **Each maps to the `clone` calls behind it,** so a reader can judge each call apart.
 */

import type { FlowFunction, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';
import { entryValuesOf } from './entry-values.ts';

type Call = OperationOf<'call'>;

/** The values `clone` gives `flow`, each with the `clone` calls behind it (the banner). */
export function clonedValuesOf(
  flow: FlowFunction,
  isCloneCall: (call: Call) => boolean,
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
        return operation?.op === 'call' && isCloneCall(operation) ? [operation] : undefined;
      });
      if (calls.every((each) => each !== undefined)) {
        cloned.set(value, [...new Set(calls.flat())]);
        grew = true;
      }
    }
  }
  return cloned;
}
