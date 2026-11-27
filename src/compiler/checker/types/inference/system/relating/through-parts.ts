/**
 * What a meet or a difference over a variable being found tells inference (§4.2): it stands for
 * its parts holding one, a meet's parts and a difference's left side, wherever it stands, so each
 * relates there as the variable alone would, as TypeScript infers through an intersection. A value
 * given for `T & Int` bounds `T` below by its type, `Cell<T & Int>` taken as a `Cell<Int>` equates
 * `T` with `Int`, and `fn(T & Int)` given a `fn(Int)` bounds `T` above by `Int`. Whether the whole
 * then holds waits for the variables (Rule 2): it is fitted again once they settle, so `T - None`
 * given an `Int?` makes `T` an `Int?`, at which it refuses the value. One relation (relate.ts) and
 * one equality (equal.ts) read it here, so the two positions infer alike.
 */

import { reducesOnceKnown } from '../../../parts/knowing.ts';
import { openKeysIn } from '../../../parts/type-parts.ts';
import { type Answer, everyAsked, pendingAnswer } from '../../../type/answers.ts';
import type { OpenKey, Type } from '../../../type/index.ts';

/**
 * How `type`, a meet or a difference over a variable `isFinding` says is being found, relates: as
 * each part holding one does (`relatesAsPart`), then not yet; undefined for any other type.
 */
export function relatedThroughParts(
  type: Type,
  isFinding: (key: OpenKey) => boolean,
  relatesAsPart: (part: Type) => Answer,
): Answer | undefined {
  if ((type.kind !== 'meet' && type.kind !== 'difference') || !waitsOnFinding(type, isFinding)) {
    return undefined;
  }
  const parts = type.kind === 'meet' ? type.parts : [type.of];
  const holding = parts.filter((part) => openKeysIn(part).some(isFinding));
  return everyAsked([...holding.map((part) => () => relatesAsPart(part)), () => pendingAnswer]);
}

/**
 * Whether `type` waits on what inference is finding (Rule 2): it reduces once known
 * (`reducesOnceKnown`) and holds a parameter `isFinding` says is being found. One over the
 * enclosing body's parameters alone, as `S[K]` there, reduces no further while a call infers.
 */
export function waitsOnFinding(type: Type, isFinding: (parameter: OpenKey) => boolean): boolean {
  return reducesOnceKnown(type) && openKeysIn(type).some(isFinding);
}
