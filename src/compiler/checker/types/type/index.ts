/**
 * The checker's model of types (§4.1): what every expression, variable and signature has.
 *
 * - Types are plain immutable values compared by structure, except nominal types, which compare by
 *   the identity of the binder's entity for their declaration (§5.2: two declarations are two
 *   types even with identical fields). Entities live as long as their tree, so a type stays valid
 *   across Program snapshots that keep the declaring module.
 * - A nominal type carries its type arguments; field and variant types are derived on demand by
 *   substituting them (the checker's `fieldsOf` and `variantsOf`), never stored per instantiation.
 * - An anonymous struct (§5.2) is its field names and their types, wherever and in whatever order
 *   it is written, so two with the same fields are one type. It carries its fields, since it has no
 *   declaration to derive them from, always in name order (`anonymousStructType`), the one order
 *   every struct lays its fields out in (`inFieldOrder`). Where it was written (`origin`) is only
 *   its spelling, for tools to locate it: the value behind a shared struct (§5.4) is the anonymous
 *   struct of the shared struct's fields, written at its declaration.
 * - A literal type (§4.3) is the one value of a `String`, `Int` or `Bool` literal: `"draft"`, `-1`,
 *   `true`. Its base is derived from its value, never stored beside it.
 * - `A | B` (§4.2) is a value of one of its members, a set: the algebra's `unionOf`
 *   (../algebra/index.ts) normalizes it, so no value sits in two members and no union holds
 *   another. `A & B` is a value of every part, and `A - P` a value of `A` that isn't one of `P`
 *   (proposal 21, Rule 6): only the algebra's constructors build them (../algebra/index.ts), and
 *   only where they can't reduce, so a meet of concrete types is never one. Its members keep the
 *   order they were first written in, which only its text reads; identity sorts them
 *   (identity/type-keys/index.ts). `T?` is `T | None`, `None` being the primitive whose one value
 *   is `none`.
 * - `error` stands for a type a diagnostic has already explained. It is compatible with everything,
 *   so one mistake is reported once instead of at every use that follows.
 * - `Never` (§4.1) is the type of expressions that don't produce a value, and fits wherever any
 *   type is expected. No value of it exists, so an operation on one never runs and reports nothing
 *   (constructs/expressions/stopped-operations.ts).
 * - A type parameter is keyed by its declaration. A trait's `Self` is the trait's own implicit
 *   parameter, keyed by the trait declaration, so substituting the constrained type for it is the
 *   same operation as for any other parameter.
 * - `any(A & B)` (§8.3) is a value of any type meeting each of its trait bounds, a set: their order
 *   and the way they were written don't make two types. A trait bound's arguments may name its
 *   trait's `Self` (`any(Iterable<Int>)` is `Iterable<Int, Self>`), which stands for each value's
 *   own type. The `any` type binds it, so substituting from outside never replaces it, and no type
 *   mentioning it is open.
 * - An alias names no type of its own (§4.6): every type carries the alias it was written through,
 *   if any (`WrittenThrough`), only so its text reads as written (alias-uses.ts).
 * - The primitives by name, and tuples built so `()` is `Unit`, are in primitives.ts.
 * - Identity and the exact relations live in identity/identity.ts, through type keys
 *   (identity/type-keys/index.ts); fitting with the implicit conversions needs to know which type
 *   is `Optional`, so it lives in fitting/fit/index.ts.
 */

