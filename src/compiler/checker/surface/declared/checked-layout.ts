/** Declared types as laid out for later phases: a struct's fields in order, an enum's variant members, and the fields a constraint is met by. */

import type { MemberConversion } from '../../check.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';
import type { ResolvedCall } from '../calls/resolved-call.ts';

/** A field of a struct type, as the type has it, and its position in the type's layout (§5.2). */
export interface LaidOutField {
  readonly member: FieldMember;
  readonly index: number;
}

/** A variant of an enum type, its fields substituted for the type's arguments. */
export interface VariantMember {
  readonly name: string;
  readonly fields: readonly FieldMember[];
}

/**
 * How a member reads a field a trait requires: the calls it meets the trait with, asked only where
 * it stores none of the field, and the types the read converts between, where they differ.
 */
export interface MetField {
  readonly witnesses: () => readonly ResolvedCall[] | undefined;
  readonly types: MemberConversion<Type> | undefined;
}
