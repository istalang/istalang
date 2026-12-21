/**
 * What the registers of a flow's values are named by for a `park` keeping them
 * (../functions/code/keep-keys.ts): a temporary by its site, a global by its name, and what an
 * operation allocated beside its value by the operation's site and their order there. A variable's
 * register is named where it is declared (variables.ts `declareRegister`).
 */

import type { Register } from '../../../definition/operands.ts';
import type { FlowValue } from '../../checker/surface/flow/flow-ir.ts';
import type { NodeOf } from '../../syntax/tree/node.ts';
import type { CodeContext } from '../context.ts';

/** Names `register`, `value`'s (the banner). */
export function nameValue(context: CodeContext, value: FlowValue, register: Register): void {
  const { code } = context;
  if (value.kind === 'temporary') {
    const { site, role } = value;
    code.keys.name(register, () =>
      context.keyOf({ at: site, ...(role === undefined ? {} : { role }) }),
    );
  } else if (value.kind === 'global') {
    code.keys.name(register, () => context.keyOf({ role: `global.${value.entity.name.text}` }));
  }
}

/** Names `extras`, what the operation at `site` allocated beside its value, by their order. */
export function nameExtras(
  context: CodeContext,
  site: NodeOf<string>,
  extras: readonly Register[],
): void {
  extras.forEach((extra, position) => {
    context.code.keys.name(extra, () =>
      context.keyOf({ at: site, role: `extra${String(position)}` }),
    );
  });
}
