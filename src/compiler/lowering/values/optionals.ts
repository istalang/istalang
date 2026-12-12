/**
 * Optionals in lowered code (§4.2, §10.4): `T?` is the union `T | None` (members/index.ts), and this is the one
 * place that tests one for `none`, for `none` itself, `??`, optional propagation, optional chains and a range's left-out
 * end, as their flows branch (lowering/flow/exits.ts).
 *
 * - `none` is the `None` member of the optional expected, or `null`, the one value of `None`, where
 *   `None` itself is.
 * - Reading one tests whether it is `none` and, where it isn't, carries on with it as the type the
 *   reader asks for: what remains without `None`, or the optional itself, as `a ?? b` gives when
 *   `b` is optional too.
 * - An instantiation may collapse an optional (§8.1): `T?` with `T = None` is `None`, whose one
 *   value is always absent, and with `T = Int?` is `Int?`, which a value of `T` is already, so it
 *   goes in as it is; with `T = any(Sendable)`, which takes `None` whole (§4.2), it is that `any`
 *   type, holding `none` as any other value (members/holdings.ts).
 * - A type that holds no `none` is always present: an operator the checker warned of as doing
 *   nothing, or a type parameter's (`T ?? x` with `T = Int`), so one rule serves every type.
 */

import type { Register } from '../../../definition/operands.ts';
import type { Type } from '../../checker/types/type/index.ts';
import { isPrimitive, noneType } from '../../checker/types/type/primitives.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext, TypedValue } from '../context.ts';
import type { Label } from '../functions/code/written-code.ts';
import { holdingOf } from './members/holdings.ts';
import { oneValueIn, outOfUnion } from './members/index.ts';
import { jumpIfHeld } from './members/tests.ts';

/** `none` as a value of `type`: an optional, `None` itself, or an `any` type that took it whole. */
export function noneOf(context: CodeContext, type: Type, span: AnchoredSpan): Register {
  return oneValueIn(context, type, noneType, span);
}

/** Jumps to `present` where `value` holds a value, else to `none`. */
export function branchOnPresent(
  context: CodeContext,
  value: TypedValue,
  { present, none }: { readonly present: Label; readonly none: Label },
  span: AnchoredSpan,
): void {
  if (isPrimitive(value.type, 'None')) {
    context.code.jump(none, span);
    return;
  }
  if (holdingOf(context, value.type, noneType) !== undefined) {
    jumpIfHeld(context, { value, member: noneType }, none, span);
  }
  context.code.jump(present, span);
}

/** The value `read` reads, where it isn't `none`, as `read.to`. */
export function insideOptional(
  context: CodeContext,
  read: TypedValue & { readonly to: Type },
  span: AnchoredSpan,
): Register {
  if (isPrimitive(read.type, 'None')) {
    return read.register;
  }
  return outOfUnion(context, read, read.to, span);
}
