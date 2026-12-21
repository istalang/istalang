/** Declared types as laid out for later phases: a struct's fields in order, an enum's variant members, and how a member meets a field a trait requires. */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { inFieldOrder } from '../../types/type/fields/field-order.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import type { Witness } from '../calls/resolved-call.ts';

/** A field of a struct type, as the type has it, and its position in the type's layout (§5.2). */
export interface LaidOutField {
  readonly member: FieldMember;
  readonly index: number;
}

/** A struct type whose spread isn't known yet (§5.2): its own fields, its spread, and its row. */
export interface OpenSpread {
  readonly own: readonly FieldMember[];
  readonly spread: Type;
  readonly row: Type;
}

/**
 * A variant of an enum type, its fields substituted for the type's arguments: laid out in name
 * order, as a struct's are (§5.2 "Field order"), so a value's field index is its name's rank; and
 * as declared, the order its constructor's parameters and a positional pattern take them. Built by
 * `variantMember` alone, so the two lists hold the same fields.
 */
export interface VariantMember {
  readonly name: string;
  readonly fields: readonly FieldMember[];
  readonly declared: readonly FieldMember[];
}

/** The variant `name` of the fields `declared`, in declaration order. */
export function variantMember(name: string, declared: readonly FieldMember[]): VariantMember {
  return { name, declared, fields: inFieldOrder(declared) };
}

/**
 * Where `variant`'s field `name` stands as declared: its constructor's parameter, a positional
 * pattern's argument, a constant step's position.
 */
export function declaredPositionOf(variant: Pick<VariantMember, 'declared'>, name: string): number {
  const at = variant.declared.findIndex((field) => field.name === name);
  return at < 0 ? unreachable(`A variant declares no field '${name}'.`) : at;
}

/** `variant` with each field mapped by `map`, which takes them as declared. */
export function mapVariantFields(
  variant: VariantMember,
  map: (declared: readonly FieldMember[]) => readonly FieldMember[],
): VariantMember {
  const declared = map(variant.declared);
  return declared === variant.declared ? variant : variantMember(variant.name, declared);
}

/**
 * How a member reads a field a trait requires: the witness it meets the getter requirement with,
 * a field it has or a getter's call, found when the read is written.
 */
export interface MetField {
  readonly witness: () => Witness;
}
