/**
 * The checker's model of types (§4.1): what every expression, variable and signature has.
 *
 * - Types are plain immutable values compared by structure, except nominal types, which compare by
 *   the identity of the binder's entity for their declaration (§5.2: two declarations are two
 *   types even with identical fields). Entities live as long as their tree, so a type stays valid
 *   across Program snapshots that keep the declaring module.
 * - A nominal type carries its type arguments; field and variant types are derived on demand by
 *   substituting them (the checker's `fieldsOf` and `variantsOf`), never stored per instantiation.
 * - An anonymous struct (§5.2) is its shape: its field names and their types, wherever and in
 *   whatever order it is written, so two with the same fields are one type. It carries its fields,
 *   since it has no declaration to derive them from, always in name order (`shapeType`), the one
 *   order every struct lays its fields out in (`inFieldOrder`). Where it was written (`origin`) is
 *   only its spelling, for tools to locate it: the value behind a shared struct (§5.4) is the
 *   shape of the shared struct's fields, written at its declaration.
 * - A literal type (§4.3) is the one value of a `String`, `Int` or `Bool` literal: `"draft"`, `-1`,
 *   `true`. Its base is derived from its value, never stored beside it.
 * - `A | B` (§4.2) is a value of one of its members, a set: the algebra's `unionOf` (../algebra/index.ts) normalizes it, so no
 *   value sits in two members and no union holds another. `A & B` is a value of every part, and
 *   `A - P` a value of `A` that isn't one of `P` (proposal 21, Rule 6): only the algebra's
 *   constructors build them (../algebra/index.ts), and only where they can't reduce, so a meet of
 *   concrete types is never one. Its members keep the order they were
 *   first written in, which only its text reads; identity sorts them (identity/type-keys.ts). `T?`
 *   is `T | None`, `None` being the primitive whose one value is `none`.
 * - `error` stands for a type a diagnostic has already explained. It is compatible with everything,
 *   so one mistake is reported once instead of at every use that follows.
 * - `Never` (§4.1) is the type of expressions that don't produce a value, and fits wherever any type
 *   is expected. No value of it exists, so an operation on one never runs and reports nothing
 *   (constructs/expressions/stopped-operations.ts).
 * - A type parameter is keyed by its declaration. A trait's `Self` is the trait's own implicit
 *   parameter, keyed by the trait declaration, so substituting the constrained type for it is the
 *   same operation as for any other parameter.
 * - `any(A & B)` (§8.3) is a value of any type meeting each of its constraints, a set: their order
 *   and the way they were written don't make two types. A constraint's arguments may name its
 *   trait's `Self` (`any(Iterable<Int>)` is `Iterable<Int, Self>`), which stands for each value's
 *   own type. The `any` type binds it, so substituting from outside never replaces it, and no type
 *   mentioning it is open.
 * - An alias names no type of its own (§4.6): every type carries the alias it was written through,
 *   if any (`WrittenThrough`), only so its text reads as written (alias-uses.ts).
 * - The primitives by name, and tuples built so `()` is `Unit`, are in primitives.ts.
 * - Identity and the exact relations live in identity/identity.ts, through type keys
 *   (identity/type-keys.ts); fitting with the implicit conversions needs to know which type is
 *   `Optional`, so it lives in fitting/fit/index.ts.
 */

import type { PrimitiveName } from '../../../../foundation/language/primitives.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { TypeEntity } from '../../../binder/entities/types.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Field } from '../../../syntax/declarations/fields.ts';
import type {
  DeclaredStruct,
  ExternStructDeclaration,
} from '../../../syntax/declarations/structs.ts';
import type {
  AliasDeclaration,
  EnumDeclaration,
  TraitDeclaration,
  TypeAliasDeclaration,
} from '../../../syntax/declarations/type-declarations.ts';
import type { TypeParameter } from '../../../syntax/declarations/type-parameters.ts';
import type { FieldHeader } from '../../../syntax/expressions/collections.ts';
import type { Expression } from '../../../syntax/expressions/index.ts';
import type { StructLiteral } from '../../../syntax/expressions/structs/index.ts';
import type { RestPattern } from '../../../syntax/patterns/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { StructConstraint } from '../../../syntax/types/constraints.ts';
import type { StructType } from '../../../syntax/types/structs.ts';
import type { AliasUse, AssociatedUse } from './alias-uses.ts';
import type {
  AssociatedOfType,
  FieldOfType,
  KeysType,
  MappedType,
  MatchType,
  RecursiveType,
} from './computed-types.ts';
import { inFieldOrder } from './fields/field-order.ts';
import type { StructConstraintModel } from './fields/struct-constraint-model.ts';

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

/** A trait a type must meet, with its type arguments; `Self` stands for the type meeting it. */
export interface Constraint {
  readonly trait: TraitDeclaration;
  readonly arguments: readonly Type[];
}

/** `any(A & B)`: a value of any type meeting every constraint, a set (§8.3). */
export interface AnyType extends WrittenThrough {
  readonly kind: 'any';
  readonly constraints: readonly Constraint[];
}

