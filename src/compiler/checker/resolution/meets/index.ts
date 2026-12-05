/**
 * Whether a subject meets a condition (proposal 22 Rule 2): the one judge of a condition, for a
 * type `match` case (§4.6), which reads what each `infer` variable is bound to, and for every bound
 * a subject is held to, which words what it lacks (`Shortfall`, types/text/condition-text.ts).
 *
 * - An alternative holds when its relations do, in a fixed order (`memberOf`, `exactly`, `within`,
 *   the shape, the traits), then each variable meets its own condition with what every variable
 *   was bound to substituted; the first alternative holding wins, what a failed one bound undone
 *   (./matching.ts `tried`). Meeting none, the subject lacks what it lacks for each.
 * - `exactly` relates a pattern (./relations.ts), `within` one by inclusion (./inclusion.ts), each
 *   binding the variables it names; a shape's entries are conditions on its fields, judged here
 *   again (./shapes.ts). The variables are every one the condition finds, its entries' and its
 *   variables' own conditions' included, each meeting its own condition where it is found.
 * - A union no alternative takes whole meets a condition member by member (Rule 3, `byMembers`),
 *   at the top, at a nested position and as a shape's entry alike, and so the `rest` beside an
 *   exact type (`exactJudged`): `exactly Int | String and (Int or Named)` asks `exactly` of the
 *   union whole, once. A member takes no alternative of an exact type, which asks of the subject
 *   whole (./members.ts).
 * - A subject known only per instantiation, meeting no alternative alone, meets a condition what
 *   it is known to meet implies (`byKnown`): a type parameter proves its own `or`.
 * - The subject asked is undecided while it isn't known: a relation it doesn't meet yet, but for
 *   `exactly`, which decides that itself, is "not yet", as what it becomes might meet it. An entry
 *   binding nothing is decided, as a bound on the field it holds.
 * - What a trait asks is the asker's (./matching.ts): a probe reports nothing, a search keeps its
 *   goals.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Asking } from '../../contexts/goals.ts';
import { isFailure } from '../../contexts/goals.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { substituteCondition, variablesOf } from '../../types/conditions/condition/index.ts';
import { implies } from '../../types/conditions/implication.ts';
import { distributedOf } from '../../types/conditions/reading/distributed.ts';
import { guaranteedBy } from '../../types/conditions/reading/guarantees.ts';
import { traitBoundFits } from '../../types/fitting/fit/index.ts';
import { isOneMember } from '../../types/fitting/member-arguments.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { substituteTraitBound, traitBoundOn } from '../../types/parts/substitution.ts';
import { implyingThrough } from '../../types/traits/conditions/implying.ts';
import { knownOf } from '../../types/traits/conditions/known.ts';
import {
  type Answer,
  everyAsked,
  type NotYet,
  noAnswer,
  pendingAnswer,
  type YesAnswer,
  yesAnswer,
} from '../../types/type/answers.ts';
import { isOpaque } from '../../types/type/computed-types.ts';
import type {
  Alternative,
  Condition,
  ConditionVariable,
  Conjunction,
  ExactAlternative,
} from '../../types/type/conditions/conditions.ts';
import type { AlternativeLack, Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type { OpenKey, TraitBound, Type } from '../../types/type/index.ts';
import { bindJoined, relatesTraitBound, relatesWithin } from './inclusion.ts';
import {
  type Judged,
  lacking,
  type Matching,
  matchingOf,
  mentionsVariable,
  probed,
  tried,
} from './matching.ts';
import { heldApart } from './members.ts';
import { relatesExactly } from './relations.ts';
import { conditionBinds, shapeJudged } from './shapes.ts';

/**
 * Whether a subject meets a condition: when it does, the alternative it meets, the witnesses of
 * each of its traits and what each of its variables is; else what it lacks, which a "not yet"
 * knows only when no variable is left unbound.
 */
export type Met =
  | (Held & { readonly bound: ReadonlyMap<OpenKey, Type> })
  | Exclude<Judged, YesAnswer>;

/** A conjunction held, with the witnesses of each of its traits, in its order. */
type Witnessed = YesAnswer & { readonly witnesses: readonly (readonly Witness[])[] };

