/**
 * What an `infer` variable carries from where it stands (§4.6): a case's pattern is a type, so the
 * part it binds is a type argument some declaration constrains, and it meets those constraints in
 * any type the case matches. `Field<infer T>`, with `struct Field<T is Encodable>`, gives `T` the
 * constraint `Encodable` in the case's type, beside any written `infer T is C`.
 *
 * - The places are read from the pattern as written, never from the type match it is part of:
 *   the match's own derivation asks for these constraints, so reading it would ask for itself.
 * - Each named type written with the variable as an argument, its `infer` or a later bare use,
 *   gives its declaration's parameter constraints, substituted for the arguments written beside
 *   it. A nominal type, an alias, an `any` constraint's trait and a struct case's entries are all
 *   written as named types, so one walk finds them.
 * - An alias's body adds nothing: it is checked against the alias's own constraints (5101), so
 *   they entail what the body would imply.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import {
  isGenericDeclaration,
  type TypeParameter,
  typeParametersOf,
} from '../../../../syntax/declarations/type-parameters.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../syntax/tree/index.ts';
import { nodesUnder, parentOf } from '../../../../syntax/tree/traversal.ts';
import type { NamedType, TypeNode } from '../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { substituteStructConstraint } from '../../../types/parts/struct-constraint.ts';
import { substituteConstraint, substitutionFor } from '../../../types/parts/substitution.ts';
import type { ConstraintSet } from '../../../types/type/fields/struct-constraint-model.ts';
import { parameterType } from '../../../types/type/index.ts';
import { namedPathOf } from '../../../types/written/names/named-paths.ts';

/** The constraints `parameter`, an `infer` variable, carries from where it stands; else none. */
export function impliedConstraints(
  checker: CheckerContext,
  module: ModuleId,
  parameter: TypeParameter,
): ConstraintSet {
  const tree = checker.inputs.treeOf(module);
  const pattern = casePatternOf(tree, parameter);
  const each = (pattern === undefined ? [] : nodesUnder(tree, pattern)).map((node) =>
    node.kind === 'NamedType' ? constraintsAt(checker, module, node, parameter) : nothing,
  );
  return {
    traits: each.flatMap(({ traits }) => traits),
    structs: each.flatMap(({ structs }) => structs),
  };
}

const nothing: ConstraintSet = { traits: [], structs: [] };

/** What `node` constrains `parameter` to where it is written as one of `node`'s arguments. */
function constraintsAt(
  checker: CheckerContext,
  module: ModuleId,
  node: NamedType,
  parameter: TypeParameter,
): ConstraintSet {
  const stands = (argument: TypeNode | undefined) =>
    standsFor(checker, module, argument, parameter);
  const declaration = node.typeArguments.some(stands)
    ? constrainedBy(checker, module, node)
    : undefined;
  if (declaration === undefined) {
    return nothing;
  }
  const written = node.typeArguments.map((argument) =>
    stands(argument) ? parameterType(parameter) : checker.resolveType(module, argument),
  );
  const substitution = substitutionFor(declaration.typeParameters, written);
  const rules = checker.typeRules;
  const standing = typeParametersOf(declaration.typeParameters).filter((_, index) =>
    stands(node.typeArguments[index]),
  );
  return {
    traits: standing.flatMap((declared) =>
      checker
        .constraintsOf(declared)
        .map((constraint) => substituteConstraint(constraint, substitution, rules)),
    ),
    structs: standing.flatMap((declared) =>
      checker
        .structConstraintsOf(declared)
        .map((struct) => substituteStructConstraint(struct, substitution, rules)),
    ),
  };
}

/** The pattern of the case whose pattern declares `parameter`; undefined elsewhere. */
function casePatternOf(tree: SyntaxTree, parameter: TypeParameter): SyntaxNode | undefined {
  if (parentOf(tree, parameter)?.kind !== 'InferType') {
    return;
  }
  let node: SyntaxNode | undefined = parameter;
  while (node !== undefined && node.kind !== 'TypeCase') {
    node = parentOf(tree, node);
  }
  return node?.kind === 'TypeCase' ? node.pattern : undefined;
}

/** The generic type, alias or trait `node` names, whose parameters constrain its arguments. */
function constrainedBy(checker: CheckerContext, module: ModuleId, node: NamedType) {
  const { entity, members } = namedPathOf(checker.bindings, module, node);
  const declaration = members.length === 0 && entity?.kind === 'type' ? entity.declaration : null;
  return declaration !== null && isGenericDeclaration(declaration) ? declaration : undefined;
}

/** Whether the written argument `node` is `variable`: its `infer`, or a later bare use of it. */
function standsFor(
  checker: CheckerContext,
  module: ModuleId,
  node: TypeNode | undefined,
  variable: TypeParameter,
): boolean {
  if (node?.kind === 'InferType') {
    return node.parameter === variable;
  }
  if (node?.kind !== 'NamedType' || node.typeArguments.length > 0) {
    return false;
  }
  const { entity, members } = namedPathOf(checker.bindings, module, node);
  return members.length === 0 && entity?.kind === 'type' && entity.declaration === variable;
}
