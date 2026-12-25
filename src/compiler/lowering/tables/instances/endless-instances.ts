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
 * - The limit is far past what code writes (a type nested twenty deep is unreadable) and far
 *   short of the depth a recursive walk survives, so neither side of it needs tuning.
 * - The depth is counted on a stack of its own: the types measured are the ones too deep to recurse
 *   into, once the limit is what failed to hold.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { FunctionInstance } from '../../../checker/surface/calls/witness-closing/index.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { typeChildren } from '../../../checker/types/type/type-children.ts';

/** How deep an instance's type arguments may nest (the banner). */
const deepestNesting = 100;

/** Whether `type` holds a type more than `limit` levels inside it. */
function nestsDeeperThan(type: Type, limit: number): boolean {
  const inside: { readonly type: Type; readonly depth: number }[] = [{ type, depth: 0 }];
  for (let next = inside.pop(); next !== undefined; next = inside.pop()) {
    if (next.depth > limit) {
      return true;
    }
    for (const child of typeChildren(next.type)) {
      inside.push({ type: child, depth: next.depth + 1 });
    }
  }
  return false;
}

/** Refuses `instance` where its type arguments nest as only an endless instantiation's do. */
export function refuseEndless({ declaration, typeArguments }: FunctionInstance): void {
  if (typeArguments.some((argument) => nestsDeeperThan(argument, deepestNesting))) {
    unreachable(
      `An instance of '${declaration.name.text}' has type arguments nested more than ${String(deepestNesting)} deep: an endless instantiation the expansion rule (5111) let through.`,
    );
  }
}
