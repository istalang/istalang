/**
 * What a type is known to meet by what it is (§8.1, §8.2, §8.3), as one condition
 * (types/conditions/condition/index.ts): the one dispatch every reader of a declared bound asks,
 * its traits, the union it is one member of and the shape its fields meet alike. A known type meets
 * nothing by what it is: it meets what its witnesses make it.
 *
 * - A type parameter, or a variable standing for one, meets its declared condition, the shape a
 *   struct case's subject meets (§4.6), and the keys it carries in place of its declared union.
 * - `T.Data` (§5.2) meets the condition of every requirement of `Data` among what `T` meets. Inside
 *   a trait, `Self` meets the trait itself. A union or an `any` type has none: only a type's own
 *   declaration declares one.
 * - `S["meta"]` (§8.1) meets what `S`'s shape asks of the field its key names (`entryAt`), its
 *   traits met by the field's type; under a union condition, what each alternative asks of it, as
 *   one `or` (`fieldConditionOf`, proposal 22 decision 35). A mapped type meets the shape of its
 *   fields.
 * - A meet or a difference meets what each type a value of it is a value of meets (Rule 6,
 *   `askGuaranteed`), so `A & B`, both `is Stringable`, meets `Stringable` once.
 * - A key not known yet names one of several fields: it reads what each of them asks, or over a
 *   known struct is, in common (common-conditions.ts), so a key naming any of them reads and calls
 *   alike, and has the associated types every one of them has.
 */

import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import type {
  AssociatedType,
  RequiredAssociatedType,
} from '../../../../syntax/declarations/associated-types.ts';
import { nameDeclaredBy } from '../../../../syntax/declarations/index.ts';
import type { CheckerContext } from '../../../contexts/context.ts';
import {
  alternativesOf,
  conditionChanged,
  conditionOf,
  eitherOf,
  shapeOnSubject,
  substituteCondition,
  unconstrained,
} from '../../conditions/condition/index.ts';
import {
  guaranteedBy,
  isMistaken,
  shapeEntryOf,
  typeBoundOf,
} from '../../conditions/reading/guarantees.ts';
import { traitBoundOn } from '../../parts/substitution.ts';
import { isOpaque, opaqueKeysOf } from '../../type/computed/computed-types.ts';
import type { Condition, ConditionStage, Shape } from '../../type/conditions/conditions.ts';
import type { TraitBound, Type, TypeParameterType, VariableType } from '../../type/index.ts';
import { standingTypeParameterOf } from '../../type/index.ts';
import { keyName } from '../../type/literals.ts';
import { errorType } from '../../type/primitives.ts';
import { isTrait } from '../../type/traits/trait.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { askGuaranteed, type Guaranteed } from '../../type/value-guarantees.ts';
import { mappedFields } from '../fields/mapped-fields.ts';
import { keyMembers } from '../fields/struct-keys.ts';
import { selfBoundOf, traitBoundSubstitution } from '../trait-bounds/index.ts';
import { requirementsOf } from '../trait-record.ts';
import {
  candidatesCondition,
  commonCondition,
  fieldCandidates,
  keyedCandidates,
  kindedShape,
} from './common-conditions.ts';
import { anyCondition, conditionNarrowed } from './narrowed-conditions.ts';

/** What `type` meets by what it is, each trait's `Self` the type itself (the banner). */
export function knownOf(checker: CheckerContext, type: Type): Condition {
  return known({ checker, stage: 'whole' }, type);
}

/**
 * What `type` meets by what it is, to its bounds' stage (`ConditionStage`): its union and traits,
 * all a set question or a member union reads (`TypeRules.knownBoundsOf`).
 */
export function knownBoundsOf(checker: CheckerContext, type: Type): Condition {
  return known({ checker, stage: 'bounds' }, type);
}

/** How a type's condition is known: to which stage its declarations' conditions are read. */
interface Knowing {
  readonly checker: CheckerContext;
  readonly stage: ConditionStage;
}

function known(knowing: Knowing, type: Type): Condition {
  const { checker } = knowing;
  return askGuaranteed(
    type,
    (part) => handlerOf(knownByKind, part)(knowing, part, type),
    (answers) =>
      answers.length === 1 && answers[0] !== undefined
        ? answers[0]
        : conditionOf(answers, checker.typeRules),
  );
}

/** The shape `type` is known to store; undefined where it is known to require none. */
export function knownShapeOf(checker: CheckerContext, type: Type): Shape | undefined {
  return guaranteedBy(knownOf(checker, type)).shape;
}

/** The traits `type` is known to meet, each with `Self` the type itself. */
export function knownTraitsOf(checker: CheckerContext, type: Type): readonly TraitBound[] {
  return guaranteedBy(knownOf(checker, type)).traits;
}

/** A type that meets nothing by what it is. */
const meetsNothing = (): Condition => unconstrained;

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

/**
 * What a type parameter, or a variable standing for one, is declared to meet, a condition written
 * at a nested position included, ranging over the keys it carries where it carries them, with the
 * shape a struct case's subject meets.
 */
