/**
 * Associated type nodes (§5.2, §17.2): required by a trait, given by a declaration, and the members
 * a declaration lists as written.
 */

import type { Annotatable } from '../items.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { TypeBinder } from './binders.ts';
import type { DeclaredField, FieldSpread } from './fields.ts';
import type { DeclaredStruct, ExternStructDeclaration } from './structs.ts';
import type { AliasBody, EnumDeclaration, Variant } from './type-declarations.ts';

/**
 * `type Data = T` in a struct's or an enum's body (§5.2): an alias its type's own type arguments
 * complete, read as `Field<Int>.Data`. The body's fields, variants and other associated types name
 * it bare. It stands among them in any order, but is a member list of its own, since it is neither
 * a field nor a variant.
 */
export interface AssociatedType extends NodeOf<'AssociatedType'>, Annotatable {
  readonly name: Identifier;
  readonly type: AliasBody;
}

/**
 * `type Key: Stringable & Encodable` in a trait (§8.2): a type meeting the trait declares an
 * associated type of that name, meeting its binder's condition. `type Mode in Persistence` bounds
 * it to one member of a union instead, as a member parameter is (§8.1).
 */
export interface RequiredAssociatedType extends NodeOf<'RequiredAssociatedType'>, Annotatable {
  readonly binder: TypeBinder;
}

/**
 * A declaration a nominal type comes from (a struct, shared or extern, or an enum): its body may
 * declare associated types (§5.2, §17.2), and its head an `implements` clause (§8.2).
 */
export type NominalDeclaration = DeclaredStruct | EnumDeclaration | ExternStructDeclaration;

/** The kinds of `NominalDeclaration`. */
// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const nominalKinds = {
  StructDeclaration: true,
  SharedStructDeclaration: true,
  EnumDeclaration: true,
  ExternStructDeclaration: true,
} satisfies Record<NominalDeclaration['kind'], true>;
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** Whether `node` is a `NominalDeclaration`. */
export function isNominalDeclaration(node: NodeOf<string>): node is NominalDeclaration {
  return Object.hasOwn(nominalKinds, node.kind);
}

/**
 * A struct's or an enum's members as written: its fields or variants, its spread and its associated
 * types, in source order, which only reading the text back (formatting, outlines) needs.
 */
export function membersAsWritten(
  declaration: NominalDeclaration,
): readonly (DeclaredField | FieldSpread | Variant | AssociatedType | Invalid)[] {
  return [...listedMembers(declaration), ...declaration.associatedTypes].toSorted(
    (first, second) => first.span.from - second.span.from,
  );
}

/** A declaration's fields or variants, and a struct's spread, as listed. */
function listedMembers(
  declaration: NominalDeclaration,
): readonly (DeclaredField | FieldSpread | Variant | Invalid)[] {
  switch (declaration.kind) {
    case 'EnumDeclaration':
      return declaration.variants;
    case 'ExternStructDeclaration':
      return declaration.fields;
    default:
      return declaration.spread === undefined
        ? declaration.fields
        : [...declaration.fields, declaration.spread];
  }
}
