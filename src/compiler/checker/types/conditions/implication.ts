/**
 * Whether one condition implies another (proposal 22 Rule 3, "Implication"): every type meeting
 * `given` meets `needed`. The one rule, over the record alone, and what it can't decide from the
 * record is its asker's (`Implying`):
 *
 * - the constructor (condition/index.ts) asks it with `recordImplying`, to drop an alternative
 *   another implies, so `A & B or A` is `A`;
 * - the checker asks it with its witness search (resolution/meets/), where an
 *   exact type meets a trait by its own witnesses.
 *
 * Traits imply one another by the asker's `TypeRules.traitImplies`: the checker's may search
 * witnesses, the record's knows only that a trait implies itself.
 *
 * Alternatives are judged one by one: `given` implies `needed` when each of its alternatives implies
 * one of `needed`'s. A shape's entries are judged by this rule again (`shapeGap`). An exact type's
 * alternative is one whole (`ExactAlternative`), so the type failing it settles that nothing meets
 * it, a union as any type.
 */

import { assignedApart } from '../../../../foundation/structures/assignment.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { meetOf } from '../algebra/index.ts';
import { hasMember, sameNormalForm, sameTraitBound } from '../identity/identity.ts';
import { unaliased } from '../parts/spellings.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { answerFor, mustHold } from '../type/answers.ts';
import type { Alternative, Condition, Conjunction, Shape } from '../type/conditions/conditions.ts';
import type { Shortfall } from '../type/conditions/shortfalls.ts';
import { membersOf, type TraitBound, type Type } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';
import { keyedCondition } from './condition/keys.ts';
import { besideExact } from './reading/distributed.ts';
import { rowEntries } from './reading/entry-rows.ts';
import { asksWitnesses, shapeEntryOf } from './reading/guarantees.ts';
import { asksWhole, takesOneMember } from './reading/member-taking.ts';
import { openTypeBoundOf } from './reading/open-bounds.ts';

/** What implication asks beyond the record: its asker's judgment. */
export interface Implying {
  readonly rules: TypeRules;
  /** Whether the exact type `exactly` meets `needed`; undefined where the asker can't tell. */
  readonly exactMeets: (exactly: Type, needed: Condition) => boolean | undefined;
}

/** Whether every type meeting `given` meets `needed`. */
export function implies(given: Condition, needed: Condition, implying: Implying): boolean {
  const fits = (known: Alternative, asked: Alternative) =>
    alternativeImplies(known, asked, implying) || undefined;
  const free = (known: Alternative) =>
    needed.alternatives.some(
      (asked) => (asksWhole(known) || !takesOneMember(asked)) && fits(known, asked),
    ) ||
    // An exact type meets `needed` as any subject does, a union member by member, which no
    // alternative of `needed` says alone: `exactly Int | String` implies `Int or String`.
    (known.exactly !== undefined && implying.exactMeets(known.exactly, needed) === true) ||
    // What stands beside an exact type is a condition it meets, whose alternatives may each
    // imply another of `needed`'s: `exactly Int | Label and (Int or Named)` implies
    // `Int or Named`.
    ('rest' in known && implies(known.rest, needed, implying));
  // The members of a union take `given`'s other alternatives apart, and one at most a shape of
  // `needed`'s, so no two of them imply by one: `extends Point or extends Yy` implies no
  // `extends Yy`, which `Point | Yy` doesn't meet.
  const apart = given.alternatives.filter((known) => !free(known));
  return (
    assignedApart(apart, {
      slots: needed.alternatives.filter(takesOneMember),
      gives: fits,
      takesOne: takesOneMember,
    }) !== undefined
  );
}

/**
 * Whether every type meeting `known` meets `asked`: as its relations imply `asked`'s, `in U`
 * implying `within U`. Where `known` is an exact type, the one type that may meet it, as one of:
 *
 * - that type, known, fails `known`: one a type parameter is left open in may yet meet it;
 * - it meets `asked`;
 * - each alternative of what `known` asks beside it implies one of what `asked` asks beside its
 *   own (`besideExact`), whose relations as a type the exact type may hold itself.
 */
