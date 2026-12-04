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
 *   at the top, at a nested position and as a shape's entry alike.
 * - The subject asked is undecided while it isn't known: a relation it doesn't meet yet, but for
 *   `exactly`, which decides that itself, is "not yet", as what it becomes might meet it. An entry
 *   binding nothing is decided, as a bound on the field it holds.
 * - What a trait asks is the asker's (./matching.ts): a probe reports nothing, a search keeps its
 *   goals.
 */

import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { isFailure } from '../../contexts/goals.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { substituteCondition } from '../../types/conditions/condition/index.ts';
import { guaranteedBy } from '../../types/conditions/reading/guarantees.ts';
import { constraintFits } from '../../types/fitting/fit/index.ts';
import { isOneMember } from '../../types/fitting/member-arguments.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { unaliased } from '../../types/parts/spellings.ts';
import { constraintOn, substituteConstraint } from '../../types/parts/substitution.ts';
import {
  type Answer,
  type NotYet,
  noAnswer,
  pendingAnswer,
  type YesAnswer,
  yesAnswer,
} from '../../types/type/answers.ts';
import type {
  Condition,
  ConditionVariable,
  Conjunction,
} from '../../types/type/conditions/conditions.ts';
import type { Shortfall } from '../../types/type/conditions/shortfalls.ts';
import type { OpenKey, TraitBound, Type } from '../../types/type/index.ts';
import { bindJoined, relatesConstraint, relatesWithin } from './inclusion.ts';
import type { Asking } from './matching.ts';
import {
  type Judged,
  type Matching,
  matchingOf,
  mentionsVariable,
  probed,
  tried,
} from './matching.ts';
import { relatesExactly } from './relations.ts';
import { shapeJudged } from './shapes.ts';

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
type Held = Witnessed & { readonly alternative: Conjunction };

/** Where a condition stands: on the subject asked, or on a field of it as a shape's entry. */
type Standing = 'asked' | 'entry';

/** Whether `subject` meets `condition`, asked through `asking`, its variables bound (the banner). */
export function meets(subject: Type, condition: Condition, asking: Asking): Met {
  const matching = matchingOf(condition, asking);
  const judged = conditionJudged(matching, subject, condition, 'asked');
  if (judged.kind === 'yes') {
    return { ...judged, bound: matching.bound };
  }
  const members =
    judged.kind === 'no' ? byMembers(matching, subject, condition, 'asked') : undefined;
  return members === undefined ? judged : { ...members, bound: matching.bound };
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
  return judged.kind === 'no' ? (byMembers(matching, type, condition, standing) ?? judged) : judged;
}

/**
 * A union subject meeting a condition member by member (Rule 3): each member meets one of its
 * alternatives, each binding apart (`T: Cell<_>` takes `Cell<Int> | Cell<String>`), what they bind
 * to named variables joined as bounds (./inclusion.ts `bindJoined`) and held to their own
 * conditions; one asking of the subject whole (`in U`, `exactly`) is met by none, and one holding a
 * shape by one member at most, so narrowing to it leaves a struct type. Held, it has the witnesses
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
      ? heldApart(matching, members.members, condition, standing)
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

/**
 * What each of `members` binds meeting `condition` apart, and the named variables they bind
 * (`byMembers`): undefined where one doesn't, meets an alternative asking of the subject whole, or
 * two meet one alternative holding a shape.
 */
function heldApart(
  matching: Matching,
  members: readonly Type[],
  condition: Condition,
  standing: Standing,
):
  | { bindings: readonly ReadonlyMap<OpenKey, Type>[]; variables: readonly ConditionVariable[] }
  | undefined {
  const bindings: ReadonlyMap<OpenKey, Type>[] = [];
  const alternatives: Conjunction[] = [];
  for (const member of members) {
    const apart: Matching = { ...matching, bound: new Map(matching.bound) };
    const held = conditionJudged(apart, member, condition, standing);
    if (held.kind !== 'yes' || asksWhole(held.alternative)) {
      return undefined;
    }
    alternatives.push(held.alternative);
    bindings.push(new Map([...apart.bound].filter(([variable]) => isNamed(variable))));
  }
  const shaped = alternatives.filter(({ shape }) => shape !== undefined);
  if (new Set(shaped).size !== shaped.length) {
    return undefined;
  }
  const variables = alternatives
    .flatMap((alternative) => alternative.variables)
    .filter(({ variable }) => isNamed(variable));
  return { bindings, variables: [...new Set(variables)] };
}

