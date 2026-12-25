/**
 * What holds a parameter's value under another name, read off a flow: the variables bound to it
 * through copies, to a fixed point, and the temporaries copied out of any of them. One bound
 * through anything else (a read part, a call's result) is a value of its own. The words' checks
 * follow a parameter through these alike: what changes it, where it is kept directly, and what
 * each read of it does with it (`readsOfBound`).
 */

import type { FlowFunction, Operation, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';
import { usesOf } from '../../surface/flow/uses.ts';

/**
 * The variables holding `parameter`'s value, it among them, bound through copies, and the
 * temporaries copied out of any of them.
 */
export function boundTo(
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

/** A read of a parameter under one of its names: by an operation, or by its block's exit (none). */
interface NamedRead {
  readonly value: ValueId;
  readonly operation: Operation | undefined;
}

/**
 * Every name `flow` holds `parameter`'s value under (`boundTo`), and each read of one, in the
 * flow's order per name: what a check of how a parameter is used asks its question of.
 */
export function readsOfBound(
  flow: FlowFunction,
  parameter: ValueId,
): {
  readonly holders: ReadonlySet<ValueId>;
  readonly named: ReadonlySet<ValueId>;
  readonly reads: readonly NamedRead[];
} {
  const { holders, copies } = boundTo(flow, parameter);
  const named = new Set([...holders, ...copies]);
  const reads = [...named].flatMap((value) =>
    (usesOf(flow).reads.get(value) ?? []).map(({ block, index }) => ({
      value,
      operation: flow.blocks[block]?.operations[index],
    })),
  );
  return { holders, named, reads };
}
