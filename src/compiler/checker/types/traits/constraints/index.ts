/**
 * Constraints (§8.1, §8.2): the traits after `is` on a type parameter or after `any`, and their
 * requirements. What a constraint requires of a type's members is required-members.ts's.
 *
 * - A constraint names a trait, with its type arguments resolved and defaults filled, where `Self`
 *   stands for the constrained parameter: `T is Addable` is `Addable<T>`. After `any`, `Self` stays
 *   the trait's own, standing for each value's type: `any(Iterable<Int>)` is `Iterable<Int, Self>`.
 * - A requirement is one function of a constraint's trait, with the trait's parameters and its
 *   `Self` mapped for that constraint. Requirements are numbered by constraint and by the trait's
 *   order of functions (`RequirementOrigin`), which is how a call to one and the witness that
 *   satisfies it find each other per instantiation.
 * - What a type meets by what it is, its fields and requirements included, is
 *   ../conditions/known.ts's; a type match's struct constraints (§8.1) are resolved in
 *   ../../../constructs/declarations/bodies/struct-constraints.ts.
 */

import type { WellKnownDeclaration } from '../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { namesTrait } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import { isMissingName } from '../../../../syntax/tree/node.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { RequirementOrigin } from '../../../surface/calls/call-requirements.ts';
import { kindOfFunction } from '../../marks/function-kinds.ts';
import { type Substitution, substitutionFor } from '../../parts/substitution.ts';
import { plainSend } from '../../type/functions/function-qualifiers.ts';
import { functionType } from '../../type/functions/function-types.ts';
import type { FunctionType, OpenKey, TraitBound, Type } from '../../type/index.ts';
import { parameterType } from '../../type/index.ts';
import { namedPathOf } from '../../written/names/named-paths.ts';
import { noteChecks, typeArgumentsFor } from '../../written/type-arguments.ts';

/** The well-known trait `declaration` names, as a constraint with no type arguments. */
export function wellKnownConstraint(
  checker: CheckerContext,
  declaration: WellKnownDeclaration,
): TraitBound {
  const entity = checker.wellKnownEntity(declaration);
  if (!namesTrait(entity)) {
    unreachable(`The ${declaration.role} module declares no trait '${declaration.name}'.`);
  }
  return { trait: entity.declaration, arguments: [] };
}

/**
 * A function a constraint requires, and how its trait's parameters and `Self` map. A call on a
 * union through a trait nothing names its arguments for (union-traits.ts) leaves the trait's
 * parameters without a default `inferred`: unmapped, found from the call's arguments as the
 * function's own type parameters are (resolution/choosing/choice.ts), then closed
 * (applied-call.ts).
 */
export interface Requirement {
  readonly declaration: FunctionDeclaration;
  readonly origin: RequirementOrigin;
  readonly substitution: Substitution;
  readonly inferred?: readonly TypeBinder[] | undefined;
}

/**
 * The constraints after `any`, each trait's `Self` its own (§8.3), their type arguments resolved
 * by `argumentType`; undefined for one reported.
 */
export function resolveAnyConstraints(
  checker: CheckerContext,
  module: ModuleId,
  nodes: readonly TypeNode[],
  argumentType: (argument: TypeNode) => Type,
): readonly (TraitBound | undefined)[] {
  return nodes.map((node) =>
    resolveConstraint(checker, module, node, {
      keyword: 'any',
      selfOf: parameterType,
      argumentType,
    }),
  );
}

/**
 * Where a constraint is written: after which keyword, what its trait's `Self` stands for, and how
 * its written type arguments resolve there: as the checker resolves type nodes, unless a closing
 * body's resolution (types/written/resolve-type.ts) gives its own.
 */
export interface ConstraintSite {
  readonly keyword: 'is' | 'any';
  readonly selfOf: (trait: TraitDeclaration) => Type;
  readonly argumentType?: (argument: TypeNode) => Type;
}

/**
 * The trait `node` names, with its arguments for `Self`, each noted for its parameter's
 * bounds as a type's are (§8.1); undefined after a report. One in parentheses is refused, as a
 * list of them is, since parentheses group types and a trait is no type (§8.3).
 */
export function resolveConstraint(
  checker: CheckerContext,
  module: ModuleId,
  node: TypeNode,
  {
    keyword,
    selfOf,
    argumentType = (argument: TypeNode): Type => checker.resolveType(module, argument),
  }: ConstraintSite,
): TraitBound | undefined {
  if (node.kind !== 'NamedType') {
    checker.report(module, checkerDiagnostics.notTrait(node.span, keyword));
    return undefined;
  }
  // A name naming nothing, or cut short, was reported where it is written.
  const { entity, members } = namedPathOf(checker.bindings, module, node);
  if (entity === undefined || members.some(isMissingName)) {
    return undefined;
  }
  // An associated type read past a name (`Named.Tagged`) is a type, never a trait.
  if (members.length > 0 || !namesTrait(entity)) {
    checker.report(module, checkerDiagnostics.notTrait(node.span, keyword));
    return undefined;
  }
  const trait = entity.declaration;
  const self = selfOf(trait);
  const written = node.typeArguments.map(argumentType);
  const typeArguments = typeArgumentsFor(
    { checker, module },
    {
      at: node.span,
      declaration: trait,
      types: written,
      nodes: node.typeArguments,
      self,
    },
  );
  if (typeArguments === undefined) {
    return undefined;
  }
  const resolved = { trait, arguments: typeArguments };
  const substitution = constraintSubstitution(resolved, self);
  noteChecks(checker, module, { at: node.span, declaration: trait, substitution });
  return resolved;
}

/** The functions a trait requires, in its order. */
export function requiredFunctions(trait: TraitDeclaration): readonly FunctionDeclaration[] {
  return trait.members.filter((member) => member.kind === 'FunctionDeclaration');
}

/** How a constraint maps its trait's parameters, and `Self` to `constrained`. */
export function constraintSubstitution(constraint: TraitBound, constrained: Type): Substitution {
  return new Map<OpenKey, Type>([
    [constraint.trait, constrained],
    ...substitutionFor(constraint.trait.typeParameters, constraint.arguments),
  ]);
}

/**
 * `required`, a function a trait requires, as the function type a call through the trait makes, in
 * its own parameters and `Self` (§8.2): what it takes, its receiver first unless it is static, and
 * what its call gives, as a function named as a value has it (§6.4).
 */
export function requirementType(
  checker: Pick<CheckerContext, 'parametersOf' | 'resultOf' | 'kindOf'>,
  required: FunctionDeclaration,
): FunctionType {
  return functionType({
    send: plainSend,
    mark: kindOfFunction(checker, required),
    parameters: checker.parametersOf(required).map(({ type, reference }) => ({ type, reference })),
    result: checker.resultOf(required),
  });
}
