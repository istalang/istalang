/**
 * How a function's hidden `__context` is filled (proposal 24): the struct of the context its callee
 * takes, built by one unit (`contextOf`), each field taken by its name from what provides it, an
 * optional one nothing provides `none`, which checking made sure of.
 *
 * - A call fills it (`calledContext`): `__caller` with its caller's key where the call is a direct
 *   or a constrained one written in a keyed function (§6.1), else nothing provides it. A hidden
 *   entry never provides, so a value call, a host's start, and a call no keyed function writes,
 *   give `none`.
 * - A wrap fills it from the context its own call was given (functions/fits/wrapping.ts
 *   `rebuiltContext`).
 */

import { spellingDigest } from '../../../definition/keys/digests.ts';
import type { Register } from '../../../definition/operands.ts';
import { externValue } from '../../../definition/values/builders.ts';
import { callerParameter, wellKnown } from '../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../foundation/structures/unreachable.ts';
import type { FieldMember, Type } from '../../checker/types/type/index.ts';
import type { AnchoredSpan } from '../../syntax/tree/positions.ts';
import type { CodeContext } from '../context.ts';
import { noneOf } from '../values/optionals.ts';
import { construct } from '../values/struct-values.ts';
import { memberConstant } from '../values/variant-values.ts';

/**
 * The context of type `type` a call passes its callee, written at `span`: `__caller` holding the
 * key `caller` gives where it gives one, every other field `none`.
 */
export function calledContext(
  context: CodeContext,
  type: Type,
  { span, caller }: { readonly span: AnchoredSpan; readonly caller: string | undefined },
): Register {
  return contextOf(context, type, span, (field) =>
    field.name === callerParameter && caller !== undefined
      ? callerKey(context, field.type, caller, span)
      : undefined,
  );
}

/**
 * A context of `type`, each field what `provided` gives for it, else `none`: the one builder of
 * every context a call or a wrap passes.
 */
export function contextOf(
  context: CodeContext,
  type: Type,
  span: AnchoredSpan,
  provided: (field: FieldMember) => Register | undefined,
): Register {
  if (type.kind !== 'anonymous') {
    return unreachable('A context is an anonymous struct once instantiated.');
  }
  const named = new Map(
    contextFieldsIn(context, type).map(
      (field) => [field.name, provided(field) ?? noneOf(context, field.type, span)] as const,
    ),
  );
  return construct(context, type, named, span);
}

/** The fields of the context of type `type`, in its layout. */
export function contextFieldsIn(context: CodeContext, type: Type): readonly FieldMember[] {
  return context.tables.declared.fieldsOf(type) ?? unreachable('A context has fields.');
}

/** The key `caller`, spelled, as a value of `type`, the prelude's `Caller?` (§6.1). */
function callerKey(context: CodeContext, type: Type, caller: string, span: AnchoredSpan): Register {
  const { tables } = context;
  const member = context.checker.wellKnownType(wellKnown.caller) ?? unreachable('No `Caller`.');
  const holder = type.kind === 'union' ? type : unreachable('`Caller?` is one.');
  const keyValue = externValue(tables.types.index(member), spellingDigest(caller));
  return context.constant(memberConstant(tables, { holder, member }, keyValue), holder, span);
}
