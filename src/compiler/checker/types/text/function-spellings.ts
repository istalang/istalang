/**
 * Which spelling a function type takes (§6.4), decided apart from printing it: `Fn<…>` where its
 * sendability or mark is a set no head's word spells, with the slots its defaults don't
 * already give, and `async fn` where it gives a future of its own kind.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { isConcreteKind } from '../type/functions/code-kinds.ts';
import { isFnDefault, sendabilityOf } from '../type/functions/function-qualifiers.ts';
import type { FunctionType, Type } from '../type/index.ts';
import { hasPreludeName } from '../type/well-known.ts';

/** Whether `type` is written as `Fn<…>`. */
export function spelledAsFn({ mark, send }: FunctionType): boolean {
  return !isConcreteKind(mark) || sendabilityOf(send) === undefined;
}

/** The mark and sendability `Fn<…>` writes after the result: up to the last not its default. */
export function writtenFnSlots(type: FunctionType): readonly Type[] {
  const slots = [
    ['mark', type.mark],
    ['send', type.send],
  ] as const;
  const kept = slots.findLastIndex(([role, slot]) => !isFnDefault(role, slot));
  return slots.slice(0, kept + 1).map(([, slot]) => slot);
}

/**
 * The value of the future `type`'s call gives where that future is of the function's own kind:
 * the prelude's `Future`, whose name no module may reuse (§13.1); undefined for any other result.
 */
export function ownFutureValue(type: FunctionType): Type | undefined {
  const { result, mark } = type;
  if (result.kind !== 'nominal' || !hasPreludeName(result, wellKnown.future)) {
    return undefined;
  }
  const [value, kind] = result.arguments;
  return kind !== undefined && sameNormalForm(kind, mark) ? value : undefined;
}