/**
 * Whether a case reads what `variable` binds: an anonymous one, a condition at a nested position,
 * binds apart in each member, as nothing reads it.
 */
function isNamed(variable: OpenKey): boolean {
  return variable.kind !== 'NestedCondition';
}

/** Whether `alternative` asks of its subject whole, `in U` or `exactly`, which no member answers. */
function asksWhole({ memberOf, exactly }: Conjunction): boolean {
  return memberOf !== undefined || exactly !== undefined;
}

/** `answer`, lacking `shortfall` when it doesn't hold. */
function judgedAs(answer: Answer, shortfall: () => Shortfall): Judged {
  return answer.kind === 'yes' ? answer : { ...answer, shortfall: shortfall() };
}

/** Whether every part `asks` asks holds: the first no, else the first not yet, else yes. */
function everyJudged(asks: readonly (() => Judged)[]): Judged {
  let open: Judged | undefined;
  for (const ask of asks) {
    const judged = ask();
    if (judged.kind === 'no') {
      return judged;
    }
    if (judged.kind === 'notYet' && open === undefined) {
      open = judged;
    }
  }
  return open ?? yesAnswer;
}

/** Whether `subject`, standing as `standing` says, meets one of `condition`'s alternatives. */
function conditionJudged(
  matching: Matching,
  subject: Type,
  condition: Condition,
  standing: Standing,
): Held | Exclude<Judged, YesAnswer> {
  const each: (Shortfall | undefined)[] = [];
  let open: NotYet | undefined;
  for (const alternative of condition.alternatives) {
    const judged = tried(matching, (): Witnessed | Exclude<Judged, YesAnswer> => {
      const held = conjunctionJudged(matching, alternative, subject, standing);
      if (held.kind === 'no') {
        return held;
      }
      const own = ownConditionsJudged(matching, alternative.variables);
      // The first no wins, as `everyJudged` gives it: a variable known to miss its bound fails
      // the alternative, though a part of the subject awaits.
      return own.kind === 'yes' || (held.kind === 'notYet' && own.kind === 'notYet') ? held : own;
    });
    if (judged.kind === 'yes') {
      return { ...judged, alternative };
    }
    each.push(judged.shortfall);
    if (judged.kind === 'notYet') {
      open ??= judged;
    }
  }
  const known = each.filter((lack) => lack !== undefined);
  const [only] = known;
  const shortfall: Shortfall =
    known.length === 1 && only !== undefined ? only : { kind: 'noAlternative', each: known };
  if (open === undefined) {
    return { ...noAnswer, shortfall };
  }
  // A variable bound to nothing leaves what the subject lacks unknown.
  return known.length === each.length ? { ...open, shortfall } : open;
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
    decided(holding ? yesAnswer : { ...noAnswer, shortfall });
  const entry = (field: Type, entryCondition: Condition) =>
    memberwiseJudged(matching, field, entryCondition, 'entry');
  const relations = everyJudged([
    ...(memberOf === undefined
      ? []
      : [
          () =>
            holds(isOneMember(memberOf, subject, checker.fitting), {
              kind: 'notOneMember',
              union: memberOf,
            }),
        ]),
    ...(exactly === undefined
      ? []
      : [
          () =>
            judgedAs(relatesExactly(matching, exactly, subject), () => ({
              kind: 'notExactly',
              exactly,
            })),
        ]),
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
    const found = matching.asking.trait(subject, constraintOn(bound, subject, rules));
    if (isFailure(found)) {
      const shortfall: Shortfall =
        found === 'endless'
          ? { kind: 'endless', type: subject, bound }
          : { kind: 'unmetTrait', bound };
      return open ? { ...pendingAnswer, shortfall } : { ...noAnswer, shortfall };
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
  const bound = substituteConstraint(written, matching.bound, rules);
  if (!bound.arguments.some((argument) => mentionsVariable(matching, argument))) {
    return bound;
  }
  const sought = constraintOn(bound, subject, rules);
  const relating = checker.fitting
    .proposedInstantiations(subject, bound.trait)
    .map(({ constraint }) => constraint)
    .filter(
      (met) =>
        probed(matching, () => relatesConstraint(matching, sought, met, rules)).kind === 'yes',
    );
  const closest = relating.find((met) =>
    relating.every((other) => constraintFits(met, other, checker.fitting)),
  );
  if (closest === undefined) {
    return bound;
  }
  // It held as a probe, so binding it holds the same.
  relatesConstraint(matching, sought, closest, rules);
  return substituteConstraint(bound, matching.bound, rules);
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
    const judged = everyJudged(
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
