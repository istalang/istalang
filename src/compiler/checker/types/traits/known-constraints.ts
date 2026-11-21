/**
 * What a type meets by what it is (§8.1, §8.2): the constraints of a type parameter, of an `any`
 * type, and of the types computed from types not known yet, and through them its requirements and
 * associated types; its fields are read through them too (known-fields.ts). One home for these,
 * since each answer of a computed type is read from what the type it is computed from meets.
 *
 * - `T.Data` (§5.2) is one type, meeting the bound of every requirement of `Data` among what `T`
 *   meets (`type Data is C`); on a known type it is that type's own associated type, an alias
 *   substituted for the type's arguments. Inside a trait, `Self` meets the trait itself. A union or
 *   an `any` type has none: only a type's own declaration declares one. One whose body is no type
 *   `match` and reaches itself again while expanded can't be a type (§5.2): it and every one on
 *   the cycle back to it is the error type carrying it, where it would otherwise expand without
 *   end, however it is reached (types/parts/substitution.ts), which each instantiation reaching it
 *   reports (resolution/type-matches/reduction-requirements.ts).
 * - `S["meta"]` (§8.1) meets what the entries of `S`'s struct constraints ask of that field; on a
 *   known struct it is the field's type, and an entry asking an exact type gives that type.
 * - A requirement on a type parameter or an `any` type is numbered by constraint and function
 *   (`ConstraintRequirement`); on a computed type it is the trait as `any` takes it, its witness
 *   chosen once an instantiation makes the type known (`ComputedRequirement`).
 */

import { withPushed } from '../../../../foundation/structures/stack.ts';
import type {
  AssociatedType,
  RequiredAssociatedType,
  TypeParameter,
} from '../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { searchSite } from '../../contexts/use-site.ts';
import type { RequirementOrigin } from '../../surface/resolved-call.ts';
import { unionOf } from '../algebra/index.ts';
import { sameConstraint, sameNormalForm } from '../identity/identity.ts';
import { typeKeys } from '../identity/type-keys.ts';
import { substituteStructConstraint } from '../parts/struct-constraint.ts';
import {
  constraintOn,
  substitute,
  substituteConstraint,
  substitutionFor,
} from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { aliasedAs } from '../type/alias-uses.ts';
import { type ComputedType, isMatchAlias, isOpaque } from '../type/computed-types.ts';
import { inFieldOrder } from '../type/field-order.ts';
import type { AnyType, Constraint, MeetType, Type } from '../type/index.ts';
import { keyParameter, membersOf, parameterType, typeParameterOf } from '../type/index.ts';
import { errorType, isPrimitive, literalType } from '../type/primitives.ts';
import type { EntryRule, StructConstraintModel } from '../type/struct-constraint-model.ts';
import { aliasInstance } from '../written/type-match.ts';
import { constraintsImply } from './constraint-implication.ts';
import {
  computedRequirement,
  constraintSubstitution,
  type Requirement,
  requiredAssociatedTypes,
  requiredFunctions,
  traitAsAny,
} from './constraints.ts';

/**
 * The constraints `type` meets by what it is, each with `Self` the type itself: a type parameter's,
 * an `any` type's, a computed type's (the module's banner), each part's of a meet; none for any
 * other type.
 */
export function knownConstraints(checker: CheckerContext, type: Type): readonly Constraint[] {
  switch (type.kind) {
    case 'any':
      return type.constraints.map((constraint) =>
        constraintOn(constraint, type, checker.typeRules),
      );
    case 'parameter':
    case 'variable': {
      const parameter = typeParameterOf(type);
      return parameter === undefined ? [] : checker.constraintsOf(parameter);
    }
    case 'associated':
      return boundsOf(checker, type).traits;
    case 'meet':
      // A value of a meet is a value of each part, so it meets what each does (Rule 6).
      return type.parts.flatMap((part) =>
        part.kind === 'any'
          ? part.constraints.map((constraint) => constraintOn(constraint, type, checker.typeRules))
          : knownConstraints(checker, part),
      );
    case 'field':
      return entryRules(checker, type).flatMap((rule) =>
        rule.kind === 'meets'
          ? rule.traits.map((trait) => constraintOn(trait, type, checker.typeRules))
          : [],
      );
    default:
      return [];
  }
}