/** `any(…)` of `constraint` alone: a set of one, which `anyOf` keeps as it is. */
export function anyOfTrait(constraint: Constraint): AnyType {
  return { kind: 'any', constraints: [constraint] };
}

/** The one trait of `through`, an `any` type of one trait as `traitAsAny` makes it. */
export function soleConstraint(through: AnyType): Constraint {
  const [constraint, ...others] = through.constraints;
  return constraint !== undefined && others.length === 0
    ? constraint
    : unreachable(`An any type of ${through.constraints.length} traits is used through as one.`);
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
  if (!isNominalEntity(entity)) {
    unreachable(`A ${entity.declaration.kind} declares no nominal type.`);
  }
  return { kind: 'nominal', entity, arguments: typeArguments };
}

export interface TupleType extends WrittenThrough {
  readonly kind: 'tuple';
  readonly elements: readonly Type[];
}

/**
 * A field of a struct type, nominal or anonymous: its name, its type, and where it is declared,
 * whose annotations it carries (§5.5); a field a `struct{…}` literal made up has no declaration.
 */
export interface FieldMember {
  readonly name: string;
  readonly type: Type;
  /** Where the field is declared, and its type there, before any substitution. */
  readonly declared?: {
    /** Structural projections keep their source for navigation and relinquish nominal field semantics. */
    readonly kind: 'nominal' | 'structural';
    readonly node: Field;
    readonly module: ModuleId;
    readonly type: Type;
  };
}

/**
 * A struct without a name, its shape (§5.2): introduced by a `{…}` type, by a `struct{…}` literal
 * with nothing to take a type from, by a shared struct as the value behind it (§5.4), by a
 * struct as the shape its value converts into, or by a struct pattern's rest (§11.3). Its fields
 * are in name order; `origin` is where it was written, which no relation reads.
 */
export interface AnonymousStructType extends WrittenThrough {
  readonly kind: 'anonymous';
  readonly origin: StructType | StructLiteral | DeclaredStruct | RestPattern;
  readonly fields: readonly FieldMember[];
}

/** A use of an alias, by its declaration and arguments: a type `match` alias's (§4.6). */
export interface RecursiveUse {
  readonly declaration: AliasDeclaration;
  readonly arguments: readonly Type[];
}

/** A structural field keeps its source for navigation. Nominal visibility and defaults belong to the declaration. */
export function shapeType(
  origin: AnonymousStructType['origin'],
  fields: readonly FieldMember[],
): AnonymousStructType {
  return {
    kind: 'anonymous',
    origin,
    fields: inFieldOrder(fields).map((field) =>
      field.declared?.kind === 'nominal'
        ? { ...field, declared: { ...field.declared, kind: 'structural' } }
        : field,
    ),
  };
}

