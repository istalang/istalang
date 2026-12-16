/**
 * A condition made of its alternatives (./index.ts): each kept once by key, one another implies
 * dropped, the rest in the order written, its key computed once asked. Every constructor of a
 * condition ends here, so its normal form's last steps have one home. The order is kept because an
 * `or` case binds from the first alternative matching (proposal 22 decision 33); the key sorts it,
 * as `A or B` and `B or A` are one condition.
 *
 * An `or` of known types is their union, said one way (`inclusionsOnce`), as `ista fmt` writes it;
 * so, the other way, inclusion in a union whose variables are all `_`s or nested conditions is an
 * `or` of its members (`anonymousUnionsApart`): a bare `|` reads part by part (proposal 22 Rule 2),
 * so `Box<_> | Int` is `Box<_> or Int`, which the subject meets by either. A union holding an
 * `infer` variable stays whole, as §4.6's rule for its members reads it.
 *
 * The alternatives fixing the subject to one type become one, at the first's place, holding the
 * `or` of what each asks beside as its `rest`: `exactly` is asked of the subject whole, so it is
 * said once, outside the `or` (§8.5). That alternative is where a known exact type settles what
 * the record can say of it, the one place: it meets what stands beside it member by member, as
 * any union does, so what its relations as a type decide is folded here.
 */

import { unionOf } from '../../algebra/index.ts';
import { unaliased } from '../../parts/spellings.ts';
import { openKeysIn } from '../../parts/type-parts.ts';
import {
  type Alternative,
  type Condition,
  type Conjunction,
  emptyConjunction,
} from '../../type/conditions/conditions.ts';
import type { OpenKey, Type } from '../../type/index.ts';
import type { TypeRules } from '../../type/type-rules.ts';
import { alternativeImplies, exactRelations, recordImplying } from '../implication.ts';
import { besideExact, distributedConjunction } from '../reading/distributed.ts';
import { asksWitnesses } from '../reading/guarantees.ts';
import { takesOneMember } from '../reading/member-taking.ts';
import { alternativeKey, byMeaning, keyedCondition } from './keys.ts';

/**
 * A condition of `alternatives`, each kept once by key, in the order written, with its key; one
 * another implies from the record alone adds no type beside it and goes: `A & B or A` is `A`; the
 * ones left fixing the subject to one type settled as one (`exactTypesOnce`).
 */
export function normalCondition(alternatives: readonly Alternative[], rules: TypeRules): Condition {
  return keyedCondition(
    exactTypesOnce(unimplied(distinct(inclusionsOnce(alternatives, rules)), rules), rules),
  );
}

/**
 * `alternatives` distributed, those asking only that the subject be within a type as one, at the
 * first's place, within the union of their types: a subject is within `A | B` as its members are
 * each within `A` or `B`, so `Int or String` is `Int | String`, one condition said one way.
 */
function inclusionsOnce(
  alternatives: readonly Alternative[],
  rules: TypeRules,
): readonly Conjunction[] {
  const distributed = alternatives.flatMap(distributedConjunction).flatMap(anonymousUnionsApart);
  const inclusions = distributed.filter(asksOnlyWithin);
  const [first] = inclusions;
  if (first === undefined || inclusions.length < 2) {
    return distributed;
  }
  const within = unionOf(
    inclusions.flatMap((each) => each.within ?? []),
    rules,
  );
  const merged: Conjunction = { ...emptyConjunction, within };
  return distributed.flatMap((each) => {
    if (!asksOnlyWithin(each)) {
      return [each];
    }
    return each === first ? [merged] : [];
  });
}

/**
 * `alternative`, or, where it asks inclusion in a union whose variables are all its own anonymous
 * ones, an alternative per member, each finding the variables that member holds (the banner).
 */
