/**
 * What a type meets by what it is (§8.1, §8.2): the constraints of a type parameter, of an `any`
 * type, and of the types computed from types not known yet. Its requirements
 * (../../resolution/conformance/known-requirements.ts), associated types (associated-types.ts) and
 * fields (fields/) are read through them. One home for these, since each answer of a computed type
 * is read from what the type it is computed from meets.
 *
 * - `T.Data` (§5.2) meets the bound of every requirement of `Data` among what `T` meets
 *   (`type Data is C`). Inside a trait, `Self` meets the trait itself. A union or an `any` type has
 *   none: only a type's own declaration declares one.
 * - `S["meta"]` (§8.1) meets what the entries of `S`'s struct constraints ask of that field; on a
 *   known struct it is the field's type, and an entry asking an exact type gives that type.
 */

import { distinctItems } from '../../../../foundation/structures/equality.ts';
import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type {
  AssociatedType,
  RequiredAssociatedType,
} from '../../../syntax/declarations/associated-types.ts';
import { nameDeclaredBy } from '../../../syntax/declarations/associated-types.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { sameConstraint } from '../identity/identity.ts';
import { substituteStructConstraint } from '../parts/struct-constraint.ts';
import { constraintOn, substituteConstraint } from '../parts/substitution.ts';
import { isOpaque } from '../type/computed-types.ts';
import type { EntryRule, StructConstraintModel } from '../type/fields/struct-constraint-model.ts';
import type { TraitBound, Type, TypeParameterType, VariableType } from '../type/index.ts';
import { parameterType, standingTypeParameterOf } from '../type/index.ts';
import { askGuaranteed, type Guaranteed } from '../type/value-guarantees.ts';
import { constraintSubstitution } from './constraints/index.ts';
import { requiredAssociatedTypes } from './constraints/required-members.ts';
import { FieldBounds } from './fields/field-bounds.ts';
import { mappedFields } from './fields/mapped-fields.ts';
import { keyMembers } from './fields/struct-keys.ts';

/**
 * The constraints `type` meets by what it is, each with `Self` the type itself: a type parameter's,
 * an `any` type's, a computed type's (the module's banner), and those of each type a value of a
 * meet or a difference is a value of (Rule 6, `askGuaranteed`), bounds of what the value is at
 * least, each once, so `A & B`, both `is Stringable`, meets `Stringable` once; none for any other
 * type.
 */
export function knownConstraints(checker: CheckerContext, type: Type): readonly TraitBound[] {
  return askGuaranteed(
    type,
    (part) => handlerOf(constraintsByKind, part)(checker, part, type),
    (answers) => distinctItems(answers.flat(), sameConstraint),
  );
}

/**
 * The struct constraints `type` meets by what it is (`structConstraintsByKind`); a meet's are its
 * parts', bounds, never its own exact type (types/type/value-guarantees.ts `valueLayoutOf`).
 */
export function structConstraintsOn(
  checker: CheckerContext,
  type: Type,
): readonly StructConstraintModel[] {
  return askGuaranteed(
    type,
    (part) => handlerOf(structConstraintsByKind, part)(checker, part),
    (answers) => answers.flat(),
  );
}

/** The established and remaining fields of the bounds on a type, when they require a struct. */
export function fieldBoundsOf(checker: CheckerContext, type: Type): FieldBounds | undefined {
  const models = structConstraintsOn(checker, type);
  return models.length === 0 ? undefined : new FieldBounds(models);
}

/** A type that meets nothing by what it is: a known type meets what its witnesses make it. */
const meetsNothing = (): readonly never[] => [];

const noDeclaredBounds = {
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

/** What a type parameter, or a variable standing for one, is declared to meet. */
const parameterConstraints = (
  checker: CheckerContext,
  type: TypeParameterType | VariableType,
): readonly TraitBound[] => {
  const parameter = standingTypeParameterOf(type);
  return parameter === undefined ? [] : checker.constraintsOf(parameter);
};

/**
 * The constraints a value of each kind of type meets by what it is (`knownConstraints`), `Self`
 * bound to `self`, the type the value has: an `any` type's traits and a field's asked traits are
 * written over `Self`, while a type parameter's name it already. A meet's or a difference's are
 * its parts' (`askGuaranteed`).
 */
const constraintsByKind: Handlers<CheckerContext, Guaranteed, [self: Type], readonly TraitBound[]> =
  {
    any: (checker, type, self) =>
      type.constraints.map((constraint) => constraintOn(constraint, self, checker.typeRules)),
    parameter: parameterConstraints,
    variable: parameterConstraints,
    associated: (checker, type) => boundsOf(checker, type).traits,
    field: (checker, type, self) =>
      entryRules(checker, type).flatMap((rule) =>
        rule.kind === 'meets'
          ? checker.entryTraitsOf(rule).map((trait) => constraintOn(trait, self, checker.typeRules))
          : [],
      ),
    ...noDeclaredBounds,
    mapped: meetsNothing,
  };

/**
 * The struct constraints a value of each kind of type meets by what it is (`structConstraintsOn`):
 * a type parameter's, with the one a `for` over its fields meets it by, a computed type's, a mapped
 * type's by its anonymous struct. A meet's or a difference's are its parts' (`askGuaranteed`).
 */
const structConstraintsByKind: Handlers<
  CheckerContext,
  Guaranteed,
  [],
  readonly StructConstraintModel[]
> = {
  parameter: (checker, type) => {
    const parameter = standingTypeParameterOf(type);
    return [
      ...(parameter === undefined ? [] : checker.structConstraintsOf(parameter)),
      ...(type.meeting === undefined ? [] : [type.meeting.constraint]),
    ];
  },
  variable: (checker, type) => {
    const parameter = standingTypeParameterOf(type);
    return parameter === undefined ? [] : checker.structConstraintsOf(parameter);
  },
  associated: (checker, type) => boundsOf(checker, type).structs,
  field: (checker, type) =>
    entryRules(checker, type).flatMap((rule) => (rule.kind === 'meets' ? rule.structs : [])),
  mapped: (checker, type) => [
    mappedFields(checker, type).constraint((value) => fieldRule(checker, value)),
  ],
  any: meetsNothing,
  ...noDeclaredBounds,
};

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
      others.every((each) =>
        each.some((other) => nameDeclaredBy(other).text === nameDeclaredBy(declared).text),
      ),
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
  return fieldBoundsOf(checker, type.of)?.rulesAt(checker, type.key) ?? [];
}

/**
 * A trait's requirement of an associated type, as a constraint on the type requiring it states it.
 */
interface DeclaringConstraint {
  readonly constraint: TraitBound;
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
      .filter((each) => each.binder.name.text === name)
      .map((requirement) => ({ constraint, requirement })),
  );
}

/**
 * The constraints `of` meets, as its associated types are found: inside a trait, `Self` meets it.
 */
function constraintsDeclaring(checker: CheckerContext, of: Type): readonly TraitBound[] {
  return of.kind === 'parameter' && of.declaration.kind === 'TraitDeclaration'
    ? [selfConstraint(of.declaration)]
    : knownConstraints(checker, of);
}

/** A trait as its own `Self` meets it: with its own type parameters as its arguments. */
function selfConstraint(trait: TraitBound['trait']): TraitBound {
  const parameters = trait.typeParameters.filter((each) => each.kind === 'TypeBinder');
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
