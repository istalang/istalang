/**
 * Types computed from others (§5.2, §8.1, §4.6), opaque until what they are built from is known:
 * an associated type, a field's type, a struct's keys, a mapped struct type and a type `match`'s
 * use, each reduced by the program's rules (../type-rules.ts) once an instantiation allows. The
 * recursive types, which are known, are ../recursive-types.ts's.
 */

import type { AssociatedType } from '../../../../syntax/declarations/associated-types.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
import type { FieldSpread } from '../../../../syntax/declarations/fields.ts';
import type { AliasDeclaration } from '../../../../syntax/declarations/type-declarations.ts';
import type { RestPattern } from '../../../../syntax/patterns/index.ts';
import type { FieldsNode } from '../../../../syntax/types/conditions.ts';
import {
  type FieldMember,
  isBareOpen,
  membersOf,
  type NominalEntity,
  type NominalType,
  type Type,
  type TypeParameterType,
  type VariableType,
  type WrittenThrough,
} from '../index.ts';

/**
 * `T.Data` (§5.2): the associated type `name` of `of`, a type not known yet, a type parameter or
 * another such type. Opaque (§8.1): equal only to itself, it meets what its trait requires of it
 * (`type Data: C`). An instantiation that makes `of` known reduces it to that type's own
 * associated type (TypeRules), so lowering never meets one.
 */
export interface AssociatedOfType extends WrittenThrough {
  readonly kind: 'associated';
  readonly of: Type;
  readonly name: string;
}

/** The associated type `name` a nominal type's own declaration declares (§5.2); else undefined. */
export function ownAssociatedType(owner: NominalType, name: string): AssociatedType | undefined {
  return owner.entity.declaration.associatedTypes.find((each) => each.name.text === name);
}

/**
 * `S["meta"]` (§8.1, §10.2): the type of the field `key` names in `of`, a struct type not known
 * yet, such as a type parameter with a struct constraint. Opaque until an instantiation makes `of`
 * known (TypeRules): equal only to itself, it meets what the constraint's entry for that field
 * requires. A known struct's is its field's type.
 */
export interface FieldOfType extends WrittenThrough {
  readonly kind: 'field';
  readonly of: Type;
  readonly key: Type;
}

/**
 * The keys of `of`, a struct type not known yet, every one of them (§5.2, §8.1): opaque until `of`
 * is known. Keys with some names left out are the difference `keyof(S) - "x"` (§4.2), one type
 * whether written or made by a rest, a field loop or a mapped entry (`opaqueKeysOf` reads both):
 * `keyof(S)` is the literals its constraints name beside this less those literals, so a written
 * key fits it as a union member does.
 */
export interface KeysType extends WrittenThrough {
  readonly kind: 'keys';
  readonly of: Type;
}

/**
 * The opaque keys `type` is, with the keys it leaves out: `keyof(S)` itself, or a difference of it
 * and String literals or key sets (§4.2, `keyof(S) - K`); undefined for any other type.
 */
export function opaqueKeysOf(
  type: Type,
): { readonly keys: KeysType; readonly minus: readonly Type[] } | undefined {
  if (type.kind === 'keys') {
    return { keys: type, minus: [] };
  }
  return type.kind === 'difference' && type.of.kind === 'keys'
    ? { keys: type.of, minus: membersOf(type.minus) }
    : undefined;
}

/**
 * A mapped struct type (§5.2) whose `keys` aren't all known yet: its `named` fields, in name order,
 * and a field of the type `value` for each key, `parameter` standing for that key in it. Once the
 * keys are String literals it is the anonymous struct of those fields (TypeRules), written at
 * `origin`; until then it is opaque, equal to another only up to the name of its parameter. A
 * struct pattern's rest is one, written at the rest: `{ [F in keyof(S) - …]: S[F] }` (§11.3).
 */
export interface MappedType extends WrittenThrough {
  readonly kind: 'mapped';
  readonly origin: FieldsNode | RestPattern | FieldSpread;
  readonly named: readonly FieldMember[];
  readonly parameter: TypeBinder | RestPattern | FieldSpread;
  readonly keys: Type;
  readonly value: Type;
}

/**
 * A use of an alias or associated type whose body is a type `match` (§4.6), not reduced: its
 * arguments hold types not known yet, and its first case that could match doesn't match whatever
 * they become. Opaque, equal only to the same alias with the same arguments; an instantiation
 * reduces it (TypeRules), so lowering never meets one.
 */
export interface MatchType extends WrittenThrough {
  readonly kind: 'match';
  readonly declaration: AliasDeclaration;
  readonly arguments: readonly Type[];
  /** The type declaring an associated type, whose use reads through it, `Bad<T>.Data` (§5.2). */
  readonly owner?: NominalEntity | undefined;
}

/** What a mapped struct type is built from (`MappedType`), reduced or not. */
export type MappedParts = Omit<MappedType, 'kind' | 'alias'>;

/**
 * What a mapped struct type is built from (TypeRules `mappedType`): its parts, and the struct types
 * its keys were the keys of before they were substituted (`keyof(S)`, `keyof(A) | keyof(B)`),
 * which declare a field the keys alone name once they reduce to literals. Derived from the keys as
 * they stood, by every builder (`keySourcesOf`), and never kept on the type: while it stays open
 * its keys still say them.
 */
export interface MappedConstruction extends MappedParts {
  readonly keySources: readonly Type[];
}

/** The struct types `keys` are the keys of, each `keyof(S)` among them. */
export function keySourcesOf(keys: Type): readonly Type[] {
  return membersOf(keys).flatMap((key) => {
    const opaque = opaqueKeysOf(key);
    return opaque === undefined ? [] : [opaque.keys.of];
  });
}

/** A type computed from others, opaque until they are known (§8.1): reduced by TypeRules. */
export type ComputedType = AssociatedOfType | FieldOfType | KeysType | MappedType | MatchType;

/** Whether `type` is computed from types not known yet, so only an instantiation reduces it. */
export function isComputed(type: Type): type is ComputedType {
  return (
    type.kind === 'associated' ||
    type.kind === 'field' ||
    type.kind === 'keys' ||
    type.kind === 'mapped' ||
    type.kind === 'match'
  );
}

/**
 * What decides the type `type` reduces to: a mapped type's keys, its value type only filling the
 * fields they give; any other computed type whole.
 */
export function formDecidedBy(type: ComputedType): Type {
  return type.kind === 'mapped' ? type.keys : type;
}

/**
 * Whether `type` is known only per instantiation: a type parameter, a call's variable for one, or
 * computed from one (§8.1).
 */
export function isOpaque(type: Type): type is TypeParameterType | VariableType | ComputedType {
  return isBareOpen(type) || isComputed(type);
}

/** Whether `declaration`'s body is a type `match`, whose uses reduce rather than unfold (§4.6). */
export function isMatchAlias(declaration: AliasDeclaration): boolean {
  return declaration.type.kind === 'TypeMatch';
}