function anonymousUnionsApart(alternative: Conjunction): readonly Conjunction[] {
  const { within, variables } = alternative;
  const union = within === undefined ? undefined : unaliased(within);
  const open = union === undefined ? [] : openKeysIn(union);
  const anonymous = (key: OpenKey) =>
    variables.some(({ variable, name }) => variable === key && name === undefined);
  if (union?.kind !== 'union' || open.length === 0 || !open.every(anonymous)) {
    return [alternative];
  }
  return union.members.map((member) => {
    const held = openKeysIn(member);
    return {
      ...alternative,
      within: member,
      variables: variables.filter(
        ({ variable }) => !open.includes(variable) || held.includes(variable),
      ),
    };
  });
}

/**
 * Whether `alternative` asks only that the subject be within a known type. One left open stays
 * apart: it may name a variable a case finds, which binds from the first alternative matching.
 */
function asksOnlyWithin({ within, memberOf, exactly, shape, traits, variables }: Conjunction) {
  return (
    within !== undefined &&
    openKeysIn(within).length === 0 &&
    memberOf === undefined &&
    exactly === undefined &&
    shape === undefined &&
    traits.length === 0 &&
    variables.length === 0
  );
}

/** `alternatives` distributed, each kept once by key, in the order written. */
function distinct(alternatives: readonly Conjunction[]): ReadonlyMap<string, Conjunction> {
  const byKey = new Map<string, Conjunction>();
  for (const alternative of alternatives) {
    const key = alternativeKey(alternative, byMeaning);
    if (!byKey.has(key)) {
      byKey.set(key, alternative);
    }
  }
  return byKey;
}

/** The alternatives of `byKey` none other implies from the record alone. */
function unimplied(byKey: ReadonlyMap<string, Conjunction>, rules: TypeRules): Conjunction[] {
  if (byKey.size < 2) {
    return [...byKey.values()];
  }
  const implying = recordImplying(rules);
  // One a single member of a union takes absorbs none: the members that took the other apart
  // wouldn't all take it. `extends Point or extends Yy` keeps both.
  const implies = (first: Conjunction, second: Conjunction) =>
    !(stays(first) || second.variables.length > 0 || takesOneMember(second)) &&
    alternativeImplies(first, second, implying);
  // Of two alternatives implying each other, the one first by key stays. One key per meaning holds
  // but for traits: the record takes a trait to imply only itself (`recordImplying`), as every rule
  // relating traits (Sendable implying Inert, a trait's variance, a generic witness) reads the
  // checker, which may read the binder whose condition is being built.
  const absorbed = ([key, alternative]: readonly [string, Conjunction]) =>
    [...byKey].some(
      ([other, general]) =>
        other !== key &&
        implies(alternative, general) &&
        (other < key || !implies(general, alternative)),
    );
  return [...byKey].filter((entry) => !absorbed(entry)).map(([, alternative]) => alternative);
}

/**
 * Whether `alternative` stays though another implies it:
 *
 * - it finds variables, which the one absorbing it wouldn't bind;
 * - it fixes the subject to a union, or to a type left open that may become one. Such a type meets
 *   what stands beside it member by member, so it may meet this alternative with another of its
 *   type, written apart or met by a substitution, where it meets neither alone:
 *   `exactly Int | Label and Named or Named` joins `exactly Int | Label and Sized`.
 */
function stays({ exactly, variables }: Conjunction): boolean {
  return (
    variables.length > 0 ||
    (exactly !== undefined &&
      (openKeysIn(exactly).length > 0 || unaliased(exactly).kind === 'union'))
  );
}

/**
 * `alternatives` with those fixing the subject to one type as one alternative, at the first's
 * place, or none where the type meets none of them (the banner).
 */
function exactTypesOnce(
  alternatives: readonly Conjunction[],
  rules: TypeRules,
): readonly Alternative[] {
  const fixing = new Map<string, Conjunction[]>();
  for (const alternative of alternatives) {
    if (alternative.exactly !== undefined) {
      const key = byMeaning.type(alternative.exactly);
      fixing.set(key, [...(fixing.get(key) ?? []), alternative]);
    }
  }
  return alternatives.flatMap((alternative): readonly Alternative[] => {
    const { exactly } = alternative;
    const group = exactly === undefined ? undefined : fixing.get(byMeaning.type(exactly));
    if (exactly === undefined || group === undefined) {
      return [alternative];
    }
    return group[0] === alternative ? exactAlternative(exactly, group, rules) : [];
  });
}

