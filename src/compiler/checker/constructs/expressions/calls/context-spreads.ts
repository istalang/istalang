/**
 * A struct spread filling a call's context (§6.1, proposal 24): `body(...s)`, the last argument of a
 * call of a function value taking a context, `s` a struct holding its fields by name. It is the one
 * way to pass a context whole, so a function handed a context, `Using`'s `op_call`, passes it on.
 *
 * - Each field of the context is the field of its name in `s`, within its type; one `s` lacks is
 *   `none` where its type admits it, and reported where it doesn't; one only `s` holds is dropped,
 *   as a wrap drops it (lowering/functions/fits/wrapping.ts `contextRebuilt`).
 * - A context a type parameter `S` is (`fn() using S`) is filled by a struct spreading `S`'s fields
 *   (`struct Using<S: {}> { ...S }`), or by a value of `S` itself: what every instantiation builds
 *   the context of by name.
 * - It fills the context whole, so no function around the call provides any of it.
 */

import { callerParameter } from '../../../../../foundation/language/well-known/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { WrittenArgument } from '../../../resolution/calls/resolve/index.ts';
import { admitsNone } from '../../../types/algebra/index.ts';
import { isBelow } from '../../../types/algebra/questions.ts';
import { sameNormalForm } from '../../../types/identity/identity.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { isStructType } from '../../../types/traits/fields/struct-keys.ts';
import type { FunctionType, Type } from '../../../types/type/index.ts';
import { spreadOf } from '../../declarations/layout/spreads.ts';

/** The argument of `written` filling `callee`'s context, checked; none where no spread fills it. */
export function contextSpreadOf(
  context: BodyContext,
  written: readonly WrittenArgument[],
  callee: FunctionType,
): WrittenArgument | undefined {
  const last = written.at(-1);
  const needed = callee.context;
  if (needed === undefined || last?.isSpread !== true || last.type === undefined) {
    return undefined;
  }
  // A literal's type its call may still be inferring is read as a choice made now reads it.
  const given = context.scopes.choosing(last.type, last.node);
  if (!isStructType(given) && given.kind !== 'parameter') {
    return undefined;
  }
  checkFilling(context, { at: last, given }, needed);
  return last;
}

/** Reports what of `needed` the struct `given`, spread at `at`, doesn't fill (the banner). */
function checkFilling(
  context: BodyContext,
  { at, given }: { readonly at: WrittenArgument; readonly given: Type },
  needed: Type,
): void {
  const { span } = at.node;
  if (needed.kind !== 'anonymous') {
    const spread = given.kind === 'nominal' ? spreadOf(context.checker, given) : given;
    if (spread === undefined || (!sameNormalForm(spread, needed) && needed.kind !== 'error')) {
      context.report(checkerDiagnostics.contextSpreadMisfit(span, typeText(needed), undefined));
    }
    return;
  }
  const rules = context.checker.typeRules;
  const fields = context.checker.fieldsOf(given) ?? [];
  for (const field of needed.fields.filter(({ name }) => name !== callerParameter)) {
    const found = fields.find(({ name }) => name === field.name);
    const fits =
      found === undefined
        ? admitsNone(field.type, rules).kind === 'yes'
        : isBelow(found.type, field.type, rules).kind !== 'no';
    if (!fits) {
      const wanted = `${field.name}: ${typeText(field.type)}`;
      context.report(
        checkerDiagnostics.contextSpreadMisfit(span, wanted, found && typeText(found.type)),
      );
    }
  }
}
