/**
 * A function value of one context fitted where a function of another is expected (proposal 24):
 * as if `fn(…): f(…)` were written, a wrap building the context the value needs out of the one its
 * calls are given, a conversion a fit tries beside the async one (../index.ts).
 *
 * - The expected context implies the value's: each field the value needs is one the expected
 *   context holds, of a type that fits the value's field, or else an optional one, which the wrap
 *   fills with `none`. A field only the expected context holds is dropped.
 * - Not shape implication (§8.6 `implies`): a context is a struct of exactly its fields, and a
 *   field only the value needs is `none`, which no shape gap gives.
 * - The value is otherwise the expected function, as it is, or that function made async (§6.4),
 *   which the same wrap does: it converts the context and nothing else, so a value differing in
 *   more fits only where the parts fit on their own.
 */

import { callerParameter } from '../../../../../../foundation/language/well-known/index.ts';
import { functionType } from '../../../type/functions/function-types.ts';
import type { FieldMember, FunctionType, Type } from '../../../type/index.ts';
import { noneType } from '../../../type/primitives.ts';
import { type AsyncRules, asyncFitOf } from './made-async.ts';

/**
 * What judging a context's wrap reads: whether a value fits as it is, or at all, and the futures a
 * wrap making it async too reads.
 */
type ContextRules = AsyncRules & {
  readonly fits: (found: Type, expected: Type) => boolean;
};

/**
 * `source`, a function value, as the function of `target`'s context its wrap makes of it, where
 * `target` is a function of another context that implies `source`'s (the banner). Undefined where
 * it doesn't fit so.
 */
export function contextFitOf(
  source: Type,
  target: Type,
  rules: ContextRules,
): FunctionType | undefined {
  if (source.kind !== 'function' || target.kind !== 'function') {
    return undefined;
  }
  const unfilled = contextUnfilled(source.context, target.context, rules.fits);
  if (unfilled === undefined || unfilled.length > 0 || bothEmpty(source, target)) {
    return undefined;
  }
  const made = functionType({ ...source, context: target.context });
  return rules.exact(target, made) ? made : asyncFitOf(made, target, rules);
}

/** Whether neither function reads or gives a context field, which no wrap is needed for. */
function bothEmpty(source: FunctionType, target: FunctionType): boolean {
  return (
    contextFieldsOf(source.context)?.length === 0 && contextFieldsOf(target.context)?.length === 0
  );
}

/**
 * The fields of the context `needed` that the context `given` doesn't fill, by name, each judged by
 * `fits` (`unfilledFields`): what a function reading `needed` lacks where a call fills only
 * `given`. Undefined where an instantiation decides either context's fields.
 */
export function contextUnfilled(
  needed: Type | undefined,
  given: Type | undefined,
  fits: (found: Type, wanted: Type) => boolean,
): readonly FieldMember[] | undefined {
  const neededFields = contextFieldsOf(needed);
  const givenFields = contextFieldsOf(given);
  if (neededFields === undefined || givenFields === undefined) {
    return undefined;
  }
  const givenOf = (name: string) => givenFields.find((each) => each.name === name)?.type;
  return unfilledFields(neededFields, givenOf, fits);
}

/**
 * The fields of the context `needed` that `found` doesn't fill (§6.1), the one rule every filling
 * of a context by name reads (a wrap's, a spread's, what functions around a call provide): each
 * but `__caller`, the call's own to give, whose value `found` gives is not within its type by
 * `fits`, `none` standing for one it gives none of.
 */
export function unfilledFields(
  needed: readonly FieldMember[],
  found: (name: string) => Type | undefined,
  fits: (found: Type, wanted: Type) => boolean,
): readonly FieldMember[] {
  return needed.filter(
    (field) => field.name !== callerParameter && !fits(found(field.name) ?? noneType, field.type),
  );
}

/**
 * The fields of a function's context, by name: none for a function with none; undefined for one
 * whose fields an instantiation decides.
 */
export function contextFieldsOf(context: Type | undefined): readonly FieldMember[] | undefined {
  if (context === undefined) {
    return [];
  }
  return context.kind === 'anonymous' ? context.fields : undefined;
}
