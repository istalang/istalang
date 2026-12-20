/**
 * Type nodes: what may follow `:` in a declaration, or sit between `<…>` (spec §4.1, §5.1).
 *
 * A NamedType is a possibly qualified name with type arguments: `Int`, `Self`, `Pair<A, B>`,
 * `time.Duration`. A path may go on past the type it names with the type's associated types,
 * `T.Data`, which the binder leaves to the checker as an expression's members are; after type
 * arguments or parentheses, `Field<Int>.Data` is a MemberType. Whether the name exists and what it
 * means is the checker's business. A literal type holds the literal as an expression writes it, a
 * negative integer included, so a literal reads alike wherever it stands. Each family of type nodes
 * has its own file beside this one: algebra, structs, constraints, type matches, and readings.
 */

import type { TypeBinder } from '../declarations/binders.ts';
import type { Literal } from '../expressions/literals/literals.ts';
import type { Unary } from '../expressions/operators/nodes.ts';
import type { FunctionQualifiers } from '../tokens/words/qualifiers.ts';
import type { Identifier, Invalid, Missing, NodeOf, QualifiedName } from '../tree/node.ts';
import type { DifferenceType, MeetType, UnionType } from './algebra.ts';
import type { AnyType } from './any-types.ts';
import type {
  ConditionGroup,
  ConditionNode,
  ConditionPartNode,
  FieldEntry,
  FieldsNode,
  OtherFields,
} from './conditions.ts';
import type { ConditionType } from './nested-positions.ts';
import type {
  ParameterWords,
  ReferenceType,
  SignatureTail,
  UsingClause,
  WordedType,
} from './signatures.ts';
import type { FieldDeclaration, MappedField } from './structs.ts';
import type { TypeCase, TypeMatch } from './type-matches.ts';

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
export interface FunctionType extends NodeOf<'FunctionType'>, SignatureTail {
  readonly qualifiers: FunctionQualifiers;
  readonly parameters: readonly (TypeNode | RestType)[];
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

/** `"draft"`, `42`, `-1`, `true`: the type whose one value the literal writes (§4.3). */
export interface LiteralType extends NodeOf<'LiteralType'> {
  readonly value: Literal | Unary;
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
 * `typeof(x)`, `typeof(m.x.f)` (§5.2): the declared type of the value a name gives, bare or through
 * a namespace, and of the fields read on it after. `typeof` is a word only before `(` in a type
 * (§2.2), so every other `typeof` stays a name.
 */
export interface TypeofType extends NodeOf<'TypeofType'> {
  readonly path: QualifiedName;
}

export type TypeNode =
  | NamedType
  | OptionalType
  | TupleType
  | ParenthesizedType
  | FunctionType
  | FieldsNode
  | ReferenceType
  | WordedType
  | AnyType
  | UnionType
  | MeetType
  | DifferenceType
  | LiteralType
  | MemberType
  | IndexedType
  | KeyofType
  | TypeofType
  | InferType
  | ConditionType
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
 * `infer T`, `infer T extends C` in a type `match` case's pattern (§4.6): a new type variable, bound to
 * the part of the subject standing there and visible in the case's type. `T` is a TypeBinder
 * node, so it is a type parameter like any other; `infer` is contextual (§2.2). Written anywhere
 * else it is a compile error.
 */
export interface InferType extends NodeOf<'InferType'> {
  readonly parameter: TypeBinder;
}

/** Nodes that occur only as parts of a type or a condition. */
export type TypePart =
  | TypeMatch
  | TypeCase
  | FieldDeclaration
  | MappedField
  | RestType
  | ParameterWords
  | UsingClause
  | ConditionNode
  | ConditionGroup
  | ConditionPartNode
  | FieldEntry
  | OtherFields;
