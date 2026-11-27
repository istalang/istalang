/**
 * Struct type nodes. `struct {…}` and `{…}` are one type (§5.2), so the node keeps no record of
 * which was written; the indented field block under a struct field is a StructType too.
 */

import type { TypeParameter } from '../declarations/type-parameters.ts';
import type { Annotatable } from '../items.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { TypeNode } from './index.ts';

/**
 * An anonymous struct: `{ sku: String, qty: Int }` or `struct { … }`. One entry may map a union of
 * keys to fields (`{ id: String, [F in keyof(S)]: S[F]? }`, §5.2), which makes it a mapped struct
 * type: still an anonymous struct type, its fields the named ones and one per key no named entry
 * names.
 */
export interface StructType extends NodeOf<'StructType'> {
  readonly fields: readonly (FieldDeclaration | MappedField | Invalid)[];
}

/**
 * `[F in keyof(S)]: T`, an anonymous struct type's mapped entry (§5.2): a field of type `T` for
 * each String literal of the union that no named entry of the braces names. `F` is a member type
 * parameter of that union (§8.1), visible in `T` alone, where it stands for one field's name.
 */
export interface MappedField extends NodeOf<'MappedField'>, Annotatable {
  readonly parameter: TypeParameter;
  readonly type: TypeNode;
}

/** `name: Type`: a field of an anonymous struct type or a trait, which has no default. */
export interface FieldDeclaration extends NodeOf<'FieldDeclaration'>, Annotatable {
  readonly name: Identifier;
  readonly type: TypeNode;
}
