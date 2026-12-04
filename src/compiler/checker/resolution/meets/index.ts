/**
 * Whether a subject meets a condition (proposal 22 Rule 2): the one judge of a condition, for a
 * type `match` case (§4.6), which reads what each `infer` variable is bound to, and for every bound
 * a subject is held to, which words what it lacks (`Shortfall`, types/text/condition-text.ts).
 *
 * - An alternative holds when its relations do, in a fixed order (`memberOf`, `exactly`, `within`,
 *   the shape, the traits), then each variable meets its own condition with what every variable
 *   was bound to substituted; the first alternative holding wins, what a failed one bound undone
 *   (./matching.ts `tried`). Meeting none, the subject lacks what it lacks for each.
 * - `exactly` relates a pattern (./relations.ts), binding the variables it names; a shape's entries
 *   are conditions on its fields, judged here again (./shapes.ts).
 * - The subject asked is undecided while it isn't known: a relation it doesn't meet yet, but for
 *   `exactly`, which decides that itself, is "not yet", as what it becomes might meet it. An entry
 *   binding nothing is decided, as a bound on the field it holds.
 * - What a trait asks is the asker's (./matching.ts): a probe reports nothing, a search keeps its
 *   goals.
 */

import { isFailure } from '../../contexts/goals.ts';
import type { Witness } from '../../surface/calls/resolved-call.ts';
import { substituteCondition, variablesOf } from '../../types/conditions/condition/index.ts';
import { isOneMember } from '../../types/fitting/member-arguments.ts';
import { UnfoldingPairs } from '../../types/identity/unfolding-pairs.ts';
import { awaitsInstantiation } from '../../types/parts/knowing.ts';
import { constraintOn } from '../../types/parts/substitution.ts';
import {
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
import type { Asking } from './matching.ts';
import { everyJudged, type Judged, judgedAs, type Matching, tried } from './matching.ts';
import { relatesExactly, relatesWithin } from './relations.ts';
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
  const matching: Matching = {
    asking,
    variables: new Set(variablesOf(condition).map(({ variable }) => variable)),
    bound: new Map(),
    unfolding: new UnfoldingPairs(),
  };
  const judged = conditionJudged(matching, subject, condition, 'asked');
  return judged.kind === 'yes' ? { ...judged, bound: matching.bound } : judged;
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
      const own = everyJudged(
        standing === 'asked'
          ? alternative.variables.map((variable) => () => ownConditionJudged(matching, variable))
          : [],
      );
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
    conditionJudged(matching, field, entryCondition, 'entry');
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
  for (const bound of traits) {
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
 * Whether `variable`, bound to a type, meets its own condition (§4.6), with what every variable is
 * bound to substituted.
 */
function ownConditionJudged(
  matching: Matching,
  { variable, condition }: ConditionVariable,
): Judged {
  const type = matching.bound.get(variable);
  if (type === undefined) {
    // Bound nothing: its pattern is undecided, which decides the question.
    return pendingAnswer;
  }
  const rules = matching.asking.checker.typeRules;
  return conditionJudged(
    matching,
    type,
    substituteCondition(condition, matching.bound, rules),
    'asked',
  );
}