/** The struct constraints `type` meets by what it is: a type parameter's or a computed type's. */
export function structConstraintsOn(
  checker: CheckerContext,
  type: Type,
): readonly StructConstraintModel[] {
  switch (type.kind) {
    case 'parameter':
    case 'variable': {
      const parameter = typeParameterOf(type);
      const meeting = type.kind === 'parameter' ? type.meeting : undefined;
      return [
        ...(parameter === undefined ? [] : checker.structConstraintsOf(parameter)),
        ...(meeting === undefined ? [] : [meeting.constraint]),
      ];
    }
    case 'associated':
      return boundsOf(checker, type).structs;
    case 'field':
      return entryRules(checker, type).flatMap((rule) =>
        rule.kind === 'meets' ? rule.structs : [],
      );
    case 'mapped':
      return [mappedStructConstraint(checker, type)];
    default:
      return [];
  }
}

/**
 * The struct constraint a mapped struct type whose keys aren't known yet meets by its shape
 * (§5.2): it is a struct type, each field its braces or a known key name has that field's type,
 * and each other field has its value for one of the keys not known yet: that type, or what it is
 * known to meet, unless the value differs from key to key in a way known only per instantiation.
 */
function mappedStructConstraint(
  checker: CheckerContext,
  type: Extract<Type, { readonly kind: 'mapped' }>,
): StructConstraintModel {
  const rules = checker.typeRules;
  const keys = membersOf(type.keys);
  const names = keys.flatMap((key) =>
    key.kind === 'literal' && typeof key.value === 'string' ? [key.value] : [],
  );
  const named = inFieldOrder([
    ...type.named.map((field) => ({ name: field.name, rule: fieldRule(checker, field.type) })),
    ...names.map((name) => ({
      name,
      rule: fieldRule(checker, rules.fieldType(type, literalType(name))),
    })),
  ]);
  const otherKeys = unionOf(
    keys.filter((key) => !(key.kind === 'literal' && typeof key.value === 'string')),
    rules,
  );
  if (isPrimitive(otherKeys, 'Never')) {
    return { named, others: undefined };
  }
  const { parameter } = type;
  const value = substitute(
    type.value,
    new Map([[parameter, keyParameter(parameter, otherKeys)]]),
    rules,
  );
  const varies = openKeysIn(value).includes(parameter) && !isOpaque(value);
  return { named, others: varies ? undefined : fieldRule(checker, value) };
}

/** What a field of type `type` meets: that type, or, not known yet, what it is known to meet. */
function fieldRule(checker: CheckerContext, type: Type): EntryRule {
  return isOpaque(type)
    ? {
        kind: 'meets',
        traits: knownConstraints(checker, type),
        structs: structConstraintsOn(checker, type),
      }
    : { kind: 'type', type };
}

/**
 * Every function the constraints on `on` require: on a type parameter, on an `any` type, where
 * each is the function its value's own type meets it with (§8.3), or on a type computed from
 * types not known yet or a meet of one, each the function the type an instance makes it meets it
 * with.
 */
export function requirementsOn(
  checker: CheckerContext,
  on: TypeParameter | AnyType | ComputedType | MeetType,
): readonly Requirement[] {
  const type = on.kind === 'TypeParameter' ? parameterType(on) : on;
  return knownConstraints(checker, type).flatMap((constraint, constraintIndex) => {
    if (on.kind !== 'TypeParameter' && on.kind !== 'any' && on.kind !== 'meet') {
      return requiredFunctions(constraint.trait).map((declaration, member) =>
        computedRequirement(constraint, on, { declaration, member }),
      );
    }
    const substitution = constraintSubstitution(constraint, type);
    return requiredFunctions(constraint.trait).map((declaration, member) => {
      const origin: RequirementOrigin =
        on.kind === 'meet'
          ? // A meet's instance may meet the trait only through its variance, as a union's
            // member may, so its call converts as theirs does (§8.2, §8.3).
            { kind: 'members', on, through: traitAsAny(constraint, type), member }
          : { kind: 'constraint', on, constraint: constraintIndex, member };
      return { declaration, substitution, origin };
    });
  });
}

/**
 * The associated type `name` of `of` (§5.2): a known nominal type's own, its declaration's alias
 * substituted for the type's arguments and written through it; on a type not known yet, the opaque
 * type naming it when one of its constraints requires it; `Never`'s is `Never`, which has no value
 * to give one (§8.2); else the error type.
 */
