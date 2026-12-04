/**
 * What a type lacks to meet the associated types a trait requires (§8.2), in words a diagnostic
 * finishes ("it needs …"). A required associated type is met by the type's own (§5.2), which meets
 * the bound; a union or an `any` type has none, so it meets such a trait only for calls on its
 * values (../conformance.ts `callWitnessesFor`). A bound is judged as every condition is
 * (../../meets/ `meets`), and worded here.
 */

import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import type { RequiredAssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { substituteCondition } from '../../../types/conditions/condition/index.ts';
import type { Substitution } from '../../../types/parts/substitution.ts';
import { conditionText } from '../../../types/text/condition-text.ts';
import { typeText } from '../../../types/text/type-text.ts';
import { constraintSubstitution } from '../../../types/traits/constraints/index.ts';
import { isSimpleKindBound } from '../../../types/traits/derived/data-kind.ts';
import { requirementsOf } from '../../../types/traits/trait-record.ts';
import type { TraitBound, Type } from '../../../types/type/index.ts';
import { meets } from '../../meets/index.ts';
import type { Asking } from '../../meets/matching.ts';

/**
 * The first associated type `constraint`'s trait requires that `type` lacks, or whose bound it
 * doesn't meet, said as it lacks it. A union has none of its own (§5.2), so it never meets such a
 * trait as a type; a call on its values runs its members' functions (`callWitnessesFor`).
 */
export function associatedShortfall(
  checker: CheckerContext,
  type: Type,
  constraint: TraitBound,
  asking: Asking,
): string | undefined {
  const substitution = constraintSubstitution(constraint, type);
  const record = checker.traitRecordOf(constraint.trait);
  for (const { name, declaration: requirement } of requirementsOf(record, 'associated')) {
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
        : boundShortfall(checker, { requirement, associated, substitution }, asking);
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
  asking: Asking,
): string | undefined {
  const condition = substituteCondition(
    checker.conditionOf(requirement.binder),
    substitution,
    checker.typeRules,
  );
  const met = meets(associated, condition, asking);
  if (met.kind === 'yes') {
    return;
  }
  const lacking = met.shortfall ?? unreachable('A requirement names no variable.');
  const name = requirement.binder.name.text;
  const owned = `its associated type '${name}' (${typeText(associated)}) to be`;
  if (lacking.kind === 'notOneMember') {
    return `${owned} one member of ${typeText(lacking.union)}`;
  }
  const needed = `${owned} ${conditionText(condition, () => false)}`;
  // The kind bound is most often one nobody wrote (§8.2), so the way to widen it is named.
  return lacking.kind === 'unmetTrait' && isSimpleKindBound(checker, lacking.bound)
    ? `${needed}; an associated type holds only simple data unless its bound allows more, as 'DataKind<"live" | "simple">' does`
    : needed;
}
