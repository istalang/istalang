/**
 * What an `infer` variable carries from where it stands (§4.6): a case's pattern is a type, so the
 * part it binds is a type argument some declaration constrains, and it meets those constraints in
 * any type the case matches. `Field<infer T>`, with `struct Field<T: Encodable>`, gives `T` the
 * constraint `Encodable` in the case's type, beside any written `infer T extends C`; `Future<infer T,
 * infer K>` makes `K` one member of `Persistence`, as `K in Persistence` would.
 *
 * - The places are read from the pattern as written, never from the type match it is part of:
 *   the match's own derivation asks for these constraints, so reading it would ask for itself.
 * - Each named type written with the variable as an argument, its `infer` or a later bare use,
 *   gives its declaration's parameter constraints and member union, substituted for the arguments
 *   written beside it. A nominal type, an alias, an `any` constraint's trait and a struct case's
 *   entries are all written as named types, so one walk finds them.
 * - Standing at several member parameters, it is one member of all their unions, as conditions
 *   joined meet their unions (types/conditions/condition/index.ts).
 * - An alias's body adds nothing: it is checked against the alias's own constraints (5101), so
 *   they entail what the body would imply.
 */

import type { ModuleId } from '../../../../../program/module-ids.ts';
import type { TypeBinder } from '../../../../../syntax/declarations/binders.ts';
import {
  isGenericDeclaration,
  typeParametersOf,
} from '../../../../../syntax/declarations/binders.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../../syntax/tree/index.ts';
import { nodesUnder, parentOf } from '../../../../../syntax/tree/traversal.ts';
import type { NamedType, TypeNode } from '../../../../../syntax/types/index.ts';
import type { CheckerContext } from '../../../../contexts/context.ts';
import {
  conditionOf,
  substituteCondition,
  unconstrained,
} from '../../../../types/conditions/condition/index.ts';
import { substitutionFor } from '../../../../types/parts/substitution.ts';
import { declaredCondition } from '../../../../types/traits/conditions/known.ts';
import type { Condition, ConditionStage } from '../../../../types/type/conditions/conditions.ts';
import { parameterType } from '../../../../types/type/index.ts';
import { namedPathOf, namesBare } from '../../../../types/written/names/named-paths.ts';

/** What `parameter`, an `infer` variable, carries from where it stands; else nothing. */
export function impliedCondition(
  checker: CheckerContext,
  module: ModuleId,
  parameter: TypeBinder,
  stage: ConditionStage,
): Condition {
  const tree = checker.inputs.treeOf(module);
  const pattern = casePatternOf(tree, parameter);
  if (pattern === undefined) {
    return unconstrained;
  }
  return conditionOf(
    nodesUnder(tree, pattern).flatMap((node) =>
      node.kind === 'NamedType'
        ? [
            {
              kind: 'condition' as const,
              condition: conditionAt({ checker, module, parameter, stage }, node),
            },
          ]
        : [],
    ),
    checker.typeRules,
  );
}

/** Where an `infer` variable stands, and the stage of the conditions there it reads. */
interface Standing {
  readonly checker: CheckerContext;
  readonly module: ModuleId;
  readonly parameter: TypeBinder;
  readonly stage: ConditionStage;
}

/**
 * What `node` asks of `parameter` where it is written as one of `node`'s arguments: the condition
 * of each of its declaration's parameters it stands at, substituted for the arguments written.
 */
function conditionAt({ checker, module, parameter, stage }: Standing, node: NamedType): Condition {
  const stands = (argument: TypeNode | undefined) =>
    standsFor(checker, module, argument, parameter);
  const declaration = node.typeArguments.some(stands)
    ? constrainedBy(checker, module, node)
    : undefined;
  if (declaration === undefined) {
    return unconstrained;
  }
  const written = node.typeArguments.map((argument) =>
    stands(argument) ? parameterType(parameter) : checker.resolveType(module, argument),
  );
  const substitution = substitutionFor(declaration.typeParameters, written);
  const rules = checker.typeRules;
  const standing = typeParametersOf(declaration.typeParameters).filter((_, index) =>
    stands(node.typeArguments[index]),
  );
  return conditionOf(
    standing.map((declared) => ({
      kind: 'condition' as const,
      condition: substituteCondition(
        declaredCondition(checker, declared, stage),
        substitution,
        rules,
      ),
    })),
    rules,
  );
}

/** The pattern of the case whose pattern declares `parameter`; undefined elsewhere. */
function casePatternOf(tree: SyntaxTree, parameter: TypeBinder): SyntaxNode | undefined {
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
  variable: TypeBinder,
): boolean {
  return node?.kind === 'InferType'
    ? node.parameter === variable
    : node !== undefined && namesBare(checker.bindings, module, node, variable);
}
