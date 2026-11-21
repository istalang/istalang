/**
 * What a type meets by what it is (§8.1, §8.2): the constraints of a type parameter, of an `any`
 * type, and of the types computed from types not known yet. Its requirements (known-requirements.ts),
 * associated types (associated-types.ts) and fields (known-fields.ts) are read through them. One
 * home for these, since each answer of a computed type is read from what the type it is computed
 * from meets.
 *
 * - `T.Data` (§5.2) meets the bound of every requirement of `Data` among what `T` meets
 *   (`type Data is C`). Inside a trait, `Self` meets the trait itself. A union or an `any` type has
 *   none: only a type's own declaration declares one.
 * - `S["meta"]` (§8.1) meets what the entries of `S`'s struct constraints ask of that field; on a
 *   known struct it is the field's type, and an entry asking an exact type gives that type.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { AssociatedType, RequiredAssociatedType } from '../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { unionOf } from '../algebra/index.ts';
import { substituteStructConstraint } from '../parts/struct-constraint.ts';
import { constraintOn, substitute, substituteConstraint } from '../parts/substitution.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { isOpaque } from '../type/computed-types.ts';
import { inFieldOrder } from '../type/field-order.ts';
import type { Constraint, Type, TypeParameterType, VariableType } from '../type/index.ts';
import { keyParameter, membersOf, parameterType, typeParameterOf } from '../type/index.ts';
import { isPrimitive, literalType } from '../type/primitives.ts';
import type { EntryRule, StructConstraintModel } from '../type/struct-constraint-model.ts';
import { guaranteedTypesOf } from '../type/value-guarantees.ts';
import { commonRules } from './common-entry-rules.ts';
import { constraintSubstitution, requiredAssociatedTypes } from './constraints.ts';

/**
 * The constraints `type` meets by what it is, each with `Self` the type itself: a type parameter's,
 * an `any` type's, a computed type's (the module's banner), and those of each type a value of a
 * meet or a difference is a value of (Rule 6); none for any other type.
 */
export function knownConstraints(checker: CheckerContext, type: Type): readonly Constraint[] {
  return handlerOf(constraintsByKind, type)(checker, type, type);
}

/** The struct constraints `type` meets by what it is (`structConstraintsByKind`). */
export function structConstraintsOn(
  checker: CheckerContext,
  type: Type,
): readonly StructConstraintModel[] {
  return handlerOf(structConstraintsByKind, type)(checker, type);
}

/** A type that meets nothing by what it is: a known type meets what its witnesses make it. */
const meetsNothing = (): readonly never[] => [];

/** What a type parameter, or a variable standing for one, is declared to meet. */
const parameterConstraints = (
  checker: CheckerContext,
  type: TypeParameterType | VariableType,
): readonly Constraint[] => {
  const parameter = typeParameterOf(type);
  return parameter === undefined ? [] : checker.constraintsOf(parameter);
};

/**
 * The constraints a value of each kind of type meets by what it is (`knownConstraints`), `Self`
 * bound to `self`, the type the value has: an `any` type's traits and a field's asked traits are
 * written over `Self`, while a type parameter's name it already.
 */
const constraintsByKind: Handlers<CheckerContext, Type, [self: Type], readonly Constraint[]> = {
  any: (checker, type, self) =>
    type.constraints.map((constraint) => constraintOn(constraint, self, checker.typeRules)),
  parameter: parameterConstraints,
  variable: parameterConstraints,
  associated: (checker, type) => boundsOf(checker, type).traits,
  field: (checker, type, self) =>
    entryRules(checker, type).flatMap((rule) =>
      rule.kind === 'meets'
        ? rule.traits.map((trait) => constraintOn(trait, self, checker.typeRules))
        : [],
    ),
  meet: (checker, type, self) => guaranteedConstraints(checker, type, self),
  difference: (checker, type, self) => guaranteedConstraints(checker, type, self),
  primitive: meetsNothing,
  literal: meetsNothing,
  nominal: meetsNothing,
  anonymous: meetsNothing,
  tuple: meetsNothing,
  function: meetsNothing,
  union: meetsNothing,
  keys: meetsNothing,
  mapped: meetsNothing,
  match: meetsNothing,
  recursive: meetsNothing,
  error: meetsNothing,
};

/** What each type a value of `type` is a value of meets (Rule 6), `Self` bound to `self`. */
function guaranteedConstraints(
  checker: CheckerContext,
  type: Type,
  self: Type,
): readonly Constraint[] {
  return guaranteedTypesOf(type).flatMap((each) =>
    handlerOf(constraintsByKind, each)(checker, each, self),
  );
}

/**
 * The struct constraints a value of each kind of type meets by what it is (`structConstraintsOn`):
 * a type parameter's, with the one a `for` over its fields meets it by, a computed type's, a mapped
 * type's by its shape, and those of each type a value of a meet or a difference is a value of.
 */
const structConstraintsByKind: Handlers<
  CheckerContext,
  Type,
  [],
  readonly StructConstraintModel[]
> = {
  parameter: (checker, type) => {
    const parameter = typeParameterOf(type);
    return [
      ...(parameter === undefined ? [] : checker.structConstraintsOf(parameter)),
      ...(type.meeting === undefined ? [] : [type.meeting.constraint]),
    ];
  },
  variable: (checker, type) => {
    const parameter = typeParameterOf(type);
    return parameter === undefined ? [] : checker.structConstraintsOf(parameter);
  },
  associated: (checker, type) => boundsOf(checker, type).structs,
  field: (checker, type) =>
    entryRules(checker, type).flatMap((rule) => (rule.kind === 'meets' ? rule.structs : [])),
  mapped: (checker, type) => [mappedStructConstraint(checker, type)],
  meet: (checker, type) => guaranteedStructConstraints(checker, type),
  difference: (checker, type) => guaranteedStructConstraints(checker, type),
  any: meetsNothing,
  primitive: meetsNothing,
  literal: meetsNothing,
  nominal: meetsNothing,
  anonymous: meetsNothing,
  tuple: meetsNothing,
  function: meetsNothing,
  union: meetsNothing,
  keys: meetsNothing,
  match: meetsNothing,
  recursive: meetsNothing,
  error: meetsNothing,
};

/** The struct constraints of each type a value of `type` is a value of (Rule 6). */
function guaranteedStructConstraints(
  checker: CheckerContext,
  type: Type,
): readonly StructConstraintModel[] {
  return guaranteedTypesOf(type).flatMap((each) => structConstraintsOn(checker, each));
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
