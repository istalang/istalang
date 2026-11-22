/**
 * The type a pattern naming a type tests a value for (§8.3, §11.3), the rules the checker's
 * patterns (constructs/patterns/walk/kinds/references.ts,
 * constructs/patterns/walk/kinds/downcasts.ts, constructs/patterns/walk/members.ts) and the
 * editor's completion read alike, so what a pattern may name and what it then tests can't drift
 * apart.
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
 *   constructs/patterns/walk/members.ts): a name the members it names (`membersNamed`), a generic
 *   type's instances or the one its type arguments give (`instancesWith`), a type or a literal the
 *   members it meets (`membersOfType`, `literalMembers`: a test is membership, proposal 21 Rule 9),
 *   and a tuple, array or `struct{…}` pattern the members of its kind (`kindMembers`).
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import { distinctItems, sameItems } from '../../../../foundation/structures/equality.ts';
import { boundTypeEntity, type Entity } from '../../../binder/entities.ts';
import type { TypeAliasDeclaration } from '../../../syntax/declarations/index.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import type { Checker } from '../../check.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import type { AlgebraRules } from '../algebra/algebra-rules.ts';
import { meetOf, unionOf } from '../algebra/index.ts';
import { isBelow, isEmpty } from '../algebra/questions.ts';
import { sameNormalForm } from '../identity/identity.ts';
import { budgetAnswer, mustHold } from '../type/answers.ts';
import { outerLayoutOf, unfolded, unfoldRecursive } from '../type/computed-types.ts';
import type { NominalDeclaration, Type } from '../type/index.ts';
import { membersOf } from '../type/index.ts';
import { isPrimitive, tupleElements } from '../type/primitives.ts';
import { arrayElement } from '../type/well-known.ts';
import { typeOfEntity } from './entity-types.ts';
import { type Aliases, entityType } from './named-types.ts';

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
    declaration.kind !== 'TypeParameter' &&
    declaration.kind !== 'TraitDeclaration' &&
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
    (type.kind === 'parameter' && type.declaration.kind !== 'TypeParameter') ||
    isPrimitive(type, 'Never');
  return namesNoType ? namesNone : { kind: 'type', type };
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
  checker: Pick<Checker, 'aliasedType' | 'typeRules' | 'traitObjects' | 'wellKnownEntity'>,
  entity: Entity,
  type: Type,
): DowncastTarget {
  const from = outerLayoutOf(type);
  if (from.kind !== 'any') {
    return namesNone;
  }
  const named = patternTypeOf(
    checker,
    entity.kind === 'variant' ? boundTypeEntity(entity.enum) : entity,
  );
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
export function namesOwnType(checker: Aliases, entity: Entity, type: Type): boolean {
  const named = patternTypeOf(checker, entity);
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
type MemberNaming = Pick<Checker, 'aliasedType' | 'typeRules' | 'variantsOf' | 'wellKnownEntity'>;

/**
 * The members of a union a pattern naming `entity` selects (§11.3): the enums declaring a variant
 * it names, bare or qualified; the members a type it names meets (`membersOfType`: `case Status as
 * s` against `Status | Int` selects `Status`'s members, `case String as s` its literals); every
 * member instantiating a generic type it names. Anything else, a constant's name among them,
 * selects none here.
 */
