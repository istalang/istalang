/**
 * Associated type nodes (§5.2, §17.2): required by a trait, given by a declaration, and the members
 * a declaration lists as written.
 */

import type { Annotatable } from '../items.ts';
import type { Identifier, Invalid, NodeOf } from '../tree/node.ts';
import type { FieldDeclaration } from '../types/structs.ts';
import type { TypeBinder } from './binders.ts';
import type { DeclaredField } from './fields.ts';
import type { FunctionDeclaration } from './functions.ts';
import type { DeclaredStruct, ExternStructDeclaration } from './structs.ts';
import type {
  AliasBody,
  EnumDeclaration,
  ShapeDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
  Variant,
} from './type-declarations.ts';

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
 * `type Key is Stringable & Encodable` in a trait (§8.2): a type meeting the trait declares an
 * associated type of that name, meeting its binder's condition. `type Mode in Persistence` bounds
 * it to one member of a union instead, as a member parameter is (§8.1).
 */
export interface RequiredAssociatedType extends NodeOf<'RequiredAssociatedType'>, Annotatable {
  readonly binder: TypeBinder;
}

/** What declares a type or a trait's member by name. */
type NameDeclaring =
  | AssociatedType
  | RequiredAssociatedType
  | DeclaredStruct
  | ExternStructDeclaration
  | EnumDeclaration
  | TraitDeclaration
  | ShapeDeclaration
  | TypeAliasDeclaration
  | TypeBinder
  | FunctionDeclaration
  | FieldDeclaration;

/** The name `node` declares: an associated type requirement's is its binder's. */
export function nameDeclaredBy(node: NameDeclaring): Identifier {
  return node.kind === 'RequiredAssociatedType' ? node.binder.name : node.name;
}

/** A declaration whose body may declare associated types (§5.2, §17.2). */
export type AssociatingDeclaration = DeclaredStruct | EnumDeclaration | ExternStructDeclaration;

/**
 * A struct's or an enum's members as written: its fields or variants and its associated types,
 * in source order, which only reading the text back (formatting, outlines) needs.
 */
export function membersAsWritten(
  declaration: AssociatingDeclaration,
): readonly (DeclaredField | Variant | AssociatedType | Invalid)[] {
  return [...listedMembers(declaration), ...declaration.associatedTypes].toSorted(
    (first, second) => first.span.from - second.span.from,
  );
}

/** A declaration's fields or variants, as listed. */
function listedMembers(
  declaration: AssociatingDeclaration,
): readonly (DeclaredField | Variant | Invalid)[] {
  switch (declaration.kind) {
    case 'EnumDeclaration':
      return declaration.variants;
    default:
      return declaration.fields;
  }
}
