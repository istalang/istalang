/**
 * The names a module reads by name rather than through a declaration (§8.2, proposal 22 Rule 1):
 * what each trait requires, and every shape's entries, written in braces or converted from a struct
 * type by `extends` or `any`. A type meets a trait or a shape through those names, so a tool
 * renaming a member asks this, never the syntax: only resolution tells that `extends Flat` names a
 * struct type through an alias.
 *
 * An operand of `extends` or `any` is taken apart at `&` and `|` (`operandsJoinedIn`), each part
 * converted by `structShapeOf`, the conversion's one home. A part naming a trait or a shape, which
 * most do, is passed over by its binding alone: asking any other's type checks the item holding
 * it, which a rename would otherwise pay for every item of the program.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import { nameDeclaredBy } from '../../syntax/declarations/index.ts';
import { nodesUnder } from '../../syntax/tree/traversal.ts';
import { fieldsKindOf } from '../../syntax/types/conditions.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import { structShapeOf } from '../constructs/declarations/conditions/shapes/struct-shapes.ts';
import type { CheckerContext } from '../contexts/context.ts';
import type { Type } from '../types/type/index.ts';
import { namesCondition } from '../types/written/names/nested-conditions.ts';
import { boundJoins, operandsJoinedIn } from '../types/written/names/operand-kinds.ts';
import { writtenInOf } from '../types/written/names/written-in.ts';

/** The names `module` reads by name; `typeOf` gives a written type node's type. */
export function namesReadByName(
  checker: CheckerContext,
  module: ModuleId,
  typeOf: (node: TypeNode) => Type | undefined,
): ReadonlySet<string> {
  const written = writtenInOf(checker, module);
  const converted = (node: TypeNode): readonly string[] =>
    operandsJoinedIn(node, boundJoins).flatMap((part) => {
      const type = namesCondition(written, part) ? undefined : typeOf(part);
      const shape = type === undefined ? undefined : structShapeOf(checker, module, type);
      return typeof shape === 'object' ? shape.entries.map(({ field }) => field) : [];
    });
  return new Set(
    nodesUnder(written.tree, written.tree.root).flatMap((node) => {
      switch (node.kind) {
        case 'TraitDeclaration':
          return node.members.flatMap((member) =>
            member.kind === 'Invalid' ? [] : [nameDeclaredBy(member).text],
          );
        case 'Fields':
          return fieldsKindOf(written.tree, node) === 'shape'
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
