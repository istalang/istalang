/**
 * What holds a parameter's value under another name, read off a flow: the variables bound to it
 * through copies, to a fixed point, and the temporaries copied out of any of them. One bound
 * through anything else (a read part, a call's result) is a value of its own. The words' checks
 * follow a parameter through these alike: what changes it, and where it is kept directly.
 */

import type { FlowFunction, OperationOf, ValueId } from '../../surface/flow/flow-ir.ts';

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
