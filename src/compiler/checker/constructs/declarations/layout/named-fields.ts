/**
 * A struct's fields as its syntax places them, no field typed: their names in name order, the one
 * order a struct's layout follows (§5.2 "Field order"), and a field's position by its name. Fixed by
 * syntax, so they hold even while a field default is being checked (index.ts).
 */

import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { writtenFieldGroupOf } from '../../../../syntax/declarations/field-defaults.ts';
import type { DeclaredField } from '../../../../syntax/declarations/fields.ts';
import type { DeclaredStruct } from '../../../../syntax/declarations/structs.ts';
import type { LaidOutField } from '../../../surface/declared/checked-layout.ts';
import { inFieldOrder } from '../../../types/type/fields/field-order.ts';
import type { FieldMember } from '../../../types/type/index.ts';

/** A struct's field as written, and its position in declaration order. */
interface NamedField {
  readonly name: string;
  readonly field: DeclaredField;
  readonly declared: number;
}

const namedFields = new WeakMap<DeclaredStruct, readonly NamedField[]>();

/**
 * A struct's fields in name order, the one order its layout follows, fixed by syntax even while a
 * field default is being checked.
 */
export function namedFieldsOf(declaration: DeclaredStruct): readonly NamedField[] {
  return memo(namedFields, declaration, () =>
    inFieldOrder(
      writtenFieldGroupOf(declaration).fields.map((field, declared) => ({
        name: field.name.text,
        field,
        declared,
      })),
    ),
  );
}

const fieldNames = new WeakMap<DeclaredStruct, readonly string[]>();

/** A struct's field names in name order (`namedFieldsOf`). */
export function fieldNamesOfDeclaration(declaration: DeclaredStruct): readonly string[] {
  return memo(fieldNames, declaration, () => namedFieldsOf(declaration).map(({ name }) => name));
}

/** The member `name` names among `named`, in field order, made by `member`, and its position. */
export function positioned<Named extends { readonly name: string }>(
  named: readonly Named[],
  name: string,
  member: (found: Named) => FieldMember,
): LaidOutField | undefined {
  const index = named.findIndex((each) => each.name === name);
  const found = named[index];
  return found === undefined ? undefined : { member: member(found), index };
}
