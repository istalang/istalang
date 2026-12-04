/**
 * The functions the constraints a type is known by require (§8.1, §8.3;
 * ../../types/traits/conditions/known.ts). On a type parameter or an `any` type each is numbered
 * by constraint and function (`ConstraintRequirement`); on a computed type it is the trait as `any`
 * takes it, its witness chosen once an instantiation makes the type known (`ComputedRequirement`);
 * on a meet, as a union's member meets it (`MembersRequirement`). A meet is read as itself, not
 * through `askGuaranteed`: its requirement's origin is the meet, whose instance chooses the
 * witness.
 */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { traitAsAny } from '../../types/parts/substitution.ts';
import { knownTraitsOf } from '../../types/traits/conditions/known.ts';
import { constraintSubstitution, type Requirement } from '../../types/traits/constraints/index.ts';
import { requiredFunctionsOf } from '../../types/traits/trait-record.ts';
import type { ComputedType } from '../../types/type/computed-types.ts';
import {
  type AnyType,
  type MeetType,
  parameterType,
  type TraitBound,
  type Type,
} from '../../types/type/index.ts';

/**
 * Every function the constraints on `on` require: on a type parameter, on an `any` type, where
 * each is the function its value's own type meets it with (§8.3), or on a type computed from
 * types not known yet or a meet of one, each the function the type an instance makes it meets it
 * with.
 */
export function requirementsOn(
  checker: CheckerContext,
  on: TypeBinder | AnyType | ComputedType | MeetType,
): readonly Requirement[] {
  const type = on.kind === 'TypeBinder' ? parameterType(on) : on;
  return knownTraitsOf(checker, type).flatMap((constraint) => {
    if (on.kind !== 'TypeBinder' && on.kind !== 'any' && on.kind !== 'meet') {
      return requiredFunctionsOf(checker, constraint.trait).map((declaration, member) =>
        computedRequirement(constraint, on, { declaration, member }),
      );
    }
    if (on.kind === 'meet') {
      // A meet's instance may meet the trait only through its variance, as a union's member may,
      // so its call converts as theirs does (§8.2, §8.3).
      const substitution = constraintSubstitution(constraint, type);
      return requiredFunctionsOf(checker, constraint.trait).map((declaration, member) => ({
        declaration,
        substitution,
        origin: { kind: 'members', on, through: traitAsAny(constraint, type), member } as const,
      }));
    }
    return constraintRequirements(checker, on, constraint);
  });
}

/** The functions `constraint` requires of `on`, a type parameter or an `any` type it bounds. */
export function constraintRequirements(
  checker: Pick<CheckerContext, 'traitRecordOf'>,
  on: TypeBinder | AnyType,
  constraint: TraitBound,
): readonly Requirement[] {
  const type = on.kind === 'TypeBinder' ? parameterType(on) : on;
  const substitution = constraintSubstitution(constraint, type);
  return requiredFunctionsOf(checker, constraint.trait).map((declaration, member) => ({
    declaration,
    substitution,
    origin: { kind: 'constraint', on, constraint, member } as const,
  }));
}

/**
 * The `member`-th function of `constraint`'s trait, `declaration`, required on `on`, a type only an
 * instantiation decides (`awaitsInstantiation`): its witness is the one that type meets the trait
 * with, chosen then.
 */
export function computedRequirement(
  constraint: TraitBound,
  on: Type,
  { declaration, member }: { readonly declaration: FunctionDeclaration; readonly member: number },
): Requirement {
  return {
    declaration,
    substitution: constraintSubstitution(constraint, on),
    origin: { kind: 'computed', on, through: traitAsAny(constraint, on), member },
  };
}