/**
 * The one alternative fixing the subject to `exactly`, of the alternatives `fixing` it so: the type
 * with what they ask beside, one's relations as its own, several as its `rest`; none where the
 * type surely meets none of them.
 */
function exactAlternative(
  exactly: Type,
  fixing: readonly Conjunction[],
  rules: TypeRules,
): readonly Alternative[] {
  const beside = fixing.map(({ exactly: _, ...own }) => own);
  const asked = settles(exactly) ? askedOfExact(exactly, beside, rules) : beside;
  const alternative = { exactly, rest: normalCondition(asked, rules) };
  const [only, ...others] = besideExact(alternative);
  if (only === undefined) {
    return [];
  }
  return [others.length === 0 ? { ...only, exactly } : alternative];
}

/**
 * What the alternatives `beside` a known exact type still ask of it, once the record has said how
 * it stands to their relations as a type (`takenOf`):
 *
 * - nothing, where each type asked surely takes an alternative asking no witness and binding no
 *   variable, so `exactly Int | String and (Int or String)` is `exactly Int | String`;
 * - else the alternatives one of them may take, without the relations all of them hold.
 *
 * A union one member of which no alternative takes keeps the others: an `or` written apart may
 * yet add the one taking it, so that no type meets them is the resolver's to report
 * (`leavesMemberOut`), where the condition is whole.
 */
function askedOfExact(
  exactly: Type,
  beside: readonly Conjunction[],
  rules: TypeRules,
): readonly Conjunction[] {
  const taken = takenOf(exactly, beside, rules);
  const finds = beside.some((alternative) => alternative.variables.length > 0);
  const settled = (index: number) =>
    taken.some(({ alternative, by }) => by[index] === true && !asksWitnesses(alternative));
  if (!finds && taken[0]?.by.every((_, index) => settled(index))) {
    return [emptyConjunction];
  }
  return taken
    .filter(({ by }) => by.some((held) => held !== false))
    .map(({ alternative, by }) =>
      by.every((held) => held === true)
        ? { ...alternative, memberOf: undefined, within: undefined }
        : alternative,
    );
}

/**
 * Whether each type the known exact type `exactly` is asked as holds the relations as a type each
 * alternative `beside` it asks (`exactRelations`). The type is asked whole, and a union meets what
 * stands beside it member by member (§8.5), so each of its members is asked, the type itself where
 * it is no union.
 */
function takenOf(exactly: Type, beside: readonly Conjunction[], rules: TypeRules) {
  const whole = unaliased(exactly);
  const asked = whole.kind === 'union' ? whole.members : [exactly];
  // `in U` is asked of the subject whole, and a union is no one member.
  const holds = (alternative: Conjunction, type: Type) =>
    whole.kind === 'union' && alternative.memberOf !== undefined
      ? false
      : exactRelations(type, alternative, rules);
  return beside.map((alternative) => ({
    alternative,
    by: asked.map((type) => holds(alternative, type)),
  }));
}

/**
 * Whether `alternative` fixes its subject to a known union one member of which none of the
 * alternatives beside it takes, so that no type meets it: `exactly Int | String and Int`.
 */
export function leavesMemberOut(alternative: Alternative, rules: TypeRules): boolean {
  const { exactly } = alternative;
  if (exactly === undefined || !settles(exactly)) {
    return false;
  }
  const beside =
    'rest' in alternative ? besideExact(alternative) : [{ ...alternative, exactly: undefined }];
  const taken = takenOf(exactly, beside, rules);
  return taken[0]?.by.some((_, index) => taken.every(({ by }) => by[index] === false)) ?? false;
}

/** Whether the record says how `exactly` stands to relations: a type known, and no mistake. */
function settles(exactly: Type): boolean {
  return exactly.kind !== 'error' && openKeysIn(exactly).length === 0;
}
