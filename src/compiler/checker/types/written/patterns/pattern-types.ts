/**
 * The type a pattern naming a type tests a value for (§8.3, §11.3), the rules the checker's
 * patterns (constructs/patterns/walk/kinds/references.ts,
 * constructs/patterns/walk/selecting/downcasts.ts, constructs/patterns/walk/selecting/members.ts)
 * and the editor's completion read alike, so what a pattern may name and what it then tests can't
 * drift apart.
 *
 * - A pattern gives no type arguments, so it names a generic type only as a whole: against a value
 *   of that type it matches every instance, but against an `any` value, whose own type is one
 *   instance, it names none. A generic alias stands for no one type, so it names none either,
 *   recursive or not: a recursive alias's uses are their structure (§4.6).
 * - An alias names the type it stands for, a type parameter the one each instantiation gives it, so
 *   its tests are meets only an instantiation decides (§11.3); a trait, `Self` and `Never`, which
 *   no value has, name no type a value is tested for.
 * - An `any` type holds a type whose values convert into it (types/fitting/fit/index.ts), the
 *   conversion's own rule, so what a pattern may name there and what may be converted in agree.
 * - Against an `any` value, a variant qualified by its enum names the enum, whose value is then
 *   tested for the variant; a bare variant name is chosen by the expected enum, so it names none.
 * - Against a union's value, a pattern selects members (§11.3,
 *   constructs/patterns/walk/selecting/members.ts): a name the members it names (`membersNamed`), a
 *   generic type's instances or the one its type arguments give (`instancesWith`), a type or a
 *   literal the members it meets (`membersOfType`, `literalMembers`: a test is membership, proposal
 *   21 Rule 9), and a tuple, array or `struct{…}` pattern the members of its kind (`kindMembers`).
 */

import { distinctItems } from '../../../../../foundation/structures/equality.ts';
import type { Entity } from '../../../../binder/entities/index.ts';
import { boundTypeEntity } from '../../../../binder/entities/types.ts';
import {
  declaresCondition,
  type TypeAliasDeclaration,
} from '../../../../syntax/declarations/type-declarations.ts';
import type { Checker } from '../../../check.ts';
import type { AlgebraRules } from '../../algebra/algebra-rules.ts';
import { laidOutElementsOf } from '../../algebra/layout.ts';
import { coverJudged } from '../../algebra/patterns/coverage.ts';
import { sameNormalForm } from '../../identity/identity.ts';
import { outerLayoutOf, unfoldRecursive } from '../../type/computed-types.ts';
import {
  membersOf,
  type NominalDeclaration,
  type Type,
  typeParameterOf,
} from '../../type/index.ts';
import { isPrimitive } from '../../type/primitives.ts';
import { arrayElement } from '../../type/well-known.ts';
import { type Aliases, entityType } from '../names/named-types.ts';

/** A generic type a pattern names: a nominal one. */
type GenericDeclaration = NominalDeclaration;

/** The type a pattern naming an entity tests a value for. */
export type PatternType =
  | { readonly kind: 'type'; readonly type: Type }
  /** A generic nominal type, named without the type arguments a pattern can't give. */
  | { readonly kind: 'generic'; readonly declaration: GenericDeclaration }
  /** A generic alias, which stands for no one type without its type arguments. */
  | { readonly kind: 'genericAlias'; readonly declaration: TypeAliasDeclaration }
  | { readonly kind: 'none' };

const namesNone: PatternType = { kind: 'none' };

/**
 * The type a pattern naming `entity` names: the one `entityType` gives, a type parameter the one
 * each instantiation gives it; but none for `Self` or another type an open system stands for, or
 * for `Never`, which no value has, however it is named.
 */
export function patternTypeOf(checker: Aliases, entity: Entity): PatternType {
  const declaration = entity.kind === 'type' ? entity.declaration : undefined;
  const isGeneric =
    declaration !== undefined &&
    declaration.kind !== 'TypeBinder' &&
    !declaresCondition(declaration) &&
    declaration.kind !== 'AssociatedType' &&
    declaration.kind !== 'RequiredAssociatedType' &&
    declaration.typeParameters.length > 0;
  if (isGeneric) {
    return declaration.kind === 'TypeAliasDeclaration'
      ? { kind: 'genericAlias', declaration }
      : { kind: 'generic', declaration };
  }
  const type = entityType(checker, entity);
  const namesNoType =
    type === undefined ||
    (type.kind === 'parameter' && typeParameterOf(type) === undefined) ||
    isPrimitive(type, 'Never');
  return namesNoType ? namesNone : { kind: 'type', type };
}

