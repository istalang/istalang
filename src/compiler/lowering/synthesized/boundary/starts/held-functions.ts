/**
 * What a host starts each function a top-level constant holds as (§17.3): a named function at the
 * instance written there, and a lambda as a start of its own, keyed by the constant's key with its
 * place spelled after the name (`/pkg/app.page.open(Int)`), its whole value's by the name alone.
 * One rule (`startTargetAt`), read by a whole build's walk here and by a program interface's export
 * at each function it meets, both over the same places (../constant-places.ts), so a function an
 * exported constant holds has a key exactly when the build lists its start, which is where
 * `runtime.keyOf` finds it.
 *
 * - **Typed as its place types it**: a lambda starts as the function type where it stands (a
 *   field's, an element's, the constant's own for its whole value), whatever conversion its value
 *   took, as reading the constant there gives it.
 * - **A lambda needs a place a key can name**; a named function's key is its own wherever it
 *   stands, so one reached at no such place (a map keyed by a struct) still starts.
 */

import type { HoldingPath } from '../../../../../foundation/language/values/constant-data.ts';
import { instanceOf } from '../../../../checker/surface/calls/witness-closing/index.ts';
import {
  type ConstantForm,
  type FunctionForm,
  lambdaRunBy,
} from '../../../../checker/surface/declared/constant-form.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import type { ConstantDeclaration } from '../../../../syntax/declarations/index.ts';
import type { Lowering } from '../../../context.ts';
import type { InstanceEntry, StartTarget } from '../../../tables/entries.ts';
import { placesOf } from '../constant-places.ts';

/** What a host starts each function `constant` holds as, in its value's order (the banner). */
export function heldStartsOf(
  lowering: Lowering,
  constant: ConstantDeclaration,
): readonly StartTarget[] {
  const walk = (
    form: ConstantForm,
    type: Type | undefined,
    path: HoldingPath | undefined,
  ): StartTarget[] => {
    switch (form.kind) {
      case 'function': {
        const target = startTargetAt(constant, form, type, path);
        return target === undefined ? [] : [target];
      }
      case 'member':
      case 'any':
        return walk(form.value, form.member, path);
      default:
        return placesOf(lowering, form, type).flatMap(({ form: part, type: partType, step }) =>
          walk(
            part,
            partType,
            path === undefined || step === undefined ? undefined : [...path, step],
          ),
        );
    }
  };
  const written = lowering.tables.declared.writtenConstantOf(constant);
  return written?.form === undefined ? [] : walk(written.form, written.type, []);
}

/**
 * What a host starts `form` as, of `type` at `path` in `constant`'s value (the banner): none for a
 * lambda of no constant (an annotation's value), at no place a key names, or of no function type.
 */
export function startTargetAt(
  constant: ConstantDeclaration | undefined,
  form: FunctionForm,
  type: Type | undefined,
  path: HoldingPath | undefined,
): StartTarget | undefined {
  const named = namedStartOf(form);
  if (named !== undefined) {
    return named;
  }
  const placed = constant !== undefined && path !== undefined && type?.kind === 'function';
  return placed && lambdaRunBy(form) !== undefined
    ? { kind: 'heldLambda', constant, path, form, type }
    : undefined;
}

/** The instance a named function's value starts, through every conversion; none for a lambda. */
function namedStartOf(form: FunctionForm): InstanceEntry | undefined {
  const { code } = form;
  switch (code.kind) {
    case 'named':
      return { kind: 'instance', instance: instanceOf(code.call) };
    case 'converted':
      return code.value.kind === 'function' ? namedStartOf(code.value) : undefined;
    case 'lambda':
      return undefined;
    default: {
      const unhandled: never = code;
      return unhandled;
    }
  }
}
