/**
 * Lowering's net under the expansion rule (§8.1, 5111): an instance whose type arguments nest
 * deeper than any program writes is refused as the compiler's own mistake.
 *
 * - A build lowers only what the rule passed (checker `Expansion.run`), which finds an endless
 *   instantiation by an edge for each way a call chooses what it instantiates. A way it has no edge
 *   for is a cycle it never sees, and lowering then follows it: each instance asks for the next,
 *   its type arguments one level deeper, until a walk over one of them overflows the stack, seconds
 *   later and naming nothing. This stops at the instance instead, with its function's name.
 * - It is an invariant error, not a diagnostic: the program's mistake is the rule's to report
 *   (5111), at a call, and what arrives here is a miss of the rule. Rejected: this limit as the
 *   rule itself (expansion/functions.ts, "Rejected"): a check lowers nothing, and a depth tells no
 *   endless instantiation from a deep one.
 * - How deep is too deep is the checker's own answer (types/type/type-children.ts `nestsTooDeep`), far past what
 *   code writes and far short of what a recursive walk survives.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { nestsTooDeep } from '../../../checker/types/type/type-children.ts';
import type { LoweredEntry } from '../entries.ts';

/**
 * Refuses `entry`, one lowered from a function's instance (its own, or an extern's computing its
 * defaults), where the instance's type arguments nest as only an endless instantiation's do.
 */
export function refuseEndless(entry: LoweredEntry): void {
  if (entry.kind !== 'instance' && entry.kind !== 'externDefaults') {
    return;
  }
  const { declaration, typeArguments } = entry.instance;
  if (typeArguments.some(nestsTooDeep)) {
    unreachable(
      `An instance of '${declaration.name.text}' has type arguments nested deeper than any code writes: an endless instantiation the expansion rule (5111) let through.`,
    );
  }
}