/** A bound name and the type it names, read only where the pattern needs that type. */
export interface PatternName {
  readonly entity: Entity;
  readonly type: PatternType;
}

export function patternName(checker: Aliases, entity: Entity): PatternName {
  let type: PatternType | undefined;
  return {
    entity,
    get type() {
      type ??= patternTypeOf(checker, entity);
      return type;
    },
  };
}

/** What a pattern naming a type tests an `any` value for: a type it may hold, or one it can't. */
type DowncastTarget = PatternType | { readonly kind: 'unheld'; readonly type: Type };

/**
 * What a pattern naming `entity` tests a value of `type`, laid out as an `any` type, for (§8.3,
 * Rule 6): a type that may be inside it and that `type` doesn't take out, as a difference does;
 * none where `type` is laid out as no `any` type. The value inside has its own type, never an `any`
 * one, so an alias of an `any` type names none. Checking and completion both read it.
 */
export function downcastTargetOf(
  checker: Pick<
    Checker,
    'bindings' | 'aliasedType' | 'typeRules' | 'traitObjects' | 'wellKnownEntity'
  >,
  name: PatternName,
  type: Type,
): DowncastTarget {
  const from = outerLayoutOf(type);
  if (from.kind !== 'any') {
    return namesNone;
  }
  const { entity } = name;
  const named =
    entity.kind === 'variant' ? patternTypeOf(checker, boundTypeEntity(entity.enum)) : name.type;
  if (named.kind !== 'type' || named.type.kind === 'error') {
    return named;
  }
  if (named.type.kind === 'any') {
    return namesNone;
  }
  const held =
    checker.traitObjects.canHold(named.type, from) &&
    coverJudged(type, named.type, checker.typeRules).kind !== 'none';
  return held ? named : { kind: 'unheld', type: named.type };
}

/**
 * Whether a pattern naming `entity` matches every value of `type`: it names that very type, a
 * generic one with any type arguments. An alias left in error matches, as it was reported where it
 * was declared.
 */
export function namesOwnType(named: PatternType, type: Type): boolean {
  switch (named.kind) {
    case 'type':
      return named.type.kind === 'error' || sameNormalForm(named.type, type);
    case 'generic':
      return instanceOf(type, named.declaration) !== undefined;
    case 'genericAlias':
    case 'none':
      return false;
    default: {
      const unhandled: never = named;
      return unhandled;
    }
  }
}

/** What a pattern naming a type selects of a union's members reads of the program. */
export type MemberNaming = Pick<
  Checker,
  'bindings' | 'aliasedType' | 'typeRules' | 'variantsOf' | 'wellKnownEntity'
>;

/**
 * The members of a union a pattern naming `entity` selects (§11.3): the enums declaring a variant
 * it names, bare or qualified; the members a type it names meets (`membersOfType`: `case Status as
 * s` against `Status | Int` selects `Status`'s members, `case String as s` its literals); every
 * member instantiating a generic type it names. Anything else, a constant's name among them,
 * selects none here.
 */
export function membersNamed(
  checker: MemberNaming,
  name: PatternName,
  members: readonly Type[],
): MemberCoverage {
  const { entity } = name;
  if (entity.kind === 'variants') {
    return { members: variantOwners(checker, members, entity.name), undecided: [] };
  }
  if (entity.kind === 'variant') {
    return {
      members: members.filter(
        (member) => member.kind === 'nominal' && member.entity.declaration === entity.enum,
      ),
      undecided: [],
    };
  }
  const named = name.type;
  if (named.kind === 'type') {
    return membersOfType(checker.typeRules, named.type, members);
  }
  return {
    members:
      named.kind === 'generic'
        ? members.filter((member) => instanceOf(member, named.declaration) !== undefined)
        : [],
    undecided: [],
  };
}