export function associatedTypeOf(
  checker: CheckerContext,
  of: Type,
  name: string,
  underWay: Expansion[],
): Type {
  if (of.kind === 'error' || isPrimitive(of, 'Never')) {
    return of;
  }
  const declared = associatedDeclarationOf(checker, of, name);
  if (declared === undefined) {
    return errorType;
  }
  if (of.kind !== 'nominal' || declared.kind !== 'AssociatedType') {
    return { kind: 'associated', of, name };
  }
  const substitution = substitutionFor(of.entity.declaration.typeParameters, of.arguments);
  const aliased = checker.aliasedType(declared);
  const instance = () => aliasInstance(declared, aliased, substitution, checker.typeRules);
  const use = { kind: 'associated', of, name } as const;
  if (isMatchAlias(declared)) {
    // A type `match` body finds its own recursion as it reduces
    // (resolution/type-matches/type-matches.ts).
    return aliasedAs(instance(), use);
  }
  const failure: Type = { kind: 'error', unreduced: { use, cause: 'expandsItself' } };
  const key = `${typeKeys.typeKey(of)}.${name}`;
  const again = underWay.findIndex((each) => each.key === key);
  if (again >= 0) {
    for (const each of underWay.slice(again)) {
      each.reachesItself = true;
    }
    return failure;
  }
  const expansion: Expansion = { key, reachesItself: false };
  const type = withPushed(underWay, expansion, instance);
  return expansion.reachesItself ? failure : aliasedAs(type, use);
}

/**
 * An associated type being expanded (§5.2), by owner and name, and whether expanding it reached it
 * again: each one expanded between its two uses is on that cycle, so none of them is a type, while
 * one that only holds them is, an error type in place of each.
 */
export interface Expansion {
  readonly key: string;
  reachesItself: boolean;
}

/**
 * What declares each associated type `of` has (§5.2): a known nominal type's own, or the
 * requirements of the traits `of` meets; none for any other type.
 */
export function associatedDeclarationsOn(
  checker: CheckerContext,
  of: Type,
): readonly (AssociatedType | RequiredAssociatedType)[] {
  if (of.kind === 'nominal') {
    return of.entity.declaration.associatedTypes;
  }
  const fields = of.kind === 'field' ? keyedFieldTypes(checker, of.of, of.key) : undefined;
  if (fields !== undefined) {
    const [first = [], ...others] = fields.map((type) => associatedDeclarationsOn(checker, type));
    return first.filter((declared) =>
      others.every((each) => each.some((other) => other.name.text === declared.name.text)),
    );
  }
  return isOpaque(of)
    ? constraintsDeclaring(checker, of).flatMap(({ trait }) => requiredAssociatedTypes(trait))
    : [];
}

/**
 * The types of the fields a key not known yet may name in `of`, a struct type known already, so
 * its field's type is one of these per instantiation; undefined for any other `of`, or a key known.
 */
function keyedFieldTypes(
  checker: CheckerContext,
  of: Type,
  key: Type,
): readonly Type[] | undefined {
  if (isOpaque(of) || !isOpaque(key)) {
    return undefined;
  }
  const types = keyMembers(checker, key).map((member) =>
    member.kind === 'literal' && typeof member.value === 'string'
      ? checker.fieldNamed(of, member.value)?.member.type
      : undefined,
  );
  return types.every((type) => type !== undefined) ? types : undefined;
}

/**
 * The keys `key` may be, each one key: a union's members, a member parameter's union's, at any
 * depth (§8.1); anything else, itself.
 */
export function keyMembers(checker: CheckerContext, key: Type): readonly Type[] {
  return membersOf(key).flatMap((member) => {
    const union = checker.fitting.memberUnionOf(member);
    return union === undefined ? [member] : keyMembers(checker, union);
  });
}

/** What declares the associated type `name` of `of` (§5.2); undefined when it has none. */
function associatedDeclarationOf(
  checker: CheckerContext,
  of: Type,
  name: string,
): AssociatedType | RequiredAssociatedType | undefined {
  return associatedDeclarationsOn(checker, of).find((each) => each.name.text === name);
}

/**
 * What the struct constraints of a field's struct ask of it, by the key naming it: the entries
 * naming a literal key; for the other keys (a `KeysType`), the others' entries, since only a field
 * that is there has a type; for a key not known yet, what each of the keys it may be is asked
 * alike, by its traits (`commonRules`). None on a struct type known already, whose fields have
 * types of their own.
 */
export function entryRules(checker: CheckerContext, type: Type): readonly EntryRule[] {
  if (type.kind !== 'field') {
    return [];
  }
  const models = structConstraintsOn(checker, type.of);
  const rulesOf = (key: Type): readonly EntryRule[] => {
    if (key.kind === 'literal' && typeof key.value === 'string') {
      const name = key.value;
      return models.flatMap(
        (model) => model.named.find((entry) => entry.name === name)?.rule ?? [],
      );
    }
    if (key.kind === 'keys') {
      return models.flatMap((model) => model.others ?? []);
    }
    const members = keyMembers(checker, key);
    const [only] = members;
    if (members.length === 1 && only !== undefined) {
      return only === key ? [] : rulesOf(only);
    }
    return commonRules(checker, members.map(rulesOf));
  };
  return rulesOf(type.key);
}