/** A condition held, by the first of its alternatives that holds. */
type Held = Witnessed & { readonly alternative: Alternative };

/** Where a condition stands: on the subject asked, or on a field of it as a shape's entry. */
type Standing = 'asked' | 'entry';

/** Whether `subject` meets `condition`, asked through `asking`, its variables bound (the banner). */
export function meets(subject: Type, condition: Condition, asking: Asking): Met {
  const matching = matchingOf(condition, asking);
  const judged = memberwiseJudged(matching, subject, condition, 'asked');
  return judged.kind === 'yes' ? { ...judged, bound: matching.bound } : judged;
}

/**
 * `conditionJudged`, a union `type` no alternative takes whole then met member by member
 * (`byMembers`): at a nested position and a shape's entry as at the top (Rule 3).
 */
function memberwiseJudged(
  matching: Matching,
  type: Type,
  condition: Condition,
  standing: Standing,
): Held | Exclude<Judged, YesAnswer> {
  const judged = conditionJudged(matching, type, condition, standing);
  if (judged.kind === 'yes') {
    return judged;
  }
  const apart = judged.kind === 'no' ? byMembers(matching, type, condition, standing) : undefined;
  return apart ?? byKnown(matching, type, condition, standing) ?? judged;
}

/**
 * A subject known only per instantiation meeting a condition as what it is known to meet implies it
 * (Rule 3, "Implication"), where that is an `or`: it meets no alternative alone, as what it becomes
 * may meet any of its own, so `T: None or extends Point` meets `None or extends Point`. One
 * alternative is judged relation by relation (`conjunctionJudged`), and a condition finding
 * variables binds from the subject itself. Held, it has the witnesses of the traits every
 * alternative asks; undefined where it isn't held so.
 */
function byKnown(
  matching: Matching,
  subject: Type,
  condition: Condition,
  standing: Standing,
): Held | undefined {
  const { checker } = matching.asking;
  const binds = variablesOf(condition).length > 0 || conditionBinds(matching, condition);
  if (binds || !isOpaque(unaliased(subject))) {
    return undefined;
  }
  const known = knownOf(checker, subject);
  const implying = implyingThrough(
    checker.typeRules,
    (exact, asked) => memberwiseJudged(matching, exact, asked, standing).kind === 'yes',
  );
  if (known.alternatives.length < 2 || !implies(known, condition, implying)) {
    return undefined;
  }
  const alternative = guaranteedBy(condition);
  const held = traitsJudged(matching, alternative.traits, subject, false);
  return held.kind === 'yes' ? { ...held, alternative } : undefined;
}

/**
 * A union subject meeting a condition member by member (Rule 3): each member meets one of its
 * alternatives, each binding apart (`T: Cell<_>` takes `Cell<Int> | Cell<String>`), what they bind
 * to named variables joined as bounds (./inclusion.ts `bindJoined`) and held to their own
 * conditions, which alternative each meets searched (./members.ts). Held, it has the witnesses
 * of the traits every alternative asks, met through the members (§8.2); undefined where it isn't
 * held so.
 */
function byMembers(
  matching: Matching,
  subject: Type,
  condition: Condition,
  standing: Standing,
): Held | undefined {
  const members = unaliased(subject);
  const apart =
    members.kind === 'union'
      ? heldApart(
          matching,
          members.members,
          distributedOf(condition),
          (apartMatching, each, member) => alternativeJudged(apartMatching, each, member, standing),
        )
      : undefined;
  if (apart === undefined) {
    return undefined;
  }
  const alternative = guaranteedBy(condition);
  const joined = tried(matching, () => {
    if (!bindJoined(matching, apart.bindings)) {
      return noAnswer;
    }
    const own = ownConditionsJudged(matching, apart.variables);
    return own.kind === 'yes' ? traitsJudged(matching, alternative.traits, subject, false) : own;
  });
  return joined.kind === 'yes' ? { ...joined, alternative } : undefined;
}

/** `answer`, lacking `shortfall` when it doesn't hold. */
function judgedAs(answer: Answer, shortfall: () => Shortfall): Judged {
  return answer.kind === 'yes' ? answer : { ...answer, shortfall: shortfall() };
}

