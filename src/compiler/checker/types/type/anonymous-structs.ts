/**
 * The anonymous struct type (§5.2), built in one place: its fields in the one field order, each as
 * an anonymous struct holds it, its own (`structuralField`), keeping its source for navigation.
 */

import { inFieldOrder } from './fields/field-order.ts';
import type { AnonymousStructType, FieldMember } from './index.ts';

/**
 * `field` as an anonymous struct holds it: a field a nominal struct declares keeps where, as a
 * structural one, since an anonymous struct's fields are its own.
 */
export function structuralField(field: FieldMember): FieldMember {
  return field.declared?.kind === 'nominal'
    ? { ...field, declared: { ...field.declared, kind: 'structural' } }
    : field;
}

/**
 * A structural field keeps its source for navigation. Nominal visibility and defaults belong to the
 * declaration.
 */
export function anonymousStructType(
  origin: AnonymousStructType['origin'],
  fields: readonly FieldMember[],
): AnonymousStructType {
  return {
    kind: 'anonymous',
    origin,
    fields: inFieldOrder(fields).map(structuralField),
  };
}
