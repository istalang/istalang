/**
 * What a type lacks to meet the associated types a trait requires (§8.2). A required associated type is met by the type's own (§5.2), which meets
 * the bound; a union or an `any` type has none, so it meets such a trait only for calls on its
 * values (../conformance.ts `callWitnessesFor`). A bound is judged as every condition is
 * (../../meets/ `meets`).
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { RequiredAssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { substituteCondition } from '../../../types/conditions/condition/index.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { constraintSubstitution } from '../../../types/traits/constraints/index.ts';
import { isSimpleKindBound } from '../../../types/traits/derived/data-kind.ts';
import { requirementsOf } from '../../../types/traits/trait-record.ts';
import type { TraitLack } from '../../../types/type/conditions.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import { meets } from '../../meets/index.ts';
import type { Asking } from '../../meets/matching.ts';

/**
 * The first associated type `constraint`'s trait requires that `type` lacks, or whose bound it
 * doesn't meet. A union has none of its own (§5.2), so it never meets such a
 * trait as a type; a call on its values runs its members' functions (`callWitnessesFor`).
 */
export function associatedShortfall(
  checker: CheckerContext,
  type: Type,
  constraint: TraitBound,
  asking: Asking,
): TraitLack | undefined {
  const substitution = constraintSubstitution(constraint, type);
  const record = checker.traitRecordOf(constraint.trait);
  for (const { name, declaration: requirement } of requirementsOf(record, 'associated')) {
    const associated =
      type.kind === 'union' ? undefined : checker.typeRules.associatedType(type, name);
    if (associated === undefined) {
      return { kind: 'noAssociated', name, union: type.kind === 'union' };
    }
    // One naming no type is the type's own, reported where an instantiation reaching it is written.
    const unmet =
      associated.kind === 'error'
        ? undefined
        : boundShortfall(checker, { requirement, associated, substitution }, asking);
    if (unmet !== undefined) {
      return unmet;
    }
  }
  return undefined;
}

/** What `associated`, a type's own associated type, lacks to meet the bound of `requirement`. */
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
  asking: Asking,
): TraitLack | undefined {
  const condition = substituteCondition(
    checker.conditionOf(requirement.binder),
    substitution,
    checker.typeRules,
  );
  const met = meets(associated, condition, asking);
  if (met.kind === 'yes') {
    return;
  }
  const lacks = met.shortfall ?? unreachable('A requirement names no variable.');
  return {
    kind: 'associated',
    name: requirement.binder.name.text,
    type: associated,
    condition,
    lacks,
    defaultKind: lacks.kind === 'unmetTrait' && isSimpleKindBound(checker, lacks.bound),
  };
}