/** Whether `subject`, standing as `standing` says, meets one of `condition`'s alternatives. */
function conditionJudged(
  matching: Matching,
  subject: Type,
  condition: Condition,
  standing: Standing,
): Held | Exclude<Judged, YesAnswer> {
  const known: AlternativeLack[] = [];
  let open: NotYet | undefined;
  for (const alternative of condition.alternatives) {
    const judged = alternativeJudged(matching, alternative, subject, standing);
    if (judged.kind === 'yes') {
      return { ...judged, alternative };
    }
    if (judged.shortfall !== undefined) {
      known.push({ alternative, lacks: judged.shortfall });
    }
    if (judged.kind === 'notYet') {
      open ??= judged;
    }
  }
  const [only] = known;
  const shortfall: Shortfall =
    known.length === 1 && only !== undefined ? only.lacks : { kind: 'noAlternative', each: known };
  if (open === undefined) {
    return lacking(shortfall);
  }
  // A variable bound to nothing leaves what the subject lacks unknown.
  return known.length === condition.alternatives.length ? { ...open, shortfall } : open;
}

/**
 * Whether `subject` meets `alternative` and each variable its own condition, what a failed try bound
 * undone.
 */
function alternativeJudged(
  matching: Matching,
  alternative: Alternative,
  subject: Type,
  standing: Standing,
): Witnessed | Exclude<Judged, YesAnswer> {
  if ('rest' in alternative) {
    return tried(matching, () => exactJudged(matching, alternative, subject, standing));
  }
  return tried(matching, (): Witnessed | Exclude<Judged, YesAnswer> => {
    const held = conjunctionJudged(matching, alternative, subject, standing);
    if (held.kind === 'no') {
      return held;
    }
    const own = ownConditionsJudged(matching, alternative.variables);
    // The first no wins, as `everyAsked` gives it: a variable known to miss its bound fails the
    // alternative, though a part of the subject awaits.
    return own.kind === 'yes' || (held.kind === 'notYet' && own.kind === 'notYet') ? held : own;
  });
}

/**
 * Whether `subject` is the exact type `exactly`, asked of it whole and once, and meets the `rest`
 * beside it as any condition is met, a union member by member (§8.5).
 */
function exactJudged(
  matching: Matching,
  { exactly, rest }: ExactAlternative,
  subject: Type,
  standing: Standing,
): Witnessed | Exclude<Judged, YesAnswer> {
  const whole = exactlyJudged(matching, exactly, subject);
  return whole.kind === 'yes' ? memberwiseJudged(matching, subject, rest, standing) : whole;
}

/** Whether `subject` is exactly `exactly`, lacking it where it isn't. */
function exactlyJudged(matching: Matching, exactly: Type, subject: Type): Judged {
  return judgedAs(relatesExactly(matching, exactly, subject), () => ({
    kind: 'notExactly',
    exactly,
  }));
}

/** Whether `subject` meets `conjunction`, in the order the banner gives, and its witnesses. */
function conjunctionJudged(
  matching: Matching,
  { memberOf, exactly, within, shape, traits }: Conjunction,
  subject: Type,
  standing: Standing,
): Witnessed | Exclude<Judged, YesAnswer> {
  const { checker } = matching.asking;
  const rules = checker.typeRules;
  const open = standing === 'asked' && awaitsInstantiation(subject);
  const decided = (judged: Judged): Judged =>
    open && judged.kind === 'no' ? { ...pendingAnswer, shortfall: judged.shortfall } : judged;
  const holds = (holding: boolean, shortfall: Shortfall): Judged =>
    decided(holding ? yesAnswer : lacking(shortfall));
  const entry = (field: Type, entryCondition: Condition) =>
    memberwiseJudged(matching, field, entryCondition, 'entry');
  const relations = everyAsked<Judged>([
    ...(memberOf === undefined
      ? []
      : [
          () =>
            holds(isOneMember(memberOf, subject, checker.fitting), {
              kind: 'notOneMember',
              union: memberOf,
            }),
        ]),
    ...(exactly === undefined ? [] : [() => exactlyJudged(matching, exactly, subject)]),
    ...(within === undefined
      ? []
      : [
          () =>
            decided(
              judgedAs(relatesWithin(matching, within, subject, rules), () => ({
                kind: 'notWithin',
                within,
              })),
            ),
        ]),
    ...(shape === undefined ? [] : [() => decided(shapeJudged(matching, shape, subject, entry))]),
  ]);
  if (relations.kind === 'no') {
    return relations;
  }
  const traitsHeld = traitsJudged(matching, traits, subject, open);
  return traitsHeld.kind === 'no' || relations.kind === 'yes' ? traitsHeld : relations;
}