export function membersNamed(
  checker: MemberNaming,
  entity: Entity,
  members: readonly Type[],
): readonly Type[] {
  switch (entity.kind) {
    case 'variants':
      return variantOwners(checker, members, entity.name);
    case 'variant':
      return members.filter(
        (member) => member.kind === 'nominal' && member.entity.declaration === entity.enum,
      );
    default:
      return typeMembers(checker, entity, members);
  }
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

function typeMembers(
  checker: MemberNaming,
  entity: Entity,
  members: readonly Type[],
): readonly Type[] {
  const named = patternTypeOf(checker, entity);
  switch (named.kind) {
    case 'type':
      return membersOfType(checker.typeRules, named.type, members);
    case 'generic':
      return members.filter((member) => instanceOf(member, named.declaration) !== undefined);
    default:
      return [];
  }
}

/**
 * The members of a union a pattern naming `type` selects (`membersNamed`, proposal 21 Rule 9): each
 * member all of whose values are `type`'s; else what of a member meeting it a value of `type` is,
 * a test looking inside: the literals of a base (`case Status` against `String | Int`) or a type
 * inside an `any` member (`case Int` against `Plain | any(Shows)`), the downcast through it.
 */
export function membersOfType(
  rules: AlgebraRules,
  type: Type,
  members: readonly Type[],
): readonly Type[] {
  const selected = members.flatMap((member) => {
    const judged = coverJudged(member, type, rules);
    if (judged.kind !== 'met') {
      return [];
    }
    return judged.whole ? [member] : membersOf(judged.type);
  });
  return distinctItems(selected, sameNormalForm);
}

/**
 * The meets with `type` of the members only an instantiation decides (`coverJudged`): what a type
 * or `any(X)` pattern tests of them beside the members it selects, each instantiation deciding it
 * (§11.3): `any(Sized)` against `T | C` tests `T & any(Sized)` too, so `T = A` passes it.
 */
export function undecidedMeets(
  rules: AlgebraRules,
  type: Type,
  members: readonly Type[],
): readonly Type[] {
  return members.flatMap((member) => {
    const judged = coverJudged(member, type, rules);
    return judged.kind === 'undecided' ? [judged.type] : [];
  });
}

/**
 * What a pattern covering `covered` matches of a value of `type` (proposal 21, Rule 9; its one judge,
 * constructs/patterns/walk/covers.ts): none; the members of their meet that reduce, `whole` where
 * that is every value of `type`; `undecided`, with the meet, where only an instantiation tells,
 * every part of the meet staying unreduced (a type parameter's, `T & String`); or `budget` where a question it asks
 * runs past its budget (Rule 2). Undecided never rules a pattern out. A member that doesn't reduce
 * beside one that does, the `T` of a `T | String` against `case String`, is left to the
 * instantiation, which collapses the union (§4.2).
 */
export function coverJudged(type: Type, covered: Type, rules: AlgebraRules): CoverJudged {
  const met = meetOf(type, covered, rules);
  const empty = isEmpty(met, rules);
  if (mustHold(empty, 'fails')) {
    return { kind: 'none' };
  }
  const whole = isBelow(type, covered, rules);
  // Read as it is: past its budget is reported (5381), neither a yes nor a no.
  if (empty === budgetAnswer || whole === budgetAnswer) {
    return { kind: 'budget' };
  }
  const reduced = membersOf(met).filter((member) => member.kind !== 'meet');
  return reduced.length > 0
    ? { kind: 'met', type: unionOf(reduced, rules), whole: mustHold(whole, 'fails') }
    : { kind: 'undecided', type: met };
}

/** What `coverJudged` says a pattern matches of a value. */
export type CoverJudged =
  | { readonly kind: 'none' }
  | { readonly kind: 'met'; readonly type: Type; readonly whole: boolean }
  | { readonly kind: 'undecided'; readonly type: Type }
  | { readonly kind: 'budget' };

/**
 * Of the generic type `declaration`'s instances among `members`, the one instantiating it with
 * `typeArguments`.
 */
function instancesWith(
  members: readonly Type[],
  declaration: GenericDeclaration,
  typeArguments: readonly Type[],
): readonly Type[] {
  return members.filter((member) => {
    const instance = instanceOf(member, declaration);
    return instance !== undefined && sameItems(sameNormalForm)(instance, typeArguments);
  });
}

/**
 * The members among `named`, those a pattern naming `entity` selects (`membersNamed`), that type
 * arguments `given` instantiate (§11.3): a generic type's instances with them, a variant's its
 * enum's (`variantEnums`); undefined when what `entity` names takes no such arguments.
 */
function instancesNamed(
  checker: Aliases,
  entity: Entity,
  named: readonly Type[],
  given: readonly Type[],
): readonly Type[] | undefined {
  if (entity.kind === 'variant' || entity.kind === 'variants') {
    const enums = variantEnums(entity, named);
    const taking = enums.filter((owner) => owner.typeParameters.length === given.length);
    return enums.length > 0 && taking.length === 0
      ? undefined
      : taking.flatMap((owner) => instancesWith(named, owner, given));
  }
  const pattern = patternTypeOf(checker, entity);
  return pattern.kind === 'generic' && pattern.declaration.typeParameters.length === given.length
    ? instancesWith(named, pattern.declaration, given)
    : undefined;
}

/**
 * What a name written in a pattern selects of a value of `part` (§11.3): of a union's members, as
 * `membersNamed` says, and with the type arguments `given` the instances they give
 * (`instancesNamed`), or the members a generic alias stands for with them meets. Refused, each as
 * `selectionRefused` reports it: type arguments off a union (`outsideUnion`), which only a union's
 * members need; a generic type named bare against an `any` type alone or a type parameter
 * (`open`), whose values' own types it can't name, an instantiation making one any type; type
 * arguments of another number than `declared` (`arity`). Undefined for a type in error, reported
 * where it was written. A pattern and a difference's right side read a name by it alike
 * (pattern-forms.ts).
 */
export function namedSelection(
  checker: MemberNaming,
  entity: Entity,
  given: readonly Type[] | undefined,
  part: Type,
): NamedSelection | undefined {
  const value = unfolded(part);
  const members = membersOf(value);
  if (given !== undefined && value.kind !== 'union') {
    return { kind: 'outsideUnion' };
  }
  const pattern = patternTypeOf(checker, entity);
  const open = value.kind === 'any' || members.some((member) => member.kind === 'parameter');
  if (given === undefined && pattern.kind === 'generic' && open) {
    return { kind: 'open' };
  }
  const named = membersNamed(checker, entity, members);
  if (given === undefined) {
    return { kind: 'members', members: named };
  }
  if (
    pattern.kind === 'genericAlias' &&
    given.length === pattern.declaration.typeParameters.length
  ) {
    const type = typeOfEntity(checker, entity, () => given);
    return type === undefined || type.kind === 'error'
      ? undefined
      : { kind: 'members', members: membersOfType(checker.typeRules, type, members) };
  }
  if (given.some((type) => type.kind === 'error')) {
    return undefined;
  }
  const instances = instancesNamed(checker, entity, named, given);
  return instances === undefined
    ? { kind: 'arity', declared: typeParameterCount(pattern, variantEnums(entity, named)) }
    : { kind: 'members', members: instances };
}

/** What `namedSelection` selects: members, or why it selects none. */
export type NamedSelection =
  | { readonly kind: 'members'; readonly members: readonly Type[] }
  | { readonly kind: 'arity'; readonly declared: number }
  | { readonly kind: 'outsideUnion' }
  | { readonly kind: 'open' };

/** Why a name selects nothing (`namedSelection`), reported at the name `at` writes. */
export function selectionRefused(
  selection: Exclude<NamedSelection, { readonly kind: 'members' }>,
  at: { readonly span: AnchoredSpan; readonly name: string; readonly given: number },
): Diagnostic<AnchoredSpan> {
  switch (selection.kind) {
    case 'arity':
      return checkerDiagnostics.typeArgumentCount(at.span, at.name, selection.declared, at.given);
    case 'outsideUnion':
      return checkerDiagnostics.typeArgumentsOutsideUnion(at.span, at.name);
    case 'open':
      return checkerDiagnostics.genericDowncast(at.span, at.name);
    default: {
      const unhandled: never = selection;
      return unhandled;
    }
  }
}

/**
 * How many type arguments what a pattern names takes, as a message says: its declaration's, or a
 * variant's enum's, the first of `enums` (`variantEnums`).
 */
function typeParameterCount(pattern: PatternType, enums: readonly GenericDeclaration[]): number {
  if (pattern.kind === 'generic' || pattern.kind === 'genericAlias') {
    return pattern.declaration.typeParameters.length;
  }
  return enums[0]?.typeParameters.length ?? 0;
}

/**
 * The enums a pattern naming `entity` means a variant of: a qualified variant's own enum, whatever
 * is matched, or the enums among `owners`, the members having a variant of that name, for a bare
 * one; none for an entity naming no variant.
 */
function variantEnums(entity: Entity, owners: readonly Type[]): readonly GenericDeclaration[] {
  switch (entity.kind) {
    case 'variant':
      return [entity.enum];
    case 'variants':
      return [
        ...new Set(
          owners.flatMap((owner) => (owner.kind === 'nominal' ? [owner.entity.declaration] : [])),
        ),
      ];
    default:
      return [];
  }
}

/**
 * The type arguments `type` instantiates the generic `declaration` with, a nominal type's, or what
 * a recursive type it is unfolds to (§4.6); undefined when it instantiates `declaration` in
 * neither.
 */
function instanceOf(type: Type, declaration: GenericDeclaration): readonly Type[] | undefined {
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
 * members of that many, an array pattern the `Array` members, a `struct{…}` pattern the shape
 * members having each of its `fields`.
 */
type PatternKind =
  | { readonly kind: 'tuple'; readonly count: number }
  | { readonly kind: 'array' }
  | { readonly kind: 'shape'; readonly fields: readonly string[] };

/**
 * The members a pattern of `pattern`'s kind selects, as `PatternKind` says, each read as it is taken
 * apart (`outerLayoutOf`): a recursive type as what it unfolds to (§4.6), a difference as its left side.
 */
export function kindMembers(
  checker: Pick<Checker, 'wellKnownType' | 'typeRules'>,
  pattern: PatternKind,
  members: readonly Type[],
): readonly Type[] {
  return members.filter((member) => isOfKind(checker, pattern, outerLayoutOf(member)));
}

function isOfKind(
  checker: Pick<Checker, 'wellKnownType'>,
  pattern: PatternKind,
  member: Type,
): boolean {
  switch (pattern.kind) {
    case 'tuple':
      return tupleElements(member)?.length === pattern.count;
    case 'array':
      return arrayElement(checker, member) !== undefined;
    default:
      return (
        member.kind === 'anonymous' &&
        pattern.fields.every((name) => member.fields.some((field) => field.name === name))
      );
  }
}
