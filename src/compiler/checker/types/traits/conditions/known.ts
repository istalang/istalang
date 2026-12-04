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
 * - A key not known yet names one of several fields: it reads what each of them asks in common
 *   (`commonCondition`), so a key naming any of them reads and calls alike.
 */

import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import type {
  AssociatedType,
  RequiredAssociatedType,
} from '../../../../syntax/declarations/associated-types.ts';
import { nameDeclaredBy } from '../../../../syntax/declarations/associated-types.ts';
import type { TypeBinder } from '../../../../syntax/declarations/binders.ts';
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
import { implies } from '../../conditions/implication.ts';
import {
  entryOf,
  guaranteedBy,
  isMistaken,
  typeBoundOf,
} from '../../conditions/reading/guarantees.ts';
import { sameConstraint, sameNormalForm } from '../../identity/identity.ts';
import { constraintOn } from '../../parts/substitution.ts';
import { isOpaque } from '../../type/computed-types.ts';
import type { Condition, ConditionStage, Shape } from '../../type/conditions/conditions.ts';
import type { TraitBound, Type, TypeParameterType, VariableType } from '../../type/index.ts';
import { standingTypeParameterOf } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';
import { isTrait } from '../../type/traits/trait.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { askGuaranteed, type Guaranteed } from '../../type/value-guarantees.ts';
import { constraintSubstitution, selfBoundOf } from '../constraints/index.ts';
import { withKindBounds } from '../derived/kind-bounds.ts';
import { mappedFields } from '../fields/mapped-fields.ts';
import { keyMembers, keyName } from '../fields/struct-keys.ts';
import { requirementsOf } from '../trait-record.ts';
import { rootImplying } from './implying.ts';
import { conditionNarrowed } from './narrowed-conditions.ts';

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
        : conditionOf(
            answers.map((condition) => ({ kind: 'condition', condition })),
            checker.typeRules,
          ),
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
  return meeting === undefined
    ? ranged
    : conditionOf(
        [
          { kind: 'condition', condition: ranged },
          { kind: 'condition', condition: meeting },
        ],
        checker.typeRules,
      );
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
  return parameter === undefined ? unconstrained : declaredCondition(checker, parameter, stage);
}

/** What `binder` is declared to meet, resolved to `stage`. */
export function declaredCondition(
  checker: CheckerContext,
  binder: TypeBinder,
  stage: ConditionStage,
): Condition {
  return stage === 'whole' ? checker.conditionOf(binder) : checker.boundsConditionOf(binder);
}

