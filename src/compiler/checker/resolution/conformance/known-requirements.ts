/**
 * The functions the constraints a type is known by require (§8.1, §8.3;
 * ../../types/traits/known-constraints.ts). On a type parameter or an `any` type each is numbered
 * by constraint and function (`ConstraintRequirement`); on a computed type it is the trait as `any`
 * takes it, its witness chosen once an instantiation makes the type known (`ComputedRequirement`);
 * on a meet, as a union's member meets it (`MembersRequirement`). A meet is read as itself, not
 * through `askGuaranteed`: its requirement's origin is the meet, whose instance chooses the
 * witness.
 */

import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { TypeParameter } from '../../../syntax/declarations/type-parameters.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { traitAsAny } from '../../types/parts/substitution.ts';
import {
  constraintSubstitution,
  type Requirement,
  requiredFunctions,
} from '../../types/traits/constraints/index.ts';
import { knownConstraints } from '../../types/traits/known-constraints.ts';
import type { ComputedType } from '../../types/type/computed-types.ts';
import {
  type AnyType,
  type Constraint,
  type MeetType,
  parameterType,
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
  on: TypeParameter | AnyType | ComputedType | MeetType,
): readonly Requirement[] {
  const type = on.kind === 'TypeParameter' ? parameterType(on) : on;
  return knownConstraints(checker, type).flatMap((constraint) => {
    if (on.kind !== 'TypeParameter' && on.kind !== 'any' && on.kind !== 'meet') {
      return requiredFunctions(constraint.trait).map((declaration, member) =>
        computedRequirement(constraint, on, { declaration, member }),
      );
    }
    if (on.kind === 'meet') {
      // A meet's instance may meet the trait only through its variance, as a union's member may,
      // so its call converts as theirs does (§8.2, §8.3).
      const substitution = constraintSubstitution(constraint, type);
      return requiredFunctions(constraint.trait).map((declaration, member) => ({
        declaration,
        substitution,
        origin: { kind: 'members', on, through: traitAsAny(constraint, type), member } as const,
      }));
    }
    return constraintRequirements(on, constraint);
  });
}

/** The functions `constraint` requires of `on`, a type parameter or an `any` type it bounds. */
export function constraintRequirements(
  on: TypeParameter | AnyType,
  constraint: Constraint,
): readonly Requirement[] {
  const type = on.kind === 'TypeParameter' ? parameterType(on) : on;
  const substitution = constraintSubstitution(constraint, type);
  return requiredFunctions(constraint.trait).map((declaration, member) => ({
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
  constraint: Constraint,
  on: Type,
  { declaration, member }: { readonly declaration: FunctionDeclaration; readonly member: number },
): Requirement {
  return {
    declaration,
    substitution: constraintSubstitution(constraint, on),
    origin: { kind: 'computed', on, through: traitAsAny(constraint, on), member },
  };
}