function parameterCondition(knowing: Knowing, type: TypeParameterType | VariableType): Condition {
  const { checker } = knowing;
  const declared = writtenConditionOf(knowing, type);
  const ranged =
    type.memberOf === undefined ? declared : ranging(declared, type.memberOf, checker.typeRules);
  const meeting = type.kind === 'parameter' && knowing.stage === 'whole' ? type.meeting : undefined;
  return meeting === undefined ? ranged : conditionOf([ranged, meeting], checker.typeRules);
}

/** What `type`'s parameter is written to meet: its binder's condition, or a nested position's. */
function writtenConditionOf(
  { checker, stage }: Knowing,
  type: TypeParameterType | VariableType,
): Condition {
  if (type.kind === 'parameter' && type.declaration.kind === 'NestedCondition') {
    return checker.nestedConditionOf(type.declaration, stage);
  }
  const parameter = standingTypeParameterOf(type);
  return parameter === undefined ? unconstrained : checker.conditionOf(parameter, stage);
}

const knownByKind: Handlers<Knowing, Guaranteed, [self: Type], Condition> = {
  difference: (knowing, type) =>
    conditionNarrowed(knowing.checker, known(knowing, type.of), type.minus),
  any: ({ checker }, type, self) => anyCondition(type, self, checker.typeRules),
  parameter: parameterCondition,
  variable: parameterCondition,
  associated: associatedCondition,
  field: ({ checker }, type, self) =>
    onSubject(entryConditionOf(checker, type), self, checker.typeRules),
  mapped: ({ checker }, type) => {
    const shape = mappedFields(checker, type).shape((value) =>
      isOpaque(value)
        ? knownOf(checker, value)
        : conditionOf([{ exactly: value }], checker.typeRules),
    );
    return kindedShape(checker, shape);
  },
  ...noDeclaredBounds,
  // A struct spreading a type not known yet is known by its row (§5.2).
  nominal: (knowing, type) => {
    const open = knowing.checker.openSpreadOf(type);
    return open === undefined ? unconstrained : known(knowing, open.row);
  },
};

/**
 * What the shape of a field's struct asks of it, by the key naming it (`entryAt`); unconstrained for
 * any type but a field of a struct type not known yet.
 */
export function entryConditionOf(checker: CheckerContext, type: Type): Condition {
  return type.kind === 'field'
    ? (fieldConditionOf(checker, type.of, type.key) ?? unconstrained)
    : unconstrained;
}

/**
 * What the field `key` names in `of` meets: where it is one of several types per instantiation
 * (`keyedCandidates`), what they have in common; else what `of`'s known condition asks of
 * it: its shape's entry (`entryAt`), undefined for a name it doesn't name; under a union condition
 * (proposal 22 decision 35), each alternative's, as one `or`, where every one names the field, by a
 * shape's entry or as the field of the type it is within; undefined where one names none.
 */
export function fieldConditionOf(
  checker: CheckerContext,
  of: Type,
  key: Type,
): Condition | undefined {
  const candidates = fieldCandidates(checker, of, key);
  if (candidates !== undefined) {
    return candidatesCondition(checker, candidates);
  }
  const shape = knownShapeOf(checker, of);
  if (shape !== undefined) {
    const name = keyName(key);
    const named = name === undefined || shapeEntryOf(shape, name) !== undefined;
    return named ? entryAt(checker, shape, key) : undefined;
  }
  const entries = alternativesOf(knownOf(checker, of)).map((alternative) =>
    alternativeEntryAt(checker, alternative, key),
  );
  return entries.length > 0 && entries.every((entry) => entry !== undefined)
    ? eitherOf(entries, checker.typeRules)
    : undefined;
}

/** What one alternative of a union condition asks of the field `key` names (`fieldConditionOf`). */
function alternativeEntryAt(
  checker: CheckerContext,
  alternative: Condition,
  key: Type,
): Condition | undefined {
  const { shape } = guaranteedBy(alternative);
  const name = keyName(key);
  if (shape !== undefined) {
    return name === undefined ? undefined : shapeEntryOf(shape, name)?.condition;
  }
  const bound = typeBoundOf(alternative);
  const field = bound === undefined ? undefined : checker.typeRules.fieldType(bound, key);
  return field === undefined ? undefined : conditionOf([{ within: field }], checker.typeRules);
}

/**
 * What `shape` asks of the field `key` names: the entry naming a literal key; for the other keys (a
 * `KeysType`), the others' entry, since only a field that is there has a type; for a key not known
 * yet, what each of the keys it may be is asked in common (`commonCondition`). A mistaken shape's
 * fields are all of the error type.
 */