/** The enum members declaring a variant named `name`. */
export function variantOwners(
  checker: Pick<Checker, 'variantsOf'>,
  members: readonly Type[],
  name: string,
): readonly Type[] {
  return members.filter(
    (member) =>
      member.kind === 'nominal' &&
      (checker.variantsOf(member) ?? []).some((variant) => variant.name === name),
  );
}

/**
 * The type arguments `type` instantiates the generic `declaration` with, a nominal type's, or what
 * a recursive type it is unfolds to (§4.6); undefined when it instantiates `declaration` in
 * neither.
 */
export function instanceOf(
  type: Type,
  declaration: GenericDeclaration,
): readonly Type[] | undefined {
  const value = type.kind === 'recursive' ? unfoldRecursive(type) : type;
  return value.kind === 'nominal' && value.entity.declaration === declaration
    ? value.arguments
    : undefined;
}

/**
 * The members a literal of type `literal` selects (Rule 9): each member it may be a value of, a
 * literal's own or its base, else the literal itself where an `any` member may hold it, the value
 * inside that member being the literal's own; else a member only an instantiation decides (`T`),
 * compared with the literal once it does, as a base is.
 */
export function literalMembers(
  members: readonly Type[],
  literal: Type,
  rules: AlgebraRules,
): readonly Type[] {
  const judged = members.map((member) => ({ member, ...coverJudged(member, literal, rules) }));
  const met = judged.filter(({ kind }) => kind === 'met');
  const own = met.filter(({ member }) => member.kind !== 'any').map(({ member }) => member);
  if (own.length > 0 || met.length > 0) {
    return own.length > 0 ? own : [literal];
  }
  return judged.filter(({ kind }) => kind === 'undecided').map(({ member }) => member);
}

/**
 * What a pattern of a kind holding no name selects: a tuple pattern of `count` elements the tuple
 * members of that many, an array pattern the `Array` members, a `struct{…}` pattern the anonymous
 * struct members having each of its `fields`.
 */
type PatternKind =
  | { readonly kind: 'tuple'; readonly count: number }
  | { readonly kind: 'array' }
  | { readonly kind: 'anonymousStruct'; readonly fields: readonly string[] };

/**
 * The members a pattern of `pattern`'s kind selects, as `PatternKind` says, each read as it is
 * taken apart (`outerLayoutOf`): a recursive type as what it unfolds to (§4.6), a difference as its
 * left side; a tuple pattern's as the tuple it is laid out as (`laidOutElementsOf`), a meet's
 * included.
 */
export function kindMembers(
  checker: Pick<Checker, 'wellKnownType' | 'fieldNamed' | 'typeRules'>,
  pattern: PatternKind,
  members: readonly Type[],
): readonly Type[] {
  return members.filter((member) => isOfKind(checker, pattern, outerLayoutOf(member)));
}

function isOfKind(
  checker: Pick<Checker, 'wellKnownType' | 'fieldNamed' | 'typeRules'>,
  pattern: PatternKind,
  member: Type,
): boolean {
  switch (pattern.kind) {
    case 'tuple':
      return laidOutElementsOf(member, checker.typeRules)?.length === pattern.count;
    case 'array':
      return arrayElement(checker, member) !== undefined;
    default:
      return (
        member.kind === 'anonymous' &&
        pattern.fields.every((name) => checker.fieldNamed(member, name) !== undefined)
      );
  }
}

/** Decided slices in written order and the additional slices only an instantiation decides. */
export interface MemberCoverage {
  readonly members: readonly Type[];
  readonly undecided: readonly Type[];
}

/** Classifies each member once. A whole member keeps its original type and alias. */
export function membersOfType(
  rules: AlgebraRules,
  type: Type,
  members: readonly Type[],
): MemberCoverage {
  const selected: Type[] = [];
  const undecided: Type[] = [];
  for (const member of members) {
    const judged = coverJudged(member, type, rules);
    if (judged.kind === 'met') {
      selected.push(...(judged.whole ? [member] : membersOf(judged.type)));
    } else if (judged.kind === 'undecided') {
      undecided.push(judged.type);
    }
  }
  return { members: distinctItems(selected, sameNormalForm), undecided };
}
