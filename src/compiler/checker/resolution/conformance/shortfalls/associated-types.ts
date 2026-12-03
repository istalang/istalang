/**
 * What a type lacks to meet the associated types a trait requires (§8.2), in words a diagnostic
 * finishes ("it needs …"). A required associated type is met by the type's own (§5.2), which meets
 * the bound; a union or an `any` type has none, so it meets such a trait only for calls on its
 * values (../conformance.ts `callWitnessesFor`). A bound's shape is judged as index.ts
 * judges one.
 */

import type { RequiredAssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { substituteCondition } from '../../../types/conditions/condition.ts';
import { guaranteedBy } from '../../../types/conditions/reading/guarantees.ts';
import { isOneMember } from '../../../types/fitting/member-arguments.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { conditionText } from '../../../types/text/condition-text.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { constraintSubstitution } from '../../../types/traits/constraints/index.ts';
import { requiredAssociatedTypes } from '../../../types/traits/constraints/required-members.ts';
import { isSimpleKindBound } from '../../../types/traits/derived/data-kind.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import { type Meets, structShortfall } from './index.ts';

/**
 * The first associated type `constraint`'s trait requires that `type` lacks, or whose bound it
 * doesn't meet, said as it lacks it. A union has none of its own (§5.2), so it never meets such a
 * trait as a type; a call on its values runs its members' functions (`callWitnessesFor`).
 */
export function associatedShortfall(
  checker: CheckerContext,
  type: Type,
  constraint: TraitBound,
  meets: Meets,
): string | undefined {
  const substitution = constraintSubstitution(constraint, type);
  for (const requirement of requiredAssociatedTypes(constraint.trait)) {
    const name = requirement.binder.name.text;
    if (type.kind === 'union') {
      return `an associated type '${name}', which a union never has, each member having its own`;
    }
    const associated = checker.typeRules.associatedType(type, name);
    if (associated === undefined) {
      return `an associated type '${name}'`;
    }
    // One naming no type is the type's own, reported where an instantiation reaching it is written.
    const unmet =
      associated.kind === 'error'
        ? undefined
        : boundShortfall(checker, { requirement, associated, substitution }, meets);
    if (unmet !== undefined) {
      return unmet;
    }
  }
  return undefined;
}

/** The bound of a requirement `associated`, a type's own associated type, doesn't meet, as said. */
function boundShortfall(
  checker: CheckerContext,
  {
    requirement,
    associated,
    substitution,
  }: {
    readonly requirement: RequiredAssociatedType;
    readonly associated: Type;
    readonly substitution: Substitution;
  },
  meets: Meets,
): string | undefined {
  const rules = checker.typeRules;
  const condition = substituteCondition(
    checker.conditionOf(requirement.binder),
    substitution,
    rules,
  );
  const { memberOf: union, traits, shape } = guaranteedBy(condition);
  if (union !== undefined && !isOneMember(union, associated, checker.fitting)) {
    return `its associated type '${requirement.binder.name.text}' (${typeText(associated)}) to be one member of ${typeText(union)}`;
  }
  const unmet = traits.find((bound) => !meets(associated, bound));
  if (
    unmet === undefined &&
    (shape === undefined || structShortfall(checker, associated, shape, meets) === undefined)
  ) {
    return;
  }
  const needed = `its associated type '${requirement.binder.name.text}' (${typeText(associated)}) to be ${conditionText(condition, () => false)}`;
  // The kind bound is most often one nobody wrote (§8.2), so the way to widen it is named.
  return unmet !== undefined && isSimpleKindBound(checker, unmet)
    ? `${needed}; an associated type holds only simple data unless its bound allows more, as 'DataKind<"live" | "simple">' does`
    : needed;
}
