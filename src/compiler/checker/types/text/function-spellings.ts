/**
 * Which spelling a function type takes (§6.4), decided apart from printing it: `Fn<…>` where its
 * sendability or mark is a set no head's word spells, with the slots its defaults don't
 * already give, and `async fn` where it gives a future of its own kind.
 */

import { callerParameter, wellKnown } from '../../../../foundation/language/well-known/index.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { isConcreteMark } from '../type/functions/code-marks.ts';
import { isFnDefault, sendabilityOf } from '../type/functions/function-qualifiers.ts';
import type { FunctionType, Type } from '../type/index.ts';
import { hasPreludeName } from '../type/well-known.ts';

/** Whether `type` is written as `Fn<…>`. */
export function spelledAsFn({ mark, send }: FunctionType): boolean {
  return !isConcreteMark(mark) || sendabilityOf(send) === undefined;
}

/**
 * The `using` clause of a function taking `context` as written (§6.1), ` using{g: Graph}` or
 * ` using S`, `text` spelling it: a function type's, or a declared function's, solved or written,
 * which is how an editor shows an inferred one; nothing where it writes none.
 */
export function usingText(context: Type | undefined, text: (type: Type) => string): string {
  const written = writtenContextOf(context);
  if (written === undefined) {
    return '';
  }
  // Braces follow `using` as they follow a struct's name, as the formatter writes them. Decided by
  // the text, not the type's kind: a clause written as a shape is an anonymous struct spelled by
  // the shape's name.
  const spelled = text(written);
  return spelled.startsWith('{') ? ` using${spelled}` : ` using ${spelled}`;
}

/**
 * The context a function type's text writes (§6.1): its own, but `__caller`, a hidden entry no
 * clause writes; undefined where that leaves none.
 */
function writtenContextOf(context: Type | undefined): Type | undefined {
  if (context?.kind !== 'anonymous') {
    return context;
  }
  const fields = context.fields.filter(({ name }) => name !== callerParameter);
  return fields.length === 0 ? undefined : { ...context, fields };
}

/**
 * The mark, sendability and context `Fn<…>` writes after the result: up to the last not its
 * default, the context's being none.
 */
export function writtenFnSlots(type: FunctionType): readonly Type[] {
  const context = writtenContextOf(type.context);
  if (context !== undefined) {
    return [type.mark, type.send, context];
  }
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
