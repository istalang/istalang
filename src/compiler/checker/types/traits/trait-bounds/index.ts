/**
 * Trait bounds (§8.1, §8.2): the traits a type parameter's condition names or after `any`, and their
 * requirements, which a trait's record lists in one order (../trait-record.ts).
 *
 * - A trait bound names a trait, with its type arguments resolved and defaults filled, where `Self`
 *   stands for the constrained parameter: `T: Addable` is `Addable<T>`. After `any`, `Self` stays
 *   the trait's own, standing for each value's type: `any(Iterable<Int>)` is `Iterable<Int, Self>`.
 * - A requirement is one function of a trait bound's trait, with the trait's parameters and its
 *   `Self` mapped for that trait bound. Requirements are numbered by trait bound and by the trait's
 *   order of functions (`RequirementOrigin`), which is how a call to one and the witness that
 *   satisfies it find each other per instantiation.
 * - What a type meets by what it is, its fields and requirements included, is
 *   ../conditions/known.ts's.
 */

import type { WellKnownDeclaration } from '../../../../../foundation/language/well-known/index.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { namesTrait } from '../../../../binder/entities/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type { TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import type { RequirementOrigin } from '../../../surface/calls/call-requirements.ts';
import { markOfFunction } from '../../marks/function-marks.ts';
import type { Substitution } from '../../parts/substitution.ts';
import { substitutionFor } from '../../parts/substitution-building.ts';
import { sendType } from '../../type/functions/function-qualifiers.ts';
import { functionType } from '../../type/functions/function-types.ts';
import type { FunctionType, OpenKey, TraitBound, Type } from '../../type/index.ts';
import { parameterType } from '../../type/index.ts';
import { type Trait, traitParametersOf } from '../../type/traits/trait.ts';
import type { Operand } from '../../written/names/operand-kinds.ts';
import { noteChecks, typeArgumentsFor } from '../../written/type-arguments.ts';

/** The well-known trait `declaration` names, as a trait bound with no type arguments. */
export function wellKnownTraitBound(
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
 * A function a trait bound requires, and how its trait's parameters and `Self` map. A call on a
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
 * Where a trait bound is written: what its trait's `Self` stands for, and how its written type
 * arguments resolve there: as the checker resolves type nodes, unless a closing body's resolution
 * (types/written/resolve-type.ts) gives its own.
 */
export interface TraitBoundSite {
  readonly selfOf: (trait: Trait) => Type;
  readonly argumentType?: (argument: TypeNode) => Type;
}

/**
 * The trait `operand`, a name a condition's reader found naming one (`operandOf`), names, with its
 * arguments for `Self`, each noted for its parameter's bounds as a type's are (§8.1); undefined
 * after a report.
 */
export function resolveTraitBound(
  checker: CheckerContext,
  module: ModuleId,
  { declaration: trait, node }: Extract<Operand, { kind: 'trait' }>,
  {
    selfOf,
    argumentType = (argument: TypeNode): Type => checker.resolveType(module, argument),
  }: TraitBoundSite,
): TraitBound | undefined {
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
  const substitution = traitBoundSubstitution(resolved, self);
  noteChecks(checker, module, { at: node.span, declaration: trait, substitution });
  return resolved;
}

/** How a trait bound maps its trait's parameters, and `Self` to `constrained`. */
export function traitBoundSubstitution(traitBound: TraitBound, constrained: Type): Substitution {
  return new Map<OpenKey, Type>([
    [traitBound.trait, constrained],
    ...substitutionFor(traitParametersOf(traitBound.trait), traitBound.arguments),
  ]);
}

/** `trait` as its own `Self` meets it: with its own type parameters as its arguments. */
export function selfBoundOf(trait: Trait): TraitBound {
  return { trait, arguments: traitParametersOf(trait).map(parameterType) };
}

/**
 * `required`, a function a trait requires, as the function type a call through the trait makes, in
 * its own parameters and `Self` (§8.2): what it takes, its receiver first unless it is static, and
 * what its call gives, as a function named as a value has it (§6.4).
 */
export function requirementType(
  checker: Pick<
    CheckerContext,
    'parametersOf' | 'resultOf' | 'markOf' | 'wellKnownType' | 'typeRules'
  >,
  required: FunctionDeclaration,
): FunctionType {
  return functionType({
    send: sendType(checker.typeRules, 'plain'),
    mark: markOfFunction(checker, required),
    parameters: checker.parametersOf(required).map(({ type, passing }) => ({ type, passing })),
    result: checker.resultOf(required),
  });
}