/** A parameter of a function type: its type, and whether it takes a reference (§7.3). */
export interface ParameterSlot {
  readonly type: Type;
  readonly reference: boolean;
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
 * giving a future (`ista async fn(A) -> R` is `ista fn(A) -> Future<R, "ista">`). Only
 * `functionType` builds one, so that holds of every function type, however it was reached.
 */
export interface FunctionType extends WrittenThrough {
  readonly kind: 'function';
  /**
   * `Fn`'s `Kind` (proposal 8, Rules 2–4): the mark of the code its calls run, `"simple"`, `"live"`
   * or `"ista"`, or a variable. A simple one fits where either kind is expected (`kindAdmits`).
   */
  readonly mark: Type;
  /** `Fn`'s `Send` (§6.4): a `Sendability` member or a variable, ordered by `sendFits`. */
  readonly send: Type;
  readonly parameters: readonly ParameterSlot[];
  readonly pack?: PackType | undefined;
  readonly result: Type;
  readonly [builtFunctionType]: true;
}

/** A function type's pack: a pack type parameter, or the error type for one that failed. */
export type PackType = TypeParameterType | VariableType | ErrorType;

/**
 * What a type parameter is keyed by: its declaration, a trait standing for its `Self`, a field
 * loop's header, whose pass over the fields a struct constraint leaves unnamed stands for one of
 * them by a key of its own (§11.2), a struct pattern's rest, whose struct maps each key it takes to
 * its field by one (§11.3), or a recursive alias or default, whose own uses inside its group's
 * bodies stand for the type being closed while the group closes
 * (constructs/declarations/bodies/recursive-bodies.ts), and nowhere else: an alias by its
 * declaration, a default by its `DefaultBody`.
 */
export type ParameterKey =
  | TypeParameter
  | TraitDeclaration
  | FieldHeader
  | RestPattern
  | TypeAliasDeclaration
  | DefaultBody;

/**
 * What a type parameter's default is keyed by while its recursive group closes: apart from the
 * parameter itself, which a later default of the same declaration may name as an open parameter.
 * One per parameter (constructs/declarations/bodies/body-owners.ts), so a key compares by identity
 * as every other does.
 */
export interface DefaultBody {
  readonly kind: 'DefaultBody';
  readonly parameter: TypeParameter;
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

/** Destinations a destructuring assignment gives the fields of an as-yet unknown shape. */
export interface FieldExpectations {
  readonly named: ReadonlyMap<string, Type>;
  readonly positional: Type | undefined;
}

/**
 * Where a call's variable stands: the node of the call, literal or function named as a value
 * inferring it; the node producers agree at, for the generic type they share
 * (../../constructs/agreement/head-shapes.ts), apart from a call's there, as a tail `Ok(1)` is; or,
 * for an inference with no site of its own (a trait requirement's instantiation), none, one
 * variable per parameter.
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
 * carry the keys it ranges over (`within`), substituted with them, never read again from where it
 * is written. Its key holds them (identity/type-keys.ts): what is known of one field of several
 * keys isn't what is known of one of fewer, and results kept by a type's key must tell them apart.
 * A type `match`'s subject, written in the type of a `case struct …:`, stands for a member meeting
 * that constraint (§4.6), which it carries (`meeting`) and its key holds alike. Every use of the
 * alias substitutes the subject, so a substitution never keeps one.
 */
export interface TypeParameterType extends WrittenThrough {
  readonly kind: 'parameter';
  readonly declaration: ParameterKey;
  readonly within?: Type | undefined;
  readonly meeting?: StructCaseConstraint | undefined;
}

/**
 * A variable of an open system as a type. A call's variable keeps what its parameter is: a member
 * parameter's union, its own parameters made variables too, it carries (`within`), as a parameter's
 * type does, substituted with it.
 */
export interface VariableType extends WrittenThrough {
  readonly kind: 'variable';
  readonly variable: Variable;
  readonly within?: Type | undefined;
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
export function standingTypeParameterOf(type: Type): TypeParameter | undefined {
  const key = openKeyOf(type);
  const standing = key === undefined ? undefined : standingParameter(key);
  return standing?.kind === 'TypeParameter' ? standing : undefined;
}

/**
 * The type parameter a parameter type is itself; undefined for any other type: a `Self`, a key, or
 * a variable standing for one (`standingTypeParameterOf`).
 */
export function typeParameterOf(type: Type): TypeParameter | undefined {
  return type.kind === 'parameter' && type.declaration.kind === 'TypeParameter'
    ? type.declaration
    : undefined;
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

/** `variable` as a type, carrying `within` where it stands for one member of it. */
export function variableType(variable: Variable, within?: Type): VariableType {
  return within === undefined
    ? { kind: 'variable', variable }
    : { kind: 'variable', variable, within };
}

/**
 * The key `declaration` binds, one of `keys` (§5.2, §11.2): a mapped entry's, a rest's, a struct
 * constraint's other field, or the key of a field loop's pass over the fields not known yet.
 */
export function keyParameter(declaration: ParameterKey, keys: Type): TypeParameterType {
  return { kind: 'parameter', declaration, within: keys };
}

/** The type a type parameter (or a trait's `Self`) stands for inside its declaration. */
export function parameterType(declaration: ParameterKey): TypeParameterType {
  return { kind: 'parameter', declaration };
}

/**
 * Whether `type`, written after `in`, names among its members one standing for one type already
 * rather than listing members to choose from (§8.1, §8.2): a member parameter, or an associated
 * type, opaque. A member bound naming one is a mistake, and bounds nothing, so nothing follows it
 * round a cycle (`type Mode in Self.Mode | "live"`).
 */
export function namesOneType(type: Type, reader: MemberUnionReader): boolean {
  return membersOf(type).some(
    (member) => isMemberParameter(member, reader) || member.kind === 'associated',
  );
}

/** What says the union a type parameter stands for one member of: the checker's `memberUnionOf`. */
export interface MemberUnionReader {
  readonly memberUnionOf: (parameter: TypeParameter) => Type | undefined;
}

/**
 * Whether `parameter` stands for one member of a union (§8.1), `reader` having one for it: written
 * after its `in`, known without resolving it, so a union's own members are asked of while it
 * resolves; or, an `infer` variable, where it stands (§4.6).
 */
export function standsForOneMember(parameter: TypeParameter, reader: MemberUnionReader): boolean {
  return parameter.memberOf !== undefined || reader.memberUnionOf(parameter) !== undefined;
}

/**
 * Whether `type` stands for exactly one member of a union (§8.1): a member parameter, `K in U`, or
 * a key a mapped type or a field loop ranges over (`within`). Each instantiation makes it a value
 * of one member, never of the union around it.
 */
function isMemberParameter(
  type: Type,
  reader: MemberUnionReader,
): type is TypeParameterType | VariableType {
  if (type.kind !== 'parameter' && type.kind !== 'variable') {
    return false;
  }
  const standing = standingTypeParameterOf(type);
  return (
    type.within !== undefined || (standing !== undefined && standsForOneMember(standing, reader))
  );
}

/** The struct constraint of the case a type `match`'s subject is written in (§4.6). */
interface StructCaseConstraint {
  readonly pattern: StructConstraint;
  readonly constraint: StructConstraintModel;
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
 * (constructs/declarations/type-parameters/reduction-requirements.ts).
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

/** `A | B` (§4.2): a value of one of its members, two or more, normalized (../algebra/index.ts `unionOf`). */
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
export type VariedDeclaration = NominalDeclaration | TypeAliasDeclaration | TraitDeclaration;
