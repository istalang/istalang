/**
 * The traits a shape converts to (proposal 22, Rule 1): each entry `x: U` the getter `fn get
 * x(self: Self) -> U`, one converted trait per field at `U` (types/type/traits/trait.ts). An entry
 * converts only where it gives one type, `within`, `in` or `exactly` a type and nothing more; one
 * asking traits or a shape of its field (`extends`) gives none, nor one naming the shape's `Self`,
 * the struct a value of the `any` type hides; `[_]` names no field to read. This is object safety
 * (§8.3) for a shape: what refuses it names the entry.
 */

import { distributedOf } from '../../../../types/conditions/reading/distributed.ts';
import { relationBoundOf } from '../../../../types/conditions/reading/guarantees.ts';
import { openKeysIn } from '../../../../types/parts/type-parts.ts';
import type { Condition, Shape } from '../../../../types/type/conditions/conditions.ts';
import type { TraitBound, Type } from '../../../../types/type/index.ts';
import { convertedTrait } from '../../../../types/type/traits/trait.ts';

/**
 * The traits a shape converts to, or why it converts to none: its `[_]`, an entry giving no one
 * type or one naming its `Self`, or no field at all.
 */
export type ShapeConversion =
  | { readonly kind: 'converted'; readonly traitBounds: readonly TraitBound[] }
  | { readonly kind: 'others' }
  | { readonly kind: 'entry'; readonly field: string; readonly namesSelf: boolean }
  | { readonly kind: 'empty' };

/** The trait bounds `shape` converts to, one per entry, or why it converts to none. */
export function shapeTraits(shape: Shape): ShapeConversion {
  if (shape.others !== undefined) {
    return { kind: 'others' };
  }
  if (shape.entries.length === 0) {
    return { kind: 'empty' };
  }
  const traitBounds: TraitBound[] = [];
  for (const { field, condition, declared } of shape.entries) {
    const given = givenType(condition);
    const namesSelf =
      given !== undefined && shape.self !== undefined && openKeysIn(given).includes(shape.self);
    if (given === undefined || namesSelf) {
      return { kind: 'entry', field, namesSelf };
    }
    traitBounds.push({ trait: convertedTrait(field), arguments: [given], declared });
  }
  return { kind: 'converted', traitBounds };
}

/**
 * The one type `condition` gives a value meeting it, its relations' bound (`relationBoundOf`); none
 * where it asks more, or has alternatives.
 */
function givenType(condition: Condition): Type | undefined {
  const [only, ...more] = distributedOf(condition);
  if (
    only === undefined ||
    more.length > 0 ||
    only.traits.length > 0 ||
    only.shape !== undefined ||
    only.variables.length > 0
  ) {
    return undefined;
  }
  return relationBoundOf(only);
}