import type { PrimitiveName } from '../../../../foundation/language/primitives.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { TypeEntity } from '../../../binder/entities/types.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { type TypeBinder, typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type {
  DeclaredStruct,
  ExternStructDeclaration,
} from '../../../syntax/declarations/structs.ts';
import type {
  AliasDeclaration,
  EnumDeclaration,
  ShapeDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
} from '../../../syntax/declarations/type-declarations.ts';
import type { FieldHeader } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { StructLiteral } from '../../../syntax/expressions/structs/index.ts';
import type { RestPattern } from '../../../syntax/patterns/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { ConditionNode, FieldsNode } from '../../../syntax/types/conditions.ts';
import type { TypeNode } from '../../../syntax/types/index.ts';
import type { AliasUse, AssociatedUse } from './alias-uses.ts';
import type {
  AssociatedOfType,
  FieldOfType,
  KeysType,
  MappedType,
  MatchType,
  RecursiveType,
} from './computed-types.ts';
import type { Condition, FieldSource } from './conditions/conditions.ts';
import { inFieldOrder } from './fields/field-order.ts';
import type { Passing } from './functions/passing.ts';
import type { ConvertedParameter, Trait } from './traits/trait.ts';

/** What every type carries beside its kind: the alias it was written through, if any. */
export interface WrittenThrough {
  readonly alias?: AliasUse | undefined;
}

export interface PrimitiveType extends WrittenThrough {
  readonly kind: 'primitive';
  readonly name: PrimitiveName;
}

/** The declarations a nominal type can come from. */
export type NominalDeclaration = DeclaredStruct | EnumDeclaration | ExternStructDeclaration;

/** The binder's entity for a declaration a nominal type comes from. */
export type NominalEntity = TypeEntity & { readonly declaration: NominalDeclaration };

/** A trait at its arguments, whatever stands at each: a type, or what an argument proposed is. */
export interface TraitBoundOf<Argument> {
  readonly trait: Trait;
  readonly arguments: readonly Argument[];
}

/** A trait a type must meet, with its type arguments; `Self` stands for the type meeting it. */
export interface TraitBound extends TraitBoundOf<Type> {
  /** A converted trait's: where the field it reads was declared, for tools only (`FieldSource`). */
  readonly declared?: FieldSource | undefined;
  /**
   * A trait a written one extends (§8.2): that written trait, which names it in print and in a
   * report, so `Ordered` prints as written; never part of what the bound means or its key, and kept
   * over a copy without it wherever a set keeps one of two (identity/trait-bound-sets.ts).
   */
  readonly through?: TraitDeclaration | undefined;
}

/** `any(A & B)`: a value of any type meeting every trait bound, a set (§8.3). */
export interface AnyType extends WrittenThrough {
  readonly kind: 'any';
  readonly traitBounds: readonly TraitBound[];
}

/** `any(…)` of `traitBound` alone: a set of one, which `anyOf` keeps as it is. */
export function anyOfTrait(traitBound: TraitBound): AnyType {
  return { kind: 'any', traitBounds: [traitBound] };
}

/** The one trait of `through`, an `any` type of one trait as `traitAsAny` makes it. */
export function soleTraitBound(through: AnyType): TraitBound {
  const [traitBound, ...others] = through.traitBounds;
  return traitBound !== undefined && others.length === 0
    ? traitBound
    : unreachable(`An any type of ${through.traitBounds.length} traits is used through as one.`);
}

/** A declared struct, shared or not, enum or extern type, with its type arguments. */
export interface NominalType extends WrittenThrough {
  readonly kind: 'nominal';
  readonly entity: NominalEntity;
  readonly arguments: readonly Type[];
}

/** Whether `entity` declares a nominal type: a struct, an enum or an extern type. */
export function isNominalEntity(entity: TypeEntity): entity is NominalEntity {
  const { kind } = entity.declaration;
  return (
    kind === 'StructDeclaration' ||
    kind === 'SharedStructDeclaration' ||
    kind === 'EnumDeclaration' ||
    kind === 'ExternStructDeclaration'
  );
}

/**
 * The nominal type `entity` declares, given `typeArguments`. The binder types an entity by any
 * type declaration, so this checks once what a caller narrowed by the declaration's kind.
 */
export function nominalType(entity: TypeEntity, typeArguments: readonly Type[]): NominalType {
  return { kind: 'nominal', entity: nominalEntity(entity), arguments: typeArguments };
}

/** The nominal type `entity` declares at its own type parameters, as its declaration sees itself. */
export function ownInstanceOf(entity: TypeEntity): NominalType {
  const nominal = nominalEntity(entity);
  return nominalType(
    nominal,
    typeParametersOf(nominal.declaration.typeParameters).map(parameterType),
  );
}

function nominalEntity(entity: TypeEntity): NominalEntity {
  if (!isNominalEntity(entity)) {
    unreachable(`A ${entity.declaration.kind} declares no nominal type.`);
  }
  return entity;
}

export interface TupleType extends WrittenThrough {
  readonly kind: 'tuple';
  readonly elements: readonly Type[];
  /**
   * How each item is passed, where the tuple stands for a function's arguments (`Fn`'s `Args`, a
   * pack's binding, §6.4, §8.1) and one isn't plain by value; only `tupleType` sets it.
   */
  readonly passings?: readonly Passing[] | undefined;
}

/**
 * A field of a struct type, nominal or anonymous: its name, its type, and where it is declared,
 * whose annotations it carries (§5.5); a field a `struct{…}` literal made up has no declaration.
 */
export interface FieldMember {
  readonly name: string;
  readonly type: Type;
  /** Where the field is declared, and its type there, before any substitution. */
  readonly declared?: FieldSource & {
    /**
     * Structural projections keep their source for navigation and relinquish nominal field
     * semantics.
     */
    readonly kind: 'nominal' | 'structural';
    readonly type: Type;
  };
}

/**
 * A struct type without a name (§5.2): introduced by a `{…}` type, by a
 * `struct{…}` literal with nothing to take a type from, by a shared struct as the value behind it
 * (§5.4), by a struct as the anonymous struct its value converts into, or by a struct pattern's
 * rest (§11.3). Its fields are in name order; `origin` is where it was written, which no relation
 * reads.
 */
export interface AnonymousStructType extends WrittenThrough {
  readonly kind: 'anonymous';
  readonly origin: FieldsNode | StructLiteral | DeclaredStruct | RestPattern;
  readonly fields: readonly FieldMember[];
}

/** A use of an alias, by its declaration and arguments: a type `match` alias's (§4.6). */
export interface RecursiveUse {
  readonly declaration: AliasDeclaration;
  readonly arguments: readonly Type[];
}

/**
 * `field` as an anonymous struct holds it: a field a nominal struct declares keeps where, as a
 * structural one, since an anonymous struct's fields are its own.
 */
export function structuralField(field: FieldMember): FieldMember {
  return field.declared?.kind === 'nominal'
    ? { ...field, declared: { ...field.declared, kind: 'structural' } }
    : field;
}

/**
 * A structural field keeps its source for navigation. Nominal visibility and defaults belong to the
 * declaration.
 */
export function anonymousStructType(
  origin: AnonymousStructType['origin'],
  fields: readonly FieldMember[],
): AnonymousStructType {
  return {
    kind: 'anonymous',
    origin,
    fields: inFieldOrder(fields).map(structuralField),
  };
}

/** A parameter of a function type: its type, and how it takes its argument (functions/passing.ts). */
export interface ParameterSlot {
  readonly type: Type;
  readonly passing: Passing;
}

/**
 * Marks a function type built by its one constructor (functions/function-types.ts); never written
 * out.
 */
declare const builtFunctionType: unique symbol;

/**
 * A function type; a sendable one's values capture only sendable values (§6.4). Its parameters may
 * end in a pack (`fn(Int, ...A) -> R`, §8.1), which stands for the parameters a tuple substituted
 * for it flattens into, so a type with a pack is always generic. An async function's type is one
 * giving a future (`ista async fn(A) -> R` is `ista fn(A) -> Future<R, Ista>`). Only
 * `functionType` builds one, so that holds of every function type, however it was reached.
 */
export interface FunctionType extends WrittenThrough {
  readonly kind: 'function';
  /**
   * `Fn`'s `Kind` (proposal 23, Rules 1–4): the mark of the code its calls run, a type within
   * `Persistence`, `Never` for simple code. It is covariant, so a simple one fits where either kind
   * is expected.
   */
  readonly mark: Type;
  /**
   * `Fn`'s `Send` (§6.4; proposal 23, Rule 5): a type within the prelude's `Captures`, what tethers
   * the function's values, `Never` for a sendable one. It is covariant, as the mark is.
   */
  readonly send: Type;
  readonly parameters: readonly ParameterSlot[];
  readonly pack?: PackType | undefined;
  readonly result: Type;
  readonly [builtFunctionType]: true;
}

/** A function type's pack: a pack type parameter, or the error type for one that failed. */
export type PackType = TypeParameterType | VariableType | ErrorType;

/**
 * What a type parameter is keyed by: its declaration, a trait or a shape standing for its `Self`, a
 * converted trait's parameter (traits/trait.ts), a field
 * loop's header, whose pass over the fields a struct constraint leaves unnamed stands for one of
 * them by a key of its own (§11.2), a struct pattern's rest, whose struct maps each key it takes to
 * its field by one (§11.3), or a recursive alias or default, whose own uses inside its group's
 * bodies stand for the type being closed while the group closes
 * (constructs/declarations/bodies/recursive-bodies.ts), and nowhere else: an alias by its
 * declaration, a default by its `DefaultBody`; or a condition written at a nested position, by its
 * `NestedCondition`.
 */
export type ParameterKey =
  | TypeBinder
  | NestedCondition
  | Trait
  | ConvertedParameter
  | ShapeDeclaration
  | FieldHeader
  | RestPattern
  | TypeAliasDeclaration
  | DefaultBody;

/**
 * A condition written at a type position of a condition or a case's pattern (proposal 22, Rules 3
 * and 7): `Box<within Int?>`, `Box<Named>`, `Box<{ id: Int }>`, `_`, a struct type's entry
 * `y: exactly Int?`. It stands for the type there, an anonymous `infer` variable the condition's
 * judge binds and a body knows by its condition, keyed by the node writing it, one per node
 * (types/written/names/nested-conditions.ts).
 */
export interface NestedCondition {
  readonly kind: 'NestedCondition';
  readonly node: TypeNode | ConditionNode;
  readonly module: ModuleId;
}

/**
 * What a type parameter's default is keyed by while its recursive group closes: apart from the
 * parameter itself, which a later default of the same declaration may name as an open parameter.
 * One per parameter (constructs/declarations/bodies/body-owners.ts), so a key compares by identity
 * as every other does.
 */
export interface DefaultBody {
  readonly kind: 'DefaultBody';
  readonly parameter: TypeBinder;
}

/**
 * An unknown of an open constraint system (§8.1), keyed by itself: a call's variable for one of the
 * type parameters it infers, one per parameter and call site, so the same declaration's parameter
 * standing rigid where the call is written stays apart from it (../inference/variables.ts); or the
 * type of an expression a constraint scope checks only once it knows what is expected of it, or of
 * what several producers agree on (../../constructs/agreement/placeholders.ts).
 */
export interface Variable {
  readonly kind: 'Variable';
  readonly origin:
    | { readonly of: 'parameter'; readonly standing: ParameterKey; readonly site: VariableSite }
    | { readonly of: 'fields'; readonly node: Expression; readonly fields: FieldExpectations }
    | {
        readonly of: 'expression';
        readonly node: Expression;
      };
}

/**
 * Destinations a destructuring assignment gives the fields of an as-yet unknown anonymous struct.
 */
export interface FieldExpectations {
  readonly named: ReadonlyMap<string, Type>;
  readonly positional: Type | undefined;
}

/**
 * Where a call's variable stands: the node of the call, literal or function named as a value
 * inferring it; the node producers agree at, for the generic type they share
 * (../../constructs/agreement/shared-instances.ts), apart from a call's there, as a tail
 * `Ok(1)` is; or, for an inference with no site of its own (a trait requirement's instantiation),
 * none, one variable per parameter.
 */
export type VariableSite =
  | { readonly kind: 'at'; readonly node: NodeOf<string> }
  | { readonly kind: 'agreeing'; readonly node: NodeOf<string> }
  | { readonly kind: 'unsited' };

/** What a substitution replaces: a type parameter, or a variable of an open system. */
export type OpenKey = ParameterKey | Variable;

/**
 * A type parameter, opaque inside the declaration that introduces it (§8.1). A mapped entry's binds
 * it within the type (§5.2), whose keys a substitution from outside changes, so its occurrences
 * carry the keys it ranges over (`memberOf`), substituted with them, never read again from where it
 * is written. Its key holds them (identity/type-keys/index.ts): what is known of one field of
 * several keys isn't what is known of one of fewer, and results kept by a type's key must tell them
 * apart. A type `match`'s subject, written in the type of a case asking a shape, stands for a
 * member meeting that case's condition (§4.6), which it carries (`meeting`) and its key holds
 * alike. Every use of the alias substitutes the subject, so a substitution never keeps one.
 */
export interface TypeParameterType extends WrittenThrough {
  readonly kind: 'parameter';
  readonly declaration: ParameterKey;
  readonly memberOf?: Type | undefined;
  readonly meeting?: Condition | undefined;
}

/**
 * A variable of an open system as a type. A call's variable keeps what its parameter is: a member
 * parameter's union, its own parameters made variables too, it carries (`memberOf`), as a
 * parameter's type does, substituted with it.
 */
export interface VariableType extends WrittenThrough {
  readonly kind: 'variable';
  readonly variable: Variable;
  readonly memberOf?: Type | undefined;
}

/** The type `key` names: a type parameter's, or a variable's. */
export function openKeyType(key: OpenKey): TypeParameterType | VariableType {
  return key.kind === 'Variable' ? variableType(key) : parameterType(key);
}

/**
 * The type parameter `key` stands for: itself, or the parameter a call's variable infers; undefined
 * for an expression's variable, which stands for none.
 */
export function standingParameter(key: OpenKey): ParameterKey | undefined {
  if (key.kind !== 'Variable') {
    return key;
  }
  return key.origin.of === 'parameter' ? key.origin.standing : undefined;
}

/**
 * The declared type parameter `type` stands for: a parameter type's own, or the one a call's
 * variable infers; undefined for any other type, a `Self` or a key among them.
 */
export function standingTypeParameterOf(type: Type): TypeBinder | undefined {
  const key = openKeyOf(type);
  const standing = key === undefined ? undefined : standingParameter(key);
  return standing?.kind === 'TypeBinder' ? standing : undefined;
}

/**
 * The type parameter a parameter type is itself; undefined for any other type: a `Self`, a key, or
 * a variable standing for one (`standingTypeParameterOf`).
 */
export function typeParameterOf(type: Type): TypeBinder | undefined {
  return type.kind === 'parameter' && type.declaration.kind === 'TypeBinder'
    ? type.declaration
    : undefined;
}

/** Whether `type` is a type parameter or a call's variable alone, nothing built of one. */
export function isBareOpen(type: Type): type is TypeParameterType | VariableType {
  return type.kind === 'parameter' || type.kind === 'variable';
}

/** The key of `type` when it is a type parameter or a variable; undefined for any other type. */
function openKeyOf(type: Type): OpenKey | undefined {
  if (type.kind === 'parameter') {
    return type.declaration;
  }
  return type.kind === 'variable' ? type.variable : undefined;
}

/** The variable of `origin`, made once by whoever owns its identity (the banner of `Variable`). */
export function variableOf(origin: Variable['origin']): Variable {
  return { kind: 'Variable', origin };
}

/** `variable` as a type, carrying `memberOf` where it stands for one member of it. */
export function variableType(variable: Variable, memberOf?: Type): VariableType {
  return memberOf === undefined
    ? { kind: 'variable', variable }
    : { kind: 'variable', variable, memberOf };
}

/**
 * The key `declaration` binds, one of `keys` (§5.2, §11.2): a mapped entry's, a rest's, a struct
 * trait bound's other field, or the key of a field loop's pass over the fields not known yet.
 */
export function keyParameter(declaration: ParameterKey, keys: Type): TypeParameterType {
  return { kind: 'parameter', declaration, memberOf: keys };
}

/** The type a type parameter (or a trait's `Self`) stands for inside its declaration. */
export function parameterType(declaration: ParameterKey): TypeParameterType {
  return { kind: 'parameter', declaration };
}

/**
 * A use that names no type: one of a type `match` (§4.6), when which case matches its subject runs
 * past its budget (proposal 21, Rule 2), its reduction reaches the use itself before any struct
 * type holds it, so it would be itself, or it is recursive and its values would hold themselves
 * through `field` (§5.2); or an associated type
 * whose body is no type `match`, when expanding it reaches an associated type being expanded
 * again (§5.2), which only a type `match` closes into a recursive type.
 */
export type UnreducedUse =
  | { readonly use: RecursiveUse; readonly cause: 'itself' | 'budget' }
  | { readonly use: RecursiveUse; readonly cause: 'holdsItself'; readonly field: string }
  | { readonly use: AssociatedUse; readonly cause: 'expandsItself' };

/**
 * A type a diagnostic explains. A use naming no type is one, carrying that use and why, which the
 * check of each instantiation reaching it reports
 * (constructs/declarations/noted-checks/reduction-requirements.ts).
 */
export interface ErrorType extends WrittenThrough {
  readonly kind: 'error';
  readonly unreduced?: UnreducedUse | undefined;
}

/** The value of a literal type: an `Int`'s, a `String`'s or a `Bool`'s. */
export type LiteralValue = bigint | string | boolean;

/** A literal type (§4.3): the one value of a `String`, `Int` or `Bool` literal. */
export interface LiteralType extends WrittenThrough {
  readonly kind: 'literal';
  readonly value: LiteralValue;
}

/**
 * `A | B` (§4.2): a value of one of its members, two or more, normalized (../algebra/index.ts
 * `unionOf`).
 */
export interface UnionType extends WrittenThrough {
  readonly kind: 'union';
  readonly members: readonly Type[];
}

/**
 * `A & B` (proposal 21, Rule 6): a value of every part, two or more, none a meet. Built by the
 * algebra's `meetOf` only, where a part can't reduce: a type parameter, a variable or a computed
 * type not reduced yet (`T & Int`), its parts in their keys' order.
 */
export interface MeetType extends WrittenThrough {
  readonly kind: 'meet';
  readonly parts: readonly Type[];
}

/**
 * `A - P` (proposal 21, Rule 6): a value of `of` that isn't a value of `minus`, a union of types a
 * test can tell apart, each overlapping `of`. Built by the algebra's `differenceOf` only, where the
 * rest names no type: `Int - 0`, `any(Stringable) - Int`, `T - None`.
 */
export interface DifferenceType extends WrittenThrough {
  readonly kind: 'difference';
  readonly of: Type;
  readonly minus: Type;
}

/** A type a struct value can have: a declared struct or an anonymous one. */
export type StructValueType = NominalType | AnonymousStructType;

export type Type =
  | PrimitiveType
  | NominalType
  | AnonymousStructType
  | TupleType
  | FunctionType
  | TypeParameterType
  | VariableType
  | AnyType
  | LiteralType
  | UnionType
  | MeetType
  | DifferenceType
  | AssociatedOfType
  | FieldOfType
  | KeysType
  | MappedType
  | MatchType
  | RecursiveType
  | ErrorType;

/** The members of `type`: a union's, or the type itself, which a value of it is one of. */
export function membersOf(type: Type): readonly Type[] {
  return type.kind === 'union' ? type.members : [type];
}

/** A declaration whose type parameters have a variance. */
export type VariedDeclaration = NominalDeclaration | TypeAliasDeclaration | Trait;
