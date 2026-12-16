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
 * - A subject known only per instantiation by an `or` takes the alternatives as that `or`'s do,
 *   by implication, alone or as a member of a union (`sharesOf`): a type parameter proves its own
 *   `or`.
 * - The subject asked is undecided while it isn't known: a relation it doesn't meet yet, but for
 *   `exactly`, which decides that itself, is "not yet", as what it becomes might meet it. An entry
 *   binding nothing is decided, as a bound on the field it holds.
 * - What a trait asks is the asker's (./matching.ts): a probe reports nothing, a search keeps its
 *   goals.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { Asking } from '../../contexts/goals.ts';
import { substituteCondition, variablesOf } from '../../types/conditions/condition/index.ts';
import { alternativeImplies } from '../../types/conditions/implication.ts';
import { distributedOf } from '../../types/conditions/reading/distributed.ts';
import { guaranteedBy } from '../../types/conditions/reading/guarantees.ts';
import { typesNamedIn } from '../../types/conditions/reading/named-types.ts';
import { isOneMember } from '../../types/fitting/member-arguments.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { mentionsError } from '../../types/parts/type-parts.ts';
import { implyingThrough } from '../../types/traits/conditions/implying.ts';
import { knownOf } from '../../types/traits/conditions/known.ts';
import {
  type Answer,
  answerFor,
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
import type { OpenKey, Type } from '../../types/type/index.ts';
import { errorType } from '../../types/type/primitives.ts';
import { bindJoined, relatesWithin } from './inclusion.ts';
import { type Judged, lacking, type Matching, matchingOf, tried } from './matching.ts';
import { heldApart } from './members.ts';
import { relatesExactly } from './relations.ts';
import { conditionBinds, shapeJudged } from './shapes.ts';
import { traitsJudged, type Witnessed } from './traits.ts';

/**
 * Whether a subject meets a condition: when it does, the alternative it meets, the witnesses of
 * each of its traits and what each of its variables is; else what it lacks, which a "not yet"
 * knows only when no variable is left unbound.
 */
export type Met =
  | (Held & { readonly bound: ReadonlyMap<OpenKey, Type> })
  | Exclude<Judged, YesAnswer>;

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
  return byMembers(matching, type, condition, standing) ?? judged;
}

/**
 * What takes an alternative of a condition for a subject (./members.ts): each member of a union,
 * and for one known only per instantiation by an `or`, each alternative of that `or`, which takes
 * an alternative it implies (Rule 3, "Implication"). Such a member meets no alternative alone, as
 * what it becomes may meet any of its own, so `T: None or extends Point` meets
 * `None or extends Point`; each shape it is known by is one member of what it becomes at most, so
 * it takes a shape asked as a member does.
 */
type Share =
  | { readonly kind: 'member'; readonly type: Type }
  | { readonly kind: 'known'; readonly alternative: Conjunction };

/**
 * The shares of `subject` that take `condition`'s alternatives apart; undefined where it is taken
 * whole only, no union and known by no `or`. A condition finding variables binds from the members
 * themselves, so none is read by what it is known to meet.
 */
function sharesOf(
  matching: Matching,
  subject: Type,
  condition: Condition,
): readonly Share[] | undefined {
  const whole = unaliased(subject);
  const members = whole.kind === 'union' ? whole.members : [subject];
  const binds = variablesOf(condition).length > 0 || conditionBinds(matching, condition);
  const shares = members.flatMap((type): readonly Share[] => {
    const known =
      binds || !isOpaque(unaliased(type))
        ? []
        : distributedOf(knownOf(matching.asking.checker, type));
    return known.length < 2
      ? [{ kind: 'member', type }]
      : known.map((alternative) => ({ kind: 'known', alternative }));
  });
  return whole.kind === 'union' || shares.length > 1 ? shares : undefined;
}

/**
 * A subject meeting a condition by its shares (Rule 3, `sharesOf`): each meets one of its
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
  const shares = sharesOf(matching, subject, condition);
  if (shares === undefined) {
    return undefined;
  }
  const implying = implyingThrough(
    matching.asking.checker.typeRules,
    (exact, asked) => memberwiseJudged(matching, exact, asked, standing).kind === 'yes',
  );
  const apart = heldApart(
    matching,
    shares,
    distributedOf(condition),
    (apartMatching, each, share) =>
      share.kind === 'member'
        ? alternativeJudged(apartMatching, each, share.type, standing)
        : answerFor(alternativeImplies(share.alternative, each, implying)),
  );
  if (apart === undefined) {
    return undefined;
  }
  const alternative = guaranteedBy(condition);
  const joined = tried(matching, () => {
    if (!bindJoined(matching, apart.bindings)) {
      return noAnswer;
    }
    const own = ownConditionsJudged(matching, apart.variables, () => 'waits');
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
    const own = ownConditionsJudged(matching, alternative.variables, () =>
      held.kind === 'yes' ? errorTookPlace(alternative) : 'waits',
    );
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
 * What a variable nothing bound stands for, its alternative's relations judged: nothing yet while
 * they wait on the subject, which leaves the question undecided; once they hold, the error type.
 * An error, reported where it was made, meets anything and stands for what it took the place of,
 * so a bound, a type `match` and a probe make one thing of a question built of it. An error the
 * subject holds, at any depth a relation reads (`Box<?>` for `Box<Named>`, a field of the error
 * type for a shape's entry), is met by that relation, which binds the variables it would have
 * bound to it (./matching.ts `bindToError`); one in the condition (`Nope<Int or None>`) took the
 * place of the very types that would have named its variables, so only the alternative knows them.
 * Whether a bound left unmet beside an error-built argument is worth reporting is a reporting
 * rule, not this one (../conformance/parameter-bounds.ts).
 *
 * Answering a question that mentions an error before judging it was rejected: its error-free parts
 * would bind nothing, so `(Int, ?)` met against `(infer A, infer B)` would leave `A` unread by the
 * `match` case asking it.
 */
type Unbound = 'error' | 'waits';

/**
 * `Unbound` for relations that hold: the error type, which stands in a type `alternative` names;
 * every other variable they bound, an error in the subject included, so one unbound with no error
 * in the condition is a broken invariant.
 */
function errorTookPlace(alternative: Alternative): Unbound {
  return typesNamedIn(alternative).some(mentionsError)
    ? 'error'
    : unreachable('Relations that hold bind every variable no error took the place of.');
}

/**
 * Whether each of `variables` meets its own condition, the bound ones first, again while judging
 * one binds another (a shape at a nested position binds the `infer` in its entries); those nothing
 * binds stand as `unbound` says, asked only then.
 */
function ownConditionsJudged(
  matching: Matching,
  variables: readonly ConditionVariable[],
  unbound: () => Unbound,
): Judged {
  let waiting = variables;
  let open: Judged | undefined;
  while (waiting.length > 0) {
    let ready: readonly ConditionVariable[] = waiting.filter(({ variable }) =>
      matching.bound.has(variable),
    );
    if (ready.length === 0) {
      if (unbound() === 'waits') {
        return pendingAnswer;
      }
      for (const { variable } of waiting) {
        matching.bound.set(variable, errorType);
      }
      ready = waiting;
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
