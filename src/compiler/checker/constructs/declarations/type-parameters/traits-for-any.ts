/**
 * The hint where a function's `T: any(C)` asks nothing `T: C` doesn't give (proposal 22, Rule 3;
 * §8.5). The two differ in two ways: `within any(C)` steers inference, joining the several types a
 * call gives `T` into an `any(C)`, and only `T: C` lets the body call a static requirement. A call
 * gives `T` one type of its arguments only where `T` is the whole type of one parameter, no rest
 * one, and no other parameter, nor another type parameter's condition, names it: there both admit
 * the same calls and settle `T` alike, so `any` serves nothing. The result type takes no part, since
 * it gives `T` no argument's type. Only for traits: for a shape, `any` admits other types (Rule 1).
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import { type TypeBinder, typeParametersOf } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { SignatureParameter } from '../../../check.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { distributedOf } from '../../../types/conditions/reading/distributed.ts';
import { typesNamedBy } from '../../../types/conditions/reading/named-types.ts';
import { mentions } from '../../../types/parts/type-parts.ts';
import { traitBoundText, typeText } from '../../../types/text/type-text.ts';
import type { Condition } from '../../../types/type/conditions/conditions.ts';
import type { AnyType, Type } from '../../../types/type/index.ts';

/** Hints each type parameter of `node` whose `any` of traits could be the traits themselves. */
export function hintTraitsForAny(
  checker: CheckerContext,
  module: ModuleId,
  node: FunctionDeclaration,
): void {
  const binders = typeParametersOf(node.typeParameters);
  for (const binder of binders) {
    const any = anyOfTraits(checker.conditionOf(binder));
    const others = binders.filter((other) => other !== binder);
    if (
      any !== undefined &&
      binder.condition !== undefined &&
      takesOneType(
        binder,
        checker.parametersOf(node),
        others.map((other) => checker.conditionOf(other)),
      )
    ) {
      const traits = any.traitBounds.map((bound) => traitBoundText(bound)).join(' & ');
      checker.report(
        module,
        checkerDiagnostics.traitsForAny(
          binder.condition.span,
          binder.name.text,
          typeText(any),
          traits,
        ),
      );
    }
  }
}

/** The `any` of declared traits that is all `condition` asks, if it is. */
function anyOfTraits(condition: Condition): AnyType | undefined {
  const [only, ...more] = distributedOf(condition);
  if (only === undefined || more.length > 0) {
    return undefined;
  }
  const { within, memberOf, exactly, shape, variables } = only;
  const asksMore =
    memberOf !== undefined || exactly !== undefined || shape !== undefined || variables.length > 0;
  return within?.kind === 'any' &&
    !asksMore &&
    within.traitBounds.every(({ trait }) => trait.kind === 'TraitDeclaration')
    ? within
    : undefined;
}

/** Whether a call gives `binder` the type of one argument only (the banner). */
function takesOneType(
  binder: TypeBinder,
  parameters: readonly SignatureParameter[],
  others: readonly Condition[],
): boolean {
  const names = (type: Type) => mentions(type, binder);
  const whole = parameters.filter(
    ({ type, rest }) =>
      rest === undefined && type.kind === 'parameter' && type.declaration === binder,
  );
  const nested = parameters.filter(
    (parameter) => !whole.includes(parameter) && names(parameter.type),
  );
  return (
    whole.length === 1 &&
    nested.length === 0 &&
    !others.some((condition) => typesNamedBy(condition).some(names))
  );
}
