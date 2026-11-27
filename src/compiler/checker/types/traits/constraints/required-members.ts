/**
 * What a constraint requires of a type: fields and their types, associated types, the parts a bound
 * is judged by.
 */

import type { RequiredAssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { typeParametersOf } from '../../../../syntax/declarations/type-parameters.ts';
import type { FieldDeclaration } from '../../../../syntax/types/structs.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { substitute } from '../../parts/substitution.ts';
import type { AssociatedBounds } from '../../type/fields/struct-constraint-model.ts';
import type { Constraint, FunctionType, Type } from '../../type/index.ts';
import { constraintSubstitution, requiredFunctions, requirementType } from './index.ts';

/** The fields a trait requires (§8.2). */
export function requiredFields(trait: TraitDeclaration): readonly FieldDeclaration[] {
  return trait.members.filter((member) => member.kind === 'FieldDeclaration');
}

/**
 * What a trait's requirements hold (§8.2), in its own parameters and `Self`: each required
 * function, as the function type a call through the trait makes with the bounds of its own type
 * parameters, each required field's type, and each required associated type's bounds. The one list
 * of a trait's parts its readers walk.
 */
export interface RequirementParts {
  readonly functions: readonly {
    readonly type: FunctionType;
    readonly ownBounds: readonly AssociatedBounds[];
  }[];
  readonly fields: readonly Type[];
  readonly associated: readonly AssociatedBounds[];
}

/**
 * What `trait`'s requirements are, in its own parameters and `Self`: each required function's type,
 * as a call through the trait makes it, beside its declaration, each required field's type, and
 * each required associated type's bounds. The one list variance and `RequirementParts` walk.
 */
export function requiredTypes(
  checker: Pick<
    CheckerContext,
    'associatedBoundsOf' | 'kindOf' | 'moduleOf' | 'parametersOf' | 'resolveType' | 'resultOf'
  >,
  trait: TraitDeclaration,
): {
  readonly functions: readonly {
    readonly declaration: FunctionDeclaration;
    readonly type: FunctionType;
  }[];
  readonly fields: readonly Type[];
  readonly associated: readonly AssociatedBounds[];
} {
  return {
    functions: requiredFunctions(trait).map((declaration) => ({
      declaration,
      type: requirementType(checker, declaration),
    })),
    fields: requiredFields(trait).map((field) => declaredFieldType(checker, trait, field)),
    associated: requiredAssociatedTypes(trait).map((each) => checker.associatedBoundsOf(each)),
  };
}

/** What `trait`'s requirements hold (`RequirementParts`). */
export function requirementParts(
  checker: Pick<
    CheckerContext,
    | 'associatedBoundsOf'
    | 'constraintsOf'
    | 'kindOf'
    | 'memberUnionOf'
    | 'moduleOf'
    | 'parametersOf'
    | 'resolveType'
    | 'resultOf'
    | 'structConstraintsOf'
  >,
  trait: TraitDeclaration,
): RequirementParts {
  const { functions, fields, associated } = requiredTypes(checker, trait);
  return {
    functions: functions.map(({ declaration, type }) => ({
      type,
      ownBounds: typeParametersOf(declaration.typeParameters).map((own) => ({
        traits: checker.constraintsOf(own),
        structs: checker.structConstraintsOf(own),
        memberOf: checker.memberUnionOf(own),
      })),
    })),
    fields,
    associated,
  };
}

/** The associated types a trait requires (§8.2). */
export function requiredAssociatedTypes(
  trait: TraitDeclaration,
): readonly RequiredAssociatedType[] {
  return trait.members.filter((member) => member.kind === 'RequiredAssociatedType');
}

/** The type `trait` declares its required `field` to have, in its own parameters and `Self`. */
export function declaredFieldType(
  checker: Pick<CheckerContext, 'resolveType' | 'moduleOf'>,
  trait: TraitDeclaration,
  field: FieldDeclaration,
): Type {
  return checker.resolveType(checker.moduleOf(trait), field.type);
}

/** The type `constraint` requires its trait's `field` to have, for the type `constrained`. */
export function requiredFieldType(
  checker: CheckerContext,
  constraint: Constraint,
  field: FieldDeclaration,
  constrained: Type,
): Type {
  return substitute(
    declaredFieldType(checker, constraint.trait, field),
    constraintSubstitution(constraint, constrained),
    checker.typeRules,
  );
}
