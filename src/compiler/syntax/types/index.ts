/**
 * Type nodes: what may follow `:` in a declaration, or sit between `<…>` (spec §4.1, §5.1).
 *
 * A NamedType is a possibly qualified name with type arguments: `Int`, `Self`, `Pair<A, B>`,
 * `time.Duration`. A path may go on past the type it names with the type's associated types,
 * `T.Data`, which the binder leaves to the checker as an expression's members are; after type
 * arguments or parentheses, `Field<Int>.Data` is a MemberType. Whether the name exists and what it
 * means is the checker's business, and so
 * is what a union written with nested or repeated members normalizes to: the tree keeps the
 * members as written. A literal type holds the literal as an expression writes it, a negative
 * integer included, so a literal reads alike wherever it stands. The
 * struct type keeps no record of whether `struct` was written before `{`, because the spec makes
 * the two spellings the same type and lets the formatter pick one (§5.2). The indented field block
 * under a struct field is sugar for the same type, and is a StructType too.
 */

import type { TypeParameter } from '../declarations/index.ts';
import type { Literal } from '../expressions/literals/literals.ts';
import type { Unary } from '../expressions/operators/nodes.ts';
import type { Annotatable } from '../items.ts';
import type { WildcardPattern } from '../patterns.ts';
import type { FunctionQualifiers } from '../tokens/modifiers.ts';
import type { Identifier, Invalid, Missing, NodeOf, QualifiedName } from '../tree/node.ts';

export interface NamedType extends NodeOf<'NamedType'> {
  readonly path: QualifiedName;
  readonly typeArguments: readonly TypeNode[];
}

/** `T?`, sugar for `Optional<T>`. */
interface OptionalType extends NodeOf<'OptionalType'> {
  readonly inner: TypeNode;
}

/** `(A, B)`, `(A,)`, and `()` for unit. */
interface TupleType extends NodeOf<'TupleType'> {
  readonly elements: readonly TypeNode[];
}

interface ParenthesizedType extends NodeOf<'ParenthesizedType'> {
  readonly inner: TypeNode;
}

/**
 * `fn(A) -> R` or `async fn(A)`, either maybe `sendable` or `inert` (§6.4); an absent return type
 * means unit.
 */
export interface FunctionType extends NodeOf<'FunctionType'> {
  readonly qualifiers: FunctionQualifiers;
  readonly parameters: readonly (TypeNode | RestType)[];
  readonly returnType: TypeNode | undefined;
}

/** `...A` among a function type's parameters: the rest, an array or a pack (§6.1, §8.1). */
export interface RestType extends NodeOf<'RestType'> {
  readonly type: TypeNode;
}

/**
 * How a type operator named by a word is written (§8.3, §5.2): call-like, `any(X)`, `keyof(S)`, the
 * canonical form, or bare, `any X`, `keyof S`, which `ista fmt` rewrites.
 */
export type OperatorForm = 'call' | 'bare';

/**
 * `any(X)`, `any(A & B)`, or bare `any A & B`: a value of any type conforming to the traits (§8.3).
 * A bare one keeps every `&`-joined name after it, traits or not, since only resolution tells
 * them apart: the grouping function (checker/types/written/) splits it at the first that isn't a
 * trait, so `any X & T` means `any(X) & T`, its `?` applying to the whole.
 */
export interface AnyType extends NodeOf<'AnyType'> {
  readonly form: OperatorForm;
  readonly traits: readonly TypeNode[];
}

/**
 * How many of each bare `any`'s names the `any` takes, the rest meeting it, where resolution
 * told: what the checker hands the formatter (compiler/compile).
 */
export type AnyGroupings = ReadonlyMap<AnyType, number>;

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
 * `[F in keyof(S)]: T`, an anonymous struct type's mapped entry (§5.2): a field of type `T` for each
 * String literal of the union that no named entry of the braces names. `F` is a member type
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

/** `A | B`: a value of one of its members, each as written; `|` binds loosest (§4.2). */
export interface UnionType extends NodeOf<'UnionType'> {
  readonly members: readonly TypeNode[];
}

/** `A & B`: the values of every part, each as written; `&` binds tighter than `|` (§4.2). */
export interface MeetType extends NodeOf<'MeetType'> {
  readonly parts: readonly TypeNode[];
}

/**
 * `A - P`: the values of `of` that aren't of `minus`; `-` binds tighter than `&` and groups to the
 * left, so `A - B - C` is `(A - B) - C` (§4.2).
 */
export interface DifferenceType extends NodeOf<'DifferenceType'> {
  readonly of: TypeNode;
  readonly minus: TypeNode;
}

/** `"draft"`, `42`, `-1`, `true`: the type whose one value the literal writes (§4.3). */
export interface LiteralType extends NodeOf<'LiteralType'> {
  readonly value: Literal | Unary;
}

/** `&T`, valid only as a parameter's type (§7.3). */
export interface ReferenceType extends NodeOf<'ReferenceType'> {
  readonly referent: TypeNode;
}

/**
 * `S[K]` (§5.2): the type of the field the key `K` names in `S`, or the union of those its keys
 * name. Binds as tightly as `?` and `.Name`.
 */
export interface IndexedType extends NodeOf<'IndexedType'> {
  readonly owner: TypeNode;
  readonly key: TypeNode;
}

/**
 * `keyof(S)`, or bare `keyof S` (§5.2): the union of `S`'s field names as String literal types.
 * `keyof` is reserved (§2.2); a bare one binds looser than `[K]`, `.Name` and `?`, tighter than
 * every type operator: `keyof S[K]` is `keyof(S[K])`.
 */
