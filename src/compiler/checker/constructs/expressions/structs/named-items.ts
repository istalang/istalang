/**
 * The struct named items give (§5.2): one field per item, of its name, typed by its value as a
 * fresh `struct{…}`'s items are (../literals/built-item.ts), in field order; a name given twice is
 * reported once and gives no second field. A `struct{…}` with nothing to take a type from is this
 * struct (structs.ts), and so is a spread `...S` not decided yet, the items no field of the struct
 * names giving `S` (literal-fields/spread-items.ts), as a named rest's arguments will (proposal 12,
 * R4n).
 */

import type { FieldInitializer } from '../../../../syntax/expressions/structs/index.ts';
import { itemValue } from '../../../../syntax/expressions/structs/index.ts';
import type { BodyContext } from '../../../contexts/body/body-context.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import type { FieldSource } from '../../../surface/body/checked-body.ts';
import { expectedField } from '../../../types/inference/anonymous-struct-expectations.ts';
import { inFieldOrder } from '../../../types/type/fields/field-order.ts';
import type { FieldExpectations, FieldMember } from '../../../types/type/index.ts';
import { builtItem } from '../literals/built-item.ts';

/** A field an item gives: its name, the field its value types, and where the value comes from. */
export interface NamedItem {
  readonly name: string;
  readonly field: FieldMember;
  readonly source: FieldSource & { readonly kind: 'value' };
}

/**
 * The fields `items` give, in field order, each typed as `guides` advise of a literal of `count`
 * items; `fits` is false where a name was given twice.
 */
export function namedItemsStruct(
  context: BodyContext,
  items: readonly FieldInitializer[],
  guides: FieldExpectations | undefined,
  count: number,
): { readonly items: readonly NamedItem[]; readonly fits: boolean } {
  const given: NamedItem[] = [];
  let fits = true;
  for (const item of items) {
    const name = item.name.text;
    const value = itemValue(item);
    const type = builtItem(context, value, expectedField(guides, name, count));
    if (given.some((each) => each.name === name)) {
      context.report(checkerDiagnostics.repeatedField(item.name.span, name));
      fits = false;
    } else {
      given.push({ name, field: { name, type }, source: { field: name, kind: 'value', value } });
    }
  }
  return { items: inFieldOrder(given), fits };
}