export function alternativeImplies(
  known: Alternative,
  asked: Alternative,
  implying: Implying,
): boolean {
  if (known.exactly !== undefined) {
    return exactImplies(known.exactly, known, asked, implying);
  }
  return (
    !('rest' in known || 'rest' in asked) &&
    asked.exactly === undefined &&
    relationsImplied(known, asked, implying)
  );
}

/** `alternativeImplies` where `known` fixes the subject to `exactly`. */
function exactImplies(
  exactly: Type,
  known: Alternative,
  asked: Alternative,
  implying: Implying,
): boolean {
  const asType = asked.exactly;
  const named = asType === undefined || sameNormalForm(asType, exactly);
  const meets = (alternative: Alternative) =>
    implying.exactMeets(exactly, keyedCondition([alternative]));
  const holds = ({ memberOf, within }: Conjunction) =>
    meets({ memberOf, within, exactly: asType, traits: [], variables: [] }) === true;
  const closed = openKeysIn(exactly).length === 0;
  const met = meets(asked);
  if (met === true || (closed && meets(known) === false)) {
    return true;
  }
  // A known type's answer is its own: what stands beside it is met member by member, which no
  // alternative implying another says.
  if (closed && met === false) {
    return false;
  }
  return besideOf(known).every((given) =>
    besideOf(asked).some((needed) =>
      holds(needed)
        ? partsImplied(given, needed, implying)
        : named && relationsImplied(given, needed, implying),
    ),
  );
}

/** What `alternative` asks beside its exact type: its `rest`'s alternatives, else its own. */
function besideOf(alternative: Alternative): readonly Conjunction[] {
  return 'rest' in alternative ? besideExact(alternative) : [alternative];
}

/** Whether `known`'s relations but `exactly` imply `asked`'s, its traits and shape `asked`'s. */
function relationsImplied(known: Conjunction, asked: Conjunction, implying: Implying): boolean {
  return (
    (asked.memberOf === undefined ||
      (known.memberOf !== undefined && isMemberOfEither(known.memberOf, asked.memberOf))) &&
    (asked.within === undefined ||
      isWithin(known.within ?? known.memberOf, asked.within, implying.rules)) &&
    partsImplied(known, asked, implying)
  );
}

/** Whether `known`'s traits and shape imply `asked`'s. */
function partsImplied(known: Conjunction, asked: Conjunction, implying: Implying): boolean {
  return (
    asked.traits.every(
      (trait) =>
        mustHold(implying.rules.traitImplies(known.traits, trait), 'fails') ||
        shapeImpliesField(known.shape, trait, implying),
    ) &&
    (asked.shape === undefined ||
      (known.shape !== undefined && shapeGap(known.shape, asked.shape, implying) === undefined))
  );
}

/**
 * Whether a struct meeting `shape` meets the converted trait `trait` (proposal 22 Rule 1): the
 * shape's entry for its field asks a type within the getter's result, as a stored field meets it.
 * The record alone decides it, with no witness search; a declared trait whose getters a shape's
 * field meets is the checker's judge's, through its witness search on the stored field.
 */
function shapeImpliesField(
  shape: Shape | undefined,
  { trait, arguments: [result] }: TraitBound,
  implying: Implying,
): boolean {
  const entry =
    shape === undefined || trait.kind !== 'ConvertedTrait'
      ? undefined
      : shapeEntryOf(shape, trait.field)?.condition;
  const asked = { within: result, traits: [], variables: [] };
  return (
    entry !== undefined &&
    result !== undefined &&
    entry.alternatives.every((each) => alternativeImplies(each, asked, implying))
  );
}

/**
 * Whether every value of `type` is a value of `within` as it is laid out: their meet is `type`, or
 * an open `type`'s bound is within (§8.1). Unlike the algebra's `isBelow`, equivalent types laid
 * out apart are not within each other, as a requirement naming a type exactly needs. The error
 * type, a mistake already reported, is within and holds everything, as in `isBelow`.
 */
