/** Declared types as laid out for later phases: a struct's fields in order, an enum's variant members, and how a member meets a field a trait requires. */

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

/** A variant of an enum type, its fields substituted for the type's arguments. */
export interface VariantMember {
  readonly name: string;
  readonly fields: readonly FieldMember[];
}

/**
 * How a member reads a field a trait requires: the witness it meets the getter requirement with,
 * a field it has or a getter's call, found when the read is written.
 */
export interface MetField {
  readonly witness: () => Witness;
}
