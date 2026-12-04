/**
 * Field nodes braces and traits hold beside entries (conditions.ts): a mapped entry, and a trait's
 * field; and a struct type's named entries read as fields.
 *
 * - A struct type's named entry is always `name: T`: the parser reports a shape's entry where a
 *   struct type's stands and leaves it out (grammar/parts/types/structs.ts), so the static form
 *   the shared `FieldEntry` node loses is restored in one place, `structTypeFieldOf`, which fails
 *   loudly on anything else.
 */

import type { TypeBinder } from '../declarations/binders.ts';
import type { Annotatable } from '../items.ts';
import type { Identifier, NodeOf } from '../tree/node.ts';
import { bareOperandOf, type FieldEntry, type FieldsNode } from './conditions.ts';
import type { TypeNode } from './index.ts';

/**
 * `[F in keyof(S)]: T`, an anonymous struct type's mapped entry (§5.2): a field of type `T` for
 * each String literal of the union that no named entry of the braces names. `F` is a member type
 * parameter of that union (§8.1), visible in `T` alone, where it stands for one field's name.
 */
export interface MappedField extends NodeOf<'MappedField'>, Annotatable {
  readonly parameter: TypeBinder;
  readonly type: TypeNode;
}

/** `name: Type`: a trait's field, which has no default. */
export interface FieldDeclaration extends NodeOf<'FieldDeclaration'>, Annotatable {
  readonly name: Identifier;
  readonly type: TypeNode;
}

/** A struct type's named entry, `name: T`, with its name and type read out. */
export interface StructTypeField {
  readonly entry: FieldEntry;
  readonly name: Identifier;
  readonly type: TypeNode;
}

/**
 * `entry`, of braces `fieldsKindOf` reads as a struct type, as the field it declares; undefined
 * for a shape's entry (`[_]`, or a relation written), which a struct type has none of and the
 * checker reports.
 */
export function structTypeFieldOf(entry: FieldEntry): StructTypeField | undefined {
  const type = bareOperandOf(entry.condition);
  return entry.field.kind === 'Identifier' && type !== undefined
    ? { entry, name: entry.field, type }
    : undefined;
}

/** The fields `fields`, a struct type, declares; its mapped entry and shape's entries aside. */
export function structTypeFieldsOf(fields: FieldsNode): readonly StructTypeField[] {
  return fields.entries.flatMap((entry) =>
    entry.kind === 'FieldEntry' ? (structTypeFieldOf(entry) ?? []) : [],
  );
}
