/**
 * Projections of checked declaration rows. Mapping a row retains its field order, origins, and
 * identity when the projection leaves its fields alone. Public constructor parts omit fields
 * behind a shared handle; a stored-value walk reads the shared anonymous struct explicitly.
 */
import type { Checker } from '../../../check.ts';
import type { AnonymousStructType, FieldMember, NominalType, Type } from '../index.ts';
import type { NominalParts } from '../type-rules.ts';
import { anonymousStructType } from './anonymous-structs.ts';

/** A checked field with its interpreted type, carrying its declaration through substitution. */
export function withFieldType(field: FieldMember, type: Type): FieldMember {
  return field.type === type ? field : { ...field, type };
}

/** The same variant or shared anonymous struct, with all of its fields projected together. */
export function mapRowFields<Row extends { readonly fields: readonly FieldMember[] }>(
  row: Row,
  map: (fields: readonly FieldMember[]) => readonly FieldMember[],
): Row {
  const fields = map(row.fields);
  return fields === row.fields ? row : { ...row, fields };
}

/** The public constructor parts used by the algebra, each variant retaining its own row. */
export function nominalPartsOf(
  reader: Pick<Checker, 'fieldsOf' | 'openSpreadOf' | 'variantsOf'>,
  type: NominalType,
): NominalParts {
  const types = (fields: readonly FieldMember[]) => fields.map((field) => field.type);
  switch (type.entity.declaration.kind) {
    case 'ExternStructDeclaration':
      return { kind: 'opaque' };
    case 'EnumDeclaration':
      return {
        kind: 'variants',
        variants: (reader.variantsOf(type) ?? []).map(({ name, fields }) => ({
          name,
          fields: types(fields),
        })),
      };
    default: {
      // A struct spreading a type not known yet holds its own fields and that type (§5.2).
      const open = reader.openSpreadOf(type);
      return {
        kind: 'fields',
        fields:
          open === undefined
            ? types(reader.fieldsOf(type) ?? [])
            : [...types(open.own), open.spread],
      };
    }
  }
}

/** Select fields of a nominal constructor before projecting its value's anonymous struct (§5.2). */
export type StructuralProjection = (
  found: Type,
  include?: (field: FieldMember) => boolean,
) => AnonymousStructType | undefined;

/** `nominal` taking an anonymous struct too, which is its own projection, `include` filtering it. */
export function structuralProjection(nominal: StructuralProjection): StructuralProjection {
  return (found, include) => {
    if (found.kind !== 'anonymous') {
      return nominal(found, include);
    }
    return include === undefined
      ? found
      : anonymousStructType(found.origin, found.fields.filter(include));
  };
}