/**
 * What each of several fields' rules asks, as one rule: the exact type every one of them gives,
 * when they all give the same one, so a key naming any of them reads and writes that type (§5.2 Key
 * types); else the traits any of them asks that every one of them meets (`rulesImply`), an exact
 * type by its own witnesses, so a call through the key finds a witness for each field.
 */
function commonRules(
  checker: CheckerContext,
  each: readonly (readonly EntryRule[])[],
): readonly EntryRule[] {
  const exact = each.map((rules) => rules.find((rule) => rule.kind === 'type'));
  const [shared] = exact;
  if (
    shared !== undefined &&
    exact.every((rule) => rule !== undefined && sameNormalForm(rule.type, shared.type))
  ) {
    return [shared];
  }
  const asked = each.flatMap((rules) =>
    rules.flatMap((rule) => (rule.kind === 'meets' ? rule.traits : [])),
  );
  const site = searchSite(checker);
  const meets = (type: Type, constraint: Constraint) =>
    checker.rootGoals.witnesses(site, { type, constraint, onValues: false }) !== undefined;
  const traits = asked.filter(
    (trait, index) =>
      asked.findIndex((other) => sameConstraint(other, trait)) === index &&
      each.every((rules) => rulesImply(checker, rules, trait, meets)),
  );
  return traits.length === 0 ? [] : [{ kind: 'meets', traits, structs: [] }];
}

/**
 * Whether a field asked every one of `given`, the rules entries ask of it, meets `trait`: as its
 * exact type meets it (`meets`), `Self` that type, since a call through the key runs its own
 * witness; else as the traits asked imply it (`constraintsImply`).
 */
export function rulesImply(
  checker: CheckerContext,
  given: readonly EntryRule[],
  trait: Constraint,
  meets: (type: Type, constraint: Constraint) => boolean,
): boolean {
  const exact = given.find((rule) => rule.kind === 'type');
  if (exact !== undefined) {
    return meets(exact.type, constraintOn(trait, exact.type, checker.typeRules));
  }
  const traits = given.flatMap((rule) => (rule.kind === 'meets' ? rule.traits : []));
  return constraintsImply(checker, traits, trait);
}

/**
 * A trait's requirement of an associated type, as a constraint on the type requiring it states it.
 */
interface DeclaringConstraint {
  readonly constraint: Constraint;
  readonly requirement: RequiredAssociatedType;
}

/**
 * Every requirement of an associated type `name` among the constraints `of` meets: `of.name` is
 * one type, meeting each one's bound. Inside a trait, `Self` meets the trait itself, with its own
 * parameters.
 */
export function requirementsDeclaring(
  checker: CheckerContext,
  of: Type,
  name: string,
): readonly DeclaringConstraint[] {
  return constraintsDeclaring(checker, of).flatMap((constraint) =>
    requiredAssociatedTypes(constraint.trait)
      .filter((each) => each.name.text === name)
      .map((requirement) => ({ constraint, requirement })),
  );
}

/**
 * The constraints `of` meets, as its associated types are found: inside a trait, `Self` meets it.
 */
function constraintsDeclaring(checker: CheckerContext, of: Type): readonly Constraint[] {
  return of.kind === 'parameter' && of.declaration.kind === 'TraitDeclaration'
    ? [selfConstraint(of.declaration)]
    : knownConstraints(checker, of);
}

/** A trait as its own `Self` meets it: with its own type parameters as its arguments. */
function selfConstraint(trait: Constraint['trait']): Constraint {
  const parameters = trait.typeParameters.filter((each) => each.kind === 'TypeParameter');
  return { trait, arguments: parameters.map(parameterType) };
}

/** The bounds every requirement of `type` states, as `type` meets them all. */
function boundsOf(checker: CheckerContext, type: Extract<Type, { kind: 'associated' }>) {
  const rules = checker.typeRules;
  const bounds = requirementsDeclaring(checker, type.of, type.name).map(
    ({ constraint, requirement }) => {
      const substitution = constraintSubstitution(constraint, type.of);
      const { traits, structs } = checker.associatedBoundsOf(requirement);
      return {
        traits: traits.map((trait) => substituteConstraint(trait, substitution, rules)),
        structs: structs.map((struct) => substituteStructConstraint(struct, substitution, rules)),
      };
    },
  );
  return {
    traits: bounds.flatMap((bound) => bound.traits),
    structs: bounds.flatMap((bound) => bound.structs),
  };
}
