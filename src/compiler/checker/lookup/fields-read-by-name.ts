/**
 * The fields a module reads by name rather than through a declaration (proposal 22, Rule 1): every
 * shape's entries, written in braces or converted from a struct type by `extends` or `any`. A type
 * meets a shape through those names, so a tool renaming a field asks this, never the syntax: only
 * resolution tells that `extends Flat` names a struct type through an alias.
 *
 * An operand of `extends` or `any` is taken apart at `&` and `|` as the resolver takes it
 * (`extendsCondition`), each part converted by `structShapeOf`, the conversion's one home. A part
 * naming a trait or a shape, which most do, is passed over by its binding alone: asking any other's
 * type checks the item holding it, which a rename would otherwise pay for every item of the program.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import { nodesUnder } from '../../syntax/tree/traversal.ts';
import { fieldsKindOf } from '../../syntax/types/conditions.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import { unparenthesizedType } from '../../syntax/types/readings.ts';
import { structShapeOf } from '../constructs/declarations/conditions/shapes/struct-shapes.ts';
import type { CheckerContext } from '../contexts/context.ts';
import type { Type } from '../types/type/index.ts';
import { namedPathOf } from '../types/written/names/named-paths.ts';

/** The names `module` reads fields by; `typeOf` gives a written type node's type. */
export function fieldsReadByName(
  checker: CheckerContext,
  module: ModuleId,
  typeOf: (node: TypeNode) => Type | undefined,
): ReadonlySet<string> {
  const tree = checker.inputs.treeOf(module);
  const converted = (node: TypeNode): readonly string[] => {
    const inner = unparenthesizedType(node);
    if (inner.kind === 'MeetType') {
      return inner.parts.flatMap(converted);
    }
    if (inner.kind === 'UnionType') {
      return inner.members.flatMap(converted);
    }
    if (namesCondition(checker, module, inner)) {
      return [];
    }
    const type = typeOf(inner);
    const shape = type === undefined ? undefined : structShapeOf(checker, module, type);
    return typeof shape === 'object' ? shape.entries.map(({ field }) => field) : [];
  };
  return new Set(
    nodesUnder(tree, tree.root).flatMap((node) => {
      switch (node.kind) {
        case 'Fields':
          return fieldsKindOf(tree, node) === 'shape'
            ? node.entries.flatMap((entry) =>
                entry.kind === 'FieldEntry' && entry.field.kind === 'Identifier'
                  ? [entry.field.text]
                  : [],
              )
            : [];
        case 'ConditionPart':
          return node.relation === 'extends' ? converted(node.operand) : [];
        case 'AnyType':
          return node.operands.flatMap(converted);
        default:
          return [];
      }
    }),
  );
}

/** Whether `node` names a trait or a shape, a condition no conversion reads fields of. */
function namesCondition(checker: CheckerContext, module: ModuleId, node: TypeNode): boolean {
  if (node.kind !== 'NamedType') {
    return false;
  }
  const { entity, members } = namedPathOf(checker.bindings, module, node);
  const declared = entity?.kind === 'type' && members.length === 0 ? entity.declaration : undefined;
  return declared?.kind === 'TraitDeclaration' || declared?.kind === 'ShapeDeclaration';
}