const knownByKind: Handlers<Knowing, Guaranteed, [self: Type], Condition> = {
  difference: (knowing, type) =>
    conditionNarrowed(knowing.checker, known(knowing, type.of), type.minus),
  any: ({ checker }, type, self) =>
    conditionOf(
      type.constraints.map((constraint) => ({
        kind: 'trait',
        bound: constraintOn(constraint, self, checker.typeRules),
      })),
      checker.typeRules,
    ),
  parameter: parameterCondition,
  variable: parameterCondition,
  associated: associatedCondition,
  field: ({ checker }, type, self) =>
    onSubject(entryConditionOf(checker, type), self, checker.typeRules),
  mapped: ({ checker }, type) => {
    const shape = mappedFields(checker, type).shape((value) =>
      isOpaque(value)
        ? knownOf(checker, value)
        : conditionOf([{ kind: 'exactly', type: value }], checker.typeRules),
    );
    return kindedShape(checker, shape);
  },
  ...noDeclaredBounds,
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
 * What `of`'s known condition asks of the field `key` names: its shape's entry (`entryAt`),
 * undefined for a name it doesn't name; under a union condition (proposal 22 decision 35), each
 * alternative's, as one `or`, where every one names the field, by a shape's entry or as the field
 * of the type it is within; undefined where one names none.
 */
export function fieldConditionOf(
  checker: CheckerContext,
  of: Type,
  key: Type,
): Condition | undefined {
  const shape = knownShapeOf(checker, of);
  if (shape !== undefined) {
    const name = keyName(key);
    const named = name === undefined || isMistaken(shape) || entryOf(shape, name) !== undefined;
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
    return name === undefined ? undefined : entryOf(shape, name);
  }
  const bound = typeBoundOf(alternative);
  const field = bound === undefined ? undefined : checker.typeRules.fieldType(bound, key);
  return field === undefined
    ? undefined
    : conditionOf([{ kind: 'within', type: field }], checker.typeRules);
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
    return entryOf(shape, name) ?? unconstrained;
  }
  if (key.kind === 'keys') {
    return shape.others ?? unconstrained;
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
  return conditionOf([{ kind: 'exactly', type: errorType }], checker.typeRules);
}

/**
 * What every one of several fields' conditions asks, as one condition: the exact type every one of
 * them gives, when they all give the same one, so a key naming any of them reads and writes that
 * type (§5.2 Key types); else the traits any of them asks that every one of them implies, an exact
 * type by its own witnesses, so a call through the key finds a witness for each field.
 */
function commonCondition(checker: CheckerContext, each: readonly Condition[]): Condition {
  const rules = checker.typeRules;
  const exact = each.map((condition) => guaranteedBy(condition).exactly);
  const [shared] = exact;
  if (
    shared !== undefined &&
    exact.every((type) => type !== undefined && sameNormalForm(type, shared))
  ) {
    return conditionOf([{ kind: 'exactly', type: shared }], rules);
  }
  const implying = rootImplying(checker);
  const asked = each.flatMap((condition) => guaranteedBy(condition).traits);
  const traits = asked.filter(
    (trait, index) =>
      asked.findIndex((other) => sameConstraint(other, trait)) === index &&
      each.every((condition) =>
        implies(condition, conditionOf([{ kind: 'trait', bound: trait }], rules), implying),
      ),
  );
  return conditionOf(
    traits.map((bound) => ({ kind: 'trait', bound })),
    rules,
  );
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
    ? constraintsDeclaring(checker, of).flatMap(({ trait }) =>
        requirementsOf(checker.traitRecordOf(trait), 'associated').map(
          ({ declaration }) => declaration,
        ),
      )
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
  const types = keyMembers(checker, key).map((member) => {
    const name = keyName(member);
    return name === undefined ? undefined : checker.fieldNamed(of, name)?.member.type;
  });
  return types.every((type) => type !== undefined) ? types : undefined;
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
 * one type, meeting each one's condition. Inside a trait, `Self` meets the trait itself, with its
 * own parameters.
 */
function requirementsDeclaring(
  checker: CheckerContext,
  of: Type,
  name: string,
): readonly DeclaringConstraint[] {
  return constraintsDeclaring(checker, of).flatMap((constraint) =>
    requirementsOf(checker.traitRecordOf(constraint.trait), 'associated')
      .filter((each) => each.name === name)
      .map(({ declaration }) => ({ constraint, requirement: declaration })),
  );
}

/**
 * The constraints `of` meets, as its associated types are found: inside a trait, `Self` meets it.
 */
function constraintsDeclaring(checker: CheckerContext, of: Type): readonly TraitBound[] {
  return of.kind === 'parameter' && isTrait(of.declaration)
    ? [selfBoundOf(of.declaration)]
    : knownTraitsOf(checker, of);
}

/** The condition every requirement of `type` states, as `type` meets them all. */
function associatedCondition(
  knowing: Knowing,
  type: Extract<Type, { kind: 'associated' }>,
): Condition {
  const { checker } = knowing;
  const rules = checker.typeRules;
  return conditionOf(
    requirementsDeclaring(checker, type.of, type.name).map(({ constraint, requirement }) => ({
      kind: 'condition',
      condition: substituteCondition(
        declaredCondition(checker, requirement.binder, knowing.stage),
        constraintSubstitution(constraint, type.of),
        rules,
      ),
    })),
    rules,
  );
}

/** A condition asking `shape`, its entries' kinds bound, as any shape not a binder's is. */
function kindedShape(checker: CheckerContext, shape: Shape): Condition {
  return withKindBounds(checker, conditionOf([{ kind: 'shape', shape }], checker.typeRules), {
    subject: 'none',
    kinds: 'implied',
  });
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
      traits: conjunction.traits.map((trait) => constraintOn(trait, self, rules)),
      shape: conjunction.shape && shapeOnSubject(conjunction.shape, self, rules),
    }),
    rules,
  );
}

/** `condition` ranging over `union` in place of the union it asks one member of. */
function ranging(condition: Condition, union: Type, rules: TypeRules): Condition {
  return conditionChanged(condition, (conjunction) => ({ ...conjunction, memberOf: union }), rules);
}
