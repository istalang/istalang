/**
 * What a type parameter's or an associated type requirement's written condition resolves to, in the
 * module that declares it: its trait bounds, its struct constraints and its member union. Each is
 * read through the written-condition adapter (types/written/written-conditions.ts) until the
 * condition resolver takes its place.
 */

import type { ModuleId } from '../../../../program/module-ids.ts';
import type { RequiredAssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { TraitDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import { namesOneType } from '../../../types/fitting/member-arguments.ts';
import { resolveConstraint } from '../../../types/traits/constraints/index.ts';
import {
  resolveConstraintSet,
  resolveStructConstraint,
} from '../../../types/traits/struct-constraints.ts';
import type {
  StructConstraintModel,
  TypeBounds,
} from '../../../types/type/fields/struct-constraint-model.ts';
import { parameterType, type TraitBound, type Type } from '../../../types/type/index.ts';
import { errorType } from '../../../types/type/primitives.ts';
import {
  writtenBounds,
  writtenMemberOf,
  writtenShape,
} from '../../../types/written/written-conditions.ts';

/** No bounds: nothing written, or nothing to resolve them against. */
export const unbounded: TypeBounds = { traits: [], structs: [], memberOf: undefined };

/** What `requirement` bounds its associated type by, resolved in `module`, its trait's. */
export function resolveAssociatedBounds(
  checker: CheckerContext,
  module: ModuleId,
  requirement: RequiredAssociatedType,
): TypeBounds {
  const trait = traitRequiring(checker, module, requirement);
  if (trait === undefined) {
    return unbounded;
  }
  const { binder } = requirement;
  const self: Type = { kind: 'associated', of: parameterType(trait), name: binder.name.text };
  const written = writtenBounds(binder.condition);
  const bounds = resolveConstraintSet(checker, module, written, () => self);
  const memberOf = writtenMemberOf(binder);
  if (memberOf === undefined) {
    return { ...bounds, memberOf: undefined };
  }
  // Its members say its kind, and a union of no known members bounds nothing (`namesOneType`).
  const members = checker.resolveType(module, memberOf);
  return { ...bounds, memberOf: namesOneType(members, checker) ? errorType : members };
}

/** The trait of `module` requiring `requirement` among its members. */
function traitRequiring(
  checker: CheckerContext,
  module: ModuleId,
  requirement: RequiredAssociatedType,
): TraitDeclaration | undefined {
  return checker.inputs
    .itemsOf(module)
    .find(
      (item): item is TraitDeclaration =>
        item.kind === 'TraitDeclaration' && item.members.includes(requirement),
    );
}

/** The constraints on `parameter`, resolved in `module`, where it is declared. */
export function resolveConstraints(
  checker: CheckerContext,
  module: ModuleId,
  parameter: TypeBinder,
): readonly TraitBound[] {
  const self = parameterType(parameter);
  const tree = checker.inputs.treeOf(module);
  return writtenBounds(parameter.condition).flatMap((node) => {
    const constraint =
      writtenShape(tree, node) === undefined
        ? resolveConstraint(checker, module, node, { keyword: 'is', selfOf: () => self })
        : undefined;
    return constraint === undefined ? [] : [constraint];
  });
}

/** The struct constraints after `is` on `parameter`, resolved in `module`, where it is declared. */
export function resolveStructConstraints(
  checker: CheckerContext,
  module: ModuleId,
  parameter: TypeBinder,
): readonly StructConstraintModel[] {
  const tree = checker.inputs.treeOf(module);
  return writtenBounds(parameter.condition).flatMap((node) => {
    const shape = writtenShape(tree, node);
    return shape === undefined ? [] : [resolveStructConstraint(checker, module, shape)];
  });
}
