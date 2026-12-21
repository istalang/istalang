/**
 * Where a field's annotations stand (§5.5): the struct, variant or trait declaring it, found among
 * its module's items, with the type it is declared with there.
 */

import type { ModuleId } from '../../../program/module-ids.ts';
import type { DeclaringField } from '../../../syntax/declarations/fields.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import type { Invalid, NodeOf } from '../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { declaredFieldOf, type FieldOwner } from '../../types/written/keys/declared-fields.ts';
import type { Placed } from './placements.ts';

/**
 * Where the field `node` of `module` stands: in a struct, a variant or a trait, with the type it
 * is declared with there; undefined in an anonymous struct, whose field takes no annotation, as
 * resolving its type reported (§5.5). Its owner is found among the module's items, which checking
 * reads, not by walking its tree, and its type is read here, in the entry of its annotations, so
 * the entry depends on both.
 */
export function fieldPlaceOf(
  checker: CheckerContext,
  module: ModuleId,
  node: NodeOf<string>,
): Placed | undefined {
  const owner = checker.inputs.itemsOf(module).find((item) => declaresField(item, node));
  if (owner === undefined) {
    return undefined;
  }
  const field = declaredFieldOf(checker, module, owner, node as DeclaringField);
  return field && { kind: 'field', field };
}

/**
 * Whether `item` declares the field `node`: a struct's own, one of its variants', or a trait's;
 * an anonymous struct's fields are no item's.
 */
function declaresField(
  item: Declaration | Invalid,
  node: NodeOf<string>,
): item is Extract<FieldOwner, Declaration> {
  switch (item.kind) {
    case 'StructDeclaration':
    case 'SharedStructDeclaration':
      return item.fields.some((field) => field === node);
    case 'EnumDeclaration':
      return item.variants.some(
        (variant) => variant.kind === 'Variant' && variant.fields.some((field) => field === node),
      );
    case 'TraitDeclaration':
      return item.members.some((member) => member === node);
    default:
      return false;
  }
}