interface KeyofType extends NodeOf<'KeyofType'> {
  readonly form: OperatorForm;
  readonly owner: TypeNode;
}

/**
 * The levels type operators bind at, loosest first (§4.2): `|`, `&`, `-`, then the postfix `?`,
 * `.Name` and `[K]`. A bare `keyof` or `any` binds tighter than all but the postfix ones.
 */
export const typeLevels = ['union', 'meet', 'difference', 'postfix'] as const;

export type TypeLevel = (typeof typeLevels)[number];

/** `node` without the parentheses around it, which only group: `(A)` is `A`. */
export function unparenthesizedType(node: TypeNode): TypeNode {
  return node.kind === 'ParenthesizedType' ? unparenthesizedType(node.inner) : node;
}

export type TypeNode =
  | NamedType
  | OptionalType
  | TupleType
  | ParenthesizedType
  | FunctionType
  | StructType
  | ReferenceType
  | AnyType
  | UnionType
  | MeetType
  | DifferenceType
  | LiteralType
  | MemberType
  | IndexedType
  | KeyofType
  | InferType
  | Missing
  | Invalid;

/**
 * `Field<Int>.Data`, `(A).Data`: the associated type `name` of `owner` (§5.2), where the owner
 * isn't a plain path, which reaches its associated types as a NamedType's parts.
 */
interface MemberType extends NodeOf<'MemberType'> {
  readonly owner: TypeNode;
  readonly name: Identifier;
}

/**
 * `struct`, `struct { title: String, [_] is FormNode }`: a constraint on a struct's fields (§8.1),
 * met only by a struct type. It is a constraint, never a type, so it stands only where one does:
 * after `is`. Bare `struct` and `struct {}` are the same constraint, any struct.
 */
export interface StructConstraint extends NodeOf<'StructConstraint'> {
  readonly entries: readonly (FieldEntry | Invalid)[];
}

/** `[_]` in a struct constraint: every field the constraint's other entries don't name. */
interface OtherFields extends NodeOf<'OtherFields'> {}

/** What an entry of a struct constraint constrains: one named field, or the others. */
export type EntryField = Identifier | OtherFields;

/** `title: String`, `[_]: Int`: the field, or each other field, has exactly that type. */
interface FieldTypeEntry extends NodeOf<'FieldTypeEntry'> {
  readonly field: EntryField;
  readonly type: TypeNode;
}

/** `meta is struct { tag: String }`, `[_] is A & B`: the field, or each other one, meets each. */
interface FieldConstraintEntry extends NodeOf<'FieldConstraintEntry'> {
  readonly field: EntryField;
  readonly constraints: readonly ConstraintNode[];
}

/** An entry of a struct constraint. */
export type FieldEntry = FieldTypeEntry | FieldConstraintEntry;

/** What stands after `is` (§8.1): a trait, as a type names it, or a struct constraint. */
export type ConstraintNode = TypeNode | StructConstraint;

/**
 * `infer T`, `infer T is C` in a type `match` case's pattern (§4.6): a new type variable, bound to
 * the part of the subject standing there and visible in the case's type. `T` is a TypeParameter
 * node, so it is a type parameter like any other; `infer` is contextual (§2.2). Written anywhere else
 * it is a compile error.
 */
export interface InferType extends NodeOf<'InferType'> {
  readonly parameter: TypeParameter;
}

/**
 * `match D:` and its cases (§4.6): the whole body of a type alias or an associated type, the type
 * of its first case matching the subject. `match (A, B):` matches two at once, as a tuple.
 */
export interface TypeMatch extends NodeOf<'TypeMatch'> {
  readonly subject: TypeNode;
  readonly cases: readonly (TypeCase | Invalid)[];
}

/**
 * `case Field<infer T>: T`: what the subject must be, and the type the case gives. A pattern is a
 * type, which may hold `infer`, a struct constraint (`case struct { id: infer K }:`), or `_`.
 */
export interface TypeCase extends NodeOf<'TypeCase'> {
  readonly pattern: CasePattern;
  readonly type: TypeNode;
}

/** What a type `match` case matches: a type's form, a struct constraint, or any type (`_`). */
export type CasePattern = TypeNode | StructConstraint | WildcardPattern;

/** Nodes that occur only as parts of a type or a constraint. */
export type TypePart =
  | TypeMatch
  | TypeCase
  | FieldDeclaration
  | MappedField
  | RestType
  | StructConstraint
  | OtherFields
  | FieldTypeEntry
  | FieldConstraintEntry;

/** A node that writes a type, or a function type's rest: what a type position holds. */
type WrittenType = Exclude<TypeNode, Missing | Invalid> | RestType;

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const writtenTypeKinds = {
  NamedType: true,
  OptionalType: true,
  TupleType: true,
  ParenthesizedType: true,
  FunctionType: true,
  RestType: true,
  StructType: true,
  ReferenceType: true,
  AnyType: true,
  UnionType: true,
  MeetType: true,
  DifferenceType: true,
  LiteralType: true,
  MemberType: true,
  IndexedType: true,
  KeyofType: true,
  InferType: true,
} as const satisfies Record<WrittenType['kind'], true>;
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** Whether `node` writes a type, or a function type's rest; a missing or invalid one doesn't. */
export function isWrittenType(node: { readonly kind: string }): node is WrittenType {
  return Object.hasOwn(writtenTypeKinds, node.kind);
}

/** A named type's path as written, its names joined by `.`: `Self.Mode`. */
export function namedTypeText({ path }: Pick<NamedType, 'path'>): string {
  return path.map((name) => name.text).join('.');
}