export function isWithin(type: Type | undefined, within: Type, rules: TypeRules): boolean {
  return (
    type !== undefined &&
    (type.kind === 'error' ||
      within.kind === 'error' ||
      sameNormalForm(meetOf(type, within, rules), type) ||
      isWithin(openTypeBoundOf(type, rules), within, rules))
  );
}

/** Whether one member of `given` is always one member of `asked`: each of its members is one. */
function isMemberOfEither(given: Type, asked: Type): boolean {
  return membersOf(given).every((member) => hasMember(asked, member));
}

/**
 * Implication from the record alone, as the constructor asks it: an exact type meets what holds of
 * it as a type (`in`, `within`, `exactly`); whether it meets a trait or a shape needs its witnesses
 * or fields, which the record can't tell, as it can't a `rest` the constructor left undecided, and
 * a trait implies only itself, as a witness search would read the binder whose condition is being
 * built (`T: Comparable or { y: Int }`). A member
 * is one as keyed (`hasMember`), more conservative than fitting's (`isOneMember`), which the
 * checker's judgment of a type asks.
 */
export function recordImplying(rules: TypeRules): Implying {
  const record = recordRules(rules);
  return {
    rules: record,
    exactMeets: (exactly, needed) => {
      const met = needed.alternatives.map((alternative) => {
        const relations = exactRelations(exactly, alternative, record);
        const beyond = 'rest' in alternative || asksWitnesses(alternative);
        return relations === true && beyond ? undefined : relations;
      });
      if (met.includes(true)) {
        return true;
      }
      // A union may meet several alternatives member by member where it meets none whole.
      const whole = met.length < 2 || unaliased(exactly).kind !== 'union';
      return whole && met.every((each) => each === false) ? false : undefined;
    },
  };
}

const recordRulesOf = new WeakMap<TypeRules, TypeRules>();

/** `rules` judging traits as the record does: a trait implies only itself (`recordImplying`). */
function recordRules(rules: TypeRules): TypeRules {
  return memo(recordRulesOf, rules, () => ({
    ...rules,
    traitImplies: (given, needed) => answerFor(given.some((each) => sameTraitBound(each, needed))),
  }));
}

/**
 * Whether the exact type `exactly` holds the relations `asked` asks of it as a type (`in`,
 * `within`, `exactly`); undefined where a type parameter is left open, which makes it a
 * substitution's to say: `A` may be one member of `Int | String`, and `A` is one member of
 * `A | None` until `A` is `Int | None`.
 */
export function exactRelations(
  exactly: Type,
  asked: Pick<Conjunction, 'memberOf' | 'within' | 'exactly'>,
  rules: TypeRules,
): boolean | undefined {
  const { memberOf, within, exactly: asType } = asked;
  const closed = [exactly, memberOf, within, asType].every(
    (type) => type === undefined || openKeysIn(type).length === 0,
  );
  return closed
    ? (memberOf === undefined || hasMember(memberOf, exactly)) &&
        (within === undefined || isWithin(exactly, within, rules)) &&
        (asType === undefined || sameNormalForm(exactly, asType))
    : undefined;
}

/**
 * What a type known to store `given` lacks to meet `needed`: a field `needed` names that `given`
 * doesn't, or a field whose entry in `given` doesn't imply its entry in `needed`.
 */
export function shapeGap(given: Shape, needed: Shape, implying: Implying): Shortfall | undefined {
  const field = (name: string) => shapeEntryOf(given, name)?.condition;
  const row = {
    field,
    entries: () => given.entries.map(({ field: name, condition }) => [name, condition] as const),
  };
  for (const { name, evidence, condition: asked } of rowEntries(needed, row)) {
    if (evidence === undefined) {
      return { kind: 'noField', field: name, inEveryPart: false };
    }
    if (!implies(evidence, asked, implying)) {
      return { kind: 'entryUnknown', field: name, asked };
    }
  }
  const { others } = needed;
  return others !== undefined &&
    !(given.others !== undefined && implies(given.others, others, implying))
    ? { kind: 'othersUnknown', asked: others }
    : undefined;
}