/**
 * The witnesses of each of `traits` on `subject`, in their order; else the first it doesn't meet,
 * undecided while the subject is `open` to what it becomes.
 */
function traitsJudged(
  matching: Matching,
  traits: readonly TraitBound[],
  subject: Type,
  open: boolean,
): Witnessed | Exclude<Judged, YesAnswer> {
  const rules = matching.asking.checker.typeRules;
  const witnesses: (readonly Witness[])[] = [];
  for (const written of traits) {
    const bound = boundThroughMet(matching, written, subject);
    const found = matching.asking.trait(subject, traitBoundOn(bound, subject, rules));
    if (isFailure(found)) {
      const shortfall: Shortfall =
        found === 'endless'
          ? { kind: 'endless', type: subject, bound }
          : { kind: 'unmetTrait', bound };
      return open ? { ...pendingAnswer, shortfall } : lacking(shortfall);
    }
    witnesses.push(found);
  }
  return { ...yesAnswer, witnesses };
}

/**
 * `written` with its variables bound through the instantiation of its trait `subject` meets that
 * stands where it asks, the closest of several (Rule 7: `infer` inside a trait's arguments binds
 * among the instantiations the subject's own declarations give it); as it is where it binds none,
 * or none stands so, for the trait's search to refuse.
 */
function boundThroughMet(matching: Matching, written: TraitBound, subject: Type): TraitBound {
  const { checker } = matching.asking;
  const rules = checker.typeRules;
  const bound = substituteTraitBound(written, matching.bound, rules);
  if (!bound.arguments.some((argument) => mentionsVariable(matching, argument))) {
    return bound;
  }
  const sought = traitBoundOn(bound, subject, rules);
  const relating = checker.fitting
    .proposedInstantiations(subject, bound.trait)
    .map(({ traitBound }) => traitBound)
    .filter(
      (met) =>
        probed(matching, () => relatesTraitBound(matching, sought, met, rules)).kind === 'yes',
    );
  const closest = relating.find((met) =>
    relating.every((other) => traitBoundFits(met, other, checker.fitting)),
  );
  if (closest === undefined) {
    return bound;
  }
  // It held as a probe, so binding it holds the same.
  relatesTraitBound(matching, sought, closest, rules);
  return substituteTraitBound(bound, matching.bound, rules);
}

/**
 * Whether each of `variables` meets its own condition, the bound ones first, again while judging
 * one binds another (a shape at a nested position binds the `infer` in its entries); one bound by
 * nothing leaves its pattern undecided, which decides the question.
 */
function ownConditionsJudged(matching: Matching, variables: readonly ConditionVariable[]): Judged {
  let waiting = variables;
  let open: Judged | undefined;
  while (waiting.length > 0) {
    const ready = waiting.filter(({ variable }) => matching.bound.has(variable));
    if (ready.length === 0) {
      return pendingAnswer;
    }
    const judged = everyAsked<Judged>(
      ready.map((variable) => () => ownConditionJudged(matching, variable)),
    );
    if (judged.kind === 'no') {
      return judged;
    }
    open ??= judged.kind === 'notYet' ? judged : undefined;
    waiting = waiting.filter((each) => !ready.includes(each));
  }
  return open ?? yesAnswer;
}

/**
 * Whether `variable`, bound to a type, meets its own condition (§4.6), with what every variable is
 * bound to substituted.
 */
function ownConditionJudged(
  matching: Matching,
  { variable, condition }: ConditionVariable,
): Judged {
  const type = matching.bound.get(variable) ?? unreachable('Only a bound variable is judged.');
  const own = substituteCondition(condition, matching.bound, matching.asking.checker.typeRules);
  return memberwiseJudged(matching, type, own, 'asked');
}
