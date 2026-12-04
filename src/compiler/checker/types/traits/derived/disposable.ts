/**
 * Whether a type's values are disposable (§16): one a `dispose` takes as `self`, which
 * rules/disposal/disposal.ts finds and `checker.disposalOf` keeps, or a type known by its
 * constraints whose traits require a `dispose`, as `Disposable` does (§8.4), or within a disposable
 * type. It sits with the traits derived from a type's form, beneath the rules, so sendability
 * (sendability.ts) and the rules that dispose read one answer.
 */

import { disposeFunction } from '../../../../../foundation/language/well-known/implicit-calls.ts';
import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { guaranteedBy, holdingTypeOf } from '../../conditions/reading/guarantees.ts';
import type { Type } from '../../type/index.ts';
import { askGuaranteed, type Guaranteed } from '../../type/value-guarantees.ts';
import { knownOf } from '../conditions/known.ts';
import { requiredFunctionsOf } from '../trait-record.ts';

/**
 * Whether a type known by its constraints is disposable: its traits require a `dispose`, as
 * `Disposable` does, or it is exactly or within a disposable type, each value of it being one (proposal 22).
 */
const requiresDispose = (checker: CheckerContext, type: Type): boolean => {
  const guaranteed = guaranteedBy(knownOf(checker, type));
  const holding = holdingTypeOf(guaranteed);
  return (
    guaranteed.traits.some(({ trait }) =>
      requiredFunctionsOf(checker, trait).some(({ name }) => name.text === disposeFunction),
    ) ||
    (holding !== undefined && isDisposable(checker, holding))
  );
};

/** A type whose values are never disposable. */
const neverDisposable = (): boolean => false;

/** Whether values of each kind of type are disposable (`isDisposable`). */
const disposability: Handlers<CheckerContext, Guaranteed, [], boolean> = {
  nominal: (checker, type) => checker.disposalOf(type).kind !== 'none',
  parameter: requiresDispose,
  variable: requiresDispose,
  associated: requiresDispose,
  field: requiresDispose,
  difference: requiresDispose,
  any: requiresDispose,
  primitive: neverDisposable,
  literal: neverDisposable,
  union: neverDisposable,
  keys: neverDisposable,
  mapped: neverDisposable,
  match: neverDisposable,
  recursive: neverDisposable,
  anonymous: neverDisposable,
  tuple: neverDisposable,
  function: neverDisposable,
  error: neverDisposable,
};

/**
 * Whether values of `type` are disposable: a handle with a `dispose`, or a type parameter or an
 * `any` type whose constraints require one, as `Disposable` does, so every type meeting them has
 * one (§8.4); a meet or a difference where a type a value of it is a value of is (Rule 6).
 */
export function isDisposable(checker: CheckerContext, type: Type): boolean {
  return askGuaranteed(
    type,
    (part) => handlerOf(disposability, part)(checker, part),
    (answers) => answers.some(Boolean),
  );
}
