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
 *   traits met by the field's type. A mapped type meets the shape of its fields.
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
import { searchSite } from '../../../contexts/use-site.ts';
import {
  conditionOf,
  onSubject,
  ranging,
  shapeOf,
  substituteCondition,
  unconstrained,
} from '../../conditions/condition/index.ts';
import { surelyImplies } from '../../conditions/implication.ts';
import { entryOf, guaranteedBy, isMistaken } from '../../conditions/reading/guarantees.ts';
import { sameConstraint, sameNormalForm } from '../../identity/identity.ts';
import { constraintOn } from '../../parts/substitution.ts';
import { isOpaque } from '../../type/computed-types.ts';
import type { Condition, ConditionStage, Shape } from '../../type/conditions.ts';
import type {
  EntryRule,
  StructConstraintModel,
} from '../../type/fields/struct-constraint-model.ts';
import type { TraitBound, Type, TypeParameterType, VariableType } from '../../type/index.ts';
import { parameterType, standingTypeParameterOf } from '../../type/index.ts';
import { errorType } from '../../type/primitives.ts';
import { askGuaranteed, type Guaranteed } from '../../type/value-guarantees.ts';
import { constraintSubstitution } from '../constraints/index.ts';
import { requiredAssociatedTypes } from '../constraints/required-members.ts';
import { withKindBounds } from '../derived/kind-bounds.ts';
import { mappedFields } from '../fields/mapped-fields.ts';
import { keyMembers, keyName } from '../fields/struct-keys.ts';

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
  return shapeAsked(knownOf(checker, type));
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
 * What a type parameter, or a variable standing for one, is declared to meet, ranging over the
 * keys it carries where it carries them, with the shape a struct case's subject meets.
 */
function parameterCondition(knowing: Knowing, type: TypeParameterType | VariableType): Condition {
  const { checker } = knowing;
  const parameter = standingTypeParameterOf(type);
  const declared =
    parameter === undefined
      ? unconstrained
      : declaredCondition(knowing.checker, parameter, knowing.stage);
  const ranged =
    type.memberOf === undefined ? declared : ranging(declared, type.memberOf, checker.typeRules);
  const meeting = type.kind === 'parameter' && knowing.stage === 'whole' ? type.meeting : undefined;
  return meeting === undefined
    ? ranged
    : conditionOf(
        [
          { kind: 'condition', condition: ranged },
          { kind: 'condition', condition: meetingCondition(checker, meeting.constraint) },
        ],
        checker.typeRules,
      );
}

/** What `binder` is declared to meet, resolved to `stage`. */
export function declaredCondition(
  checker: CheckerContext,
  binder: TypeBinder,
  stage: ConditionStage,
): Condition {
  return stage === 'whole' ? checker.conditionOf(binder) : checker.boundsConditionOf(binder);
}

/** The shape a struct case's subject meets, as a condition. */
function meetingCondition(checker: CheckerContext, model: StructConstraintModel): Condition {
  return conditionOf(
    [{ kind: 'shape', shape: shapeOfStructModel(checker, model) }],
    checker.typeRules,
  );
}

/**
 * A type match's struct pattern as the shape it asks, with the kinds its entries imply
 * (`withKindBounds`). Type match still resolves a case's struct pattern to a
 * `StructConstraintModel`; phase 3 of type conditions resolves it to a `Shape`, and this goes.
 */
export function shapeOfStructModel(checker: CheckerContext, model: StructConstraintModel): Shape {
  const rules = checker.typeRules;
  const ofRule = (rule: EntryRule): Condition =>
    rule.kind === 'type'
      ? conditionOf([{ kind: 'exactly', type: rule.type }], rules)
      : conditionOf(
          [
            ...rule.traits.map((bound) => ({ kind: 'trait' as const, bound })),
            ...rule.structs.map((struct) => ({
              kind: 'shape' as const,
              shape: plainShape(struct),
            })),
          ],
          rules,
        );
  const plainShape = (struct: StructConstraintModel): Shape =>
    shapeOf(
      struct.named.map(({ name, rule }) => ({ field: name, condition: ofRule(rule) })),
      struct.others === undefined ? undefined : ofRule(struct.others),
      rules,
    );
  const shape = plainShape(model);
  return shapeAsked(kindedShape(checker, shape)) ?? shape;
}

const knownByKind: Handlers<Knowing, Guaranteed, [self: Type], Condition> = {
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
  if (type.kind !== 'field') {
    return unconstrained;
  }
  const shape = knownShapeOf(checker, type.of);
  return shape === undefined ? unconstrained : entryAt(checker, shape, type.key);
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
 * type (§5.2 Key types); else the traits any of them asks that every one of them meets
 * (`conditionMeetsTrait`), an exact type by its own witnesses, so a call through the key finds a
 * witness for each field.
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
  const asked = each.flatMap((condition) => guaranteedBy(condition).traits);
  const traits = asked.filter(
    (trait, index) =>
      asked.findIndex((other) => sameConstraint(other, trait)) === index &&
      each.every((condition) => conditionMeetsTrait(checker, condition, trait)),
  );
  return conditionOf(
    traits.map((bound) => ({ kind: 'trait', bound })),
    rules,
  );
}

/**
 * Whether a field meeting `given`, its entry's condition, meets `trait`: as its exact type meets
 * it, `Self` that type, since a call through the key runs its own witness; else as the traits it
 * asks imply it (`surelyImplies`).
 */
function conditionMeetsTrait(
  checker: CheckerContext,
  given: Condition,
  trait: TraitBound,
  meets: (type: Type, constraint: TraitBound) => boolean = rootMeets(checker),
): boolean {
  const { exactly, traits } = guaranteedBy(given);
  return exactly === undefined
    ? surelyImplies(traits, trait, checker.typeRules)
    : meets(exactly, constraintOn(trait, exactly, checker.typeRules));
}

/** Whether a type meets a trait, as the program's root goals say. */
function rootMeets(checker: CheckerContext): (type: Type, constraint: TraitBound) => boolean {
  const site = searchSite(checker);
  return (type, constraint) =>
    checker.rootGoals.witnesses(site, { type, constraint, onValues: false }) !== undefined;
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
    : knownTraitsOf(checker, of);
}

/** A trait as its own `Self` meets it: with its own type parameters as its arguments. */
function selfConstraint(trait: TraitBound['trait']): TraitBound {
  const parameters = trait.typeParameters.filter((each) => each.kind === 'TypeBinder');
  return { trait, arguments: parameters.map(parameterType) };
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

/** The shape every subject meeting `condition` stores; undefined where none is asked. */
function shapeAsked(condition: Condition): Shape | undefined {
  const [only, ...others] = condition.alternatives;
  return others.length === 0 ? only?.shape : undefined;
}

/** A condition asking `shape`, its entries' kinds bound, as any shape not a binder's is. */
function kindedShape(checker: CheckerContext, shape: Shape): Condition {
  return withKindBounds(checker, conditionOf([{ kind: 'shape', shape }], checker.typeRules), {
    subject: 'none',
    kinds: 'implied',
  });
}