function entryAt(checker: CheckerContext, shape: Shape, key: Type): Condition {
  if (isMistaken(shape)) {
    return exactlyError(checker);
  }
  const name = keyName(key);
  if (name !== undefined) {
    return shapeEntryOf(shape, name)?.condition ?? unconstrained;
  }
  const opaque = opaqueKeysOf(key);
  if (opaque !== undefined) {
    // Keys no entry names (`keyof(S) - "id"` beside `id`); `keyof(S)` whole may be any field.
    const others = shape.others ?? unconstrained;
    const left = new Set(opaque.minus.flatMap((each) => keyName(each) ?? []));
    const entries = shape.entries.filter((entry) => !left.has(entry.field));
    return entries.length === 0
      ? others
      : commonCondition(checker, [others, ...entries.map((entry) => entry.condition)]);
  }
  const members = keyMembers(checker, key);
  const [only] = members;
  if (members.length === 1 && only !== undefined) {
    return only === key ? unconstrained : entryAt(checker, shape, only);
  }
  return commonCondition(
    checker,
    members.map((member) => entryAt(checker, shape, member)),
  );
}

function exactlyError(checker: CheckerContext): Condition {
  return conditionOf([{ exactly: errorType }], checker.typeRules);
}

/**
 * What declares each associated type `of` has (§5.2): a known nominal type's own, those every type
 * it may be declares (`keyedCandidates`), or the requirements of the traits `of` meets; none for
 * any other type.
 */
export function associatedDeclarationsOn(
  checker: CheckerContext,
  of: Type,
): readonly (AssociatedType | RequiredAssociatedType)[] {
  if (of.kind === 'nominal') {
    return of.entity.declaration.associatedTypes;
  }
  const candidates = keyedCandidates(checker, of);
  if (candidates !== undefined) {
    const [first = [], ...others] = candidates.map((type) =>
      associatedDeclarationsOn(checker, type),
    );
    return first.filter((declared) =>
      others.every((each) =>
        each.some((other) => nameDeclaredBy(other).text === nameDeclaredBy(declared).text),
      ),
    );
  }
  return isOpaque(of)
    ? traitBoundsDeclaring(checker, of).flatMap(({ trait }) =>
        requirementsOf(checker.traitRecordOf(trait), 'associated').map(
          ({ declaration }) => declaration,
        ),
      )
    : [];
}

/**
 * A trait's requirement of an associated type, as a trait bound on the type requiring it states it.
 */
interface DeclaringTraitBound {
  readonly traitBound: TraitBound;
  readonly requirement: RequiredAssociatedType;
}

/**
 * Every requirement of an associated type `name` among the trait bounds `of` meets: `of.name` is
 * one type, meeting each one's condition. Inside a trait, `Self` meets the trait itself, with its
 * own parameters.
 */
function requirementsDeclaring(
  checker: CheckerContext,
  of: Type,
  name: string,
): readonly DeclaringTraitBound[] {
  return traitBoundsDeclaring(checker, of).flatMap((traitBound) =>
    requirementsOf(checker.traitRecordOf(traitBound.trait), 'associated')
      .filter((each) => each.name === name)
      .map(({ declaration }) => ({ traitBound, requirement: declaration })),
  );
}

/**
 * The trait bounds `of` meets, as its associated types are found: inside a trait, `Self` meets it
 * and what it extends (§8.2), each in the trait's own parameters and `Self`.
 */
function traitBoundsDeclaring(checker: CheckerContext, of: Type): readonly TraitBound[] {
  if (of.kind !== 'parameter' || !isTrait(of.declaration)) {
    return knownTraitsOf(checker, of);
  }
  const { declaration } = of;
  return declaration.kind === 'TraitDeclaration'
    ? [selfBoundOf(declaration), ...checker.extendedTraitsOf(declaration)]
    : [selfBoundOf(declaration)];
}

/** The condition every requirement of `type` states, as `type` meets them all. */
function associatedCondition(
  knowing: Knowing,
  type: Extract<Type, { kind: 'associated' }>,
): Condition {
  const { checker } = knowing;
  const candidates = keyedCandidates(checker, type);
  if (candidates !== undefined) {
    return candidatesCondition(checker, candidates);
  }
  const rules = checker.typeRules;
  return conditionOf(
    requirementsDeclaring(checker, type.of, type.name).map(({ traitBound, requirement }) =>
      substituteCondition(
        checker.conditionOf(requirement.binder, knowing.stage),
        traitBoundSubstitution(traitBound, type.of),
        rules,
      ),
    ),
    rules,
  );
}

/**
 * `condition` met by `self`: its own traits' and shape's `Self` replaced by it, as an entry's are
 * written over their own `Self` (each field being its own type); its shape's entries keep theirs.
 */
function onSubject(condition: Condition, self: Type, rules: TypeRules): Condition {
  return conditionChanged(
    condition,
    (conjunction) => ({
      ...conjunction,
      traits: conjunction.traits.map((trait) => traitBoundOn(trait, self, rules)),
      shape: conjunction.shape && shapeOnSubject(conjunction.shape, self, rules),
    }),
    rules,
  );
}

/** `condition` ranging over `union` in place of the union it asks one member of. */
function ranging(condition: Condition, union: Type, rules: TypeRules): Condition {
  return conditionChanged(condition, (conjunction) => ({ ...conjunction, memberOf: union }), rules);
}
