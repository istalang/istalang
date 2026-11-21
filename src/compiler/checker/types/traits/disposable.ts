/**
 * Whether a type's values are disposable (§16): one a `dispose` takes as `self`, which
 * rules/disposal/disposal.ts finds and `checker.disposalOf` keeps, or a type known by its
 * constraints whose traits require a `dispose`, as `Disposable` does (§8.4). It sits with the
 * traits derived from a type's form, beneath the rules, so sendability (sendability.ts) and the
 * rules that dispose read one answer.
 */

import { disposeFunction } from '../../../../foundation/language/well-known/implicit-calls.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { Type } from '../type/index.ts';
import { guaranteedTypesOf } from '../type/value-guarantees.ts';
import { requiredFunctions } from './constraints.ts';
import { knownConstraints } from './known-constraints.ts';

/** Whether a type known by its constraints requires a `dispose`, as `Disposable` does. */
const requiresDispose = (checker: CheckerContext, type: Type): boolean =>
  knownConstraints(checker, type).some(({ trait }) =>
    requiredFunctions(trait).some(({ name }) => name.text === disposeFunction),
  );

/** Whether a type a value of `type` is a value of is disposable, so the value is too (Rule 6). */
const disposableThroughGuarantees = (checker: CheckerContext, type: Type): boolean =>
  guaranteedTypesOf(type).some((each) => isDisposable(checker, each));

/** A type whose values are never disposable. */
const neverDisposable = (): boolean => false;

/** Whether values of each kind of type are disposable (`isDisposable`). */
const disposability: Handlers<CheckerContext, Type, [], boolean> = {
  nominal: (checker, type) => checker.disposalOf(type).kind !== 'none',
  parameter: requiresDispose,
  variable: requiresDispose,
  associated: requiresDispose,
  field: requiresDispose,
  any: requiresDispose,
  primitive: neverDisposable,
  literal: neverDisposable,
  union: neverDisposable,
  meet: (checker, type) => disposableThroughGuarantees(checker, type),
  difference: (checker, type) => disposableThroughGuarantees(checker, type),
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
 * one (§8.4).
 */
export function isDisposable(checker: CheckerContext, type: Type): boolean {
  return handlerOf(disposability, type)(checker, type);
}
