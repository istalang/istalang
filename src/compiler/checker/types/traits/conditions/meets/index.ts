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
 * - What a trait asks is the asker's (./asking.ts): a probe reports nothing, a search keeps its
 *   goals.
 */

import { unreachable } from '../../../../../../foundation/structures/unreachable.ts';
import { substituteCondition } from '../../../conditions/condition/index.ts';
import { type Implying, isWithin } from '../../../conditions/implication.ts';
import { isOneMember } from '../../../fitting/member-arguments.ts';
import { UnfoldingPairs } from '../../../identity/unfolding-pairs.ts';
import { awaitsInstantiation } from '../../../parts/knowing.ts';
import { constraintOn } from '../../../parts/substitution.ts';
import {
  type NotYet,
  noAnswer,
  pendingAnswer,
  type YesAnswer,
  yesAnswer,
} from '../../../type/answers.ts';
import type {
  Condition,
  ConditionVariable,
  Conjunction,
  Shortfall,
} from '../../../type/conditions.ts';
import type { OpenKey, Type } from '../../../type/index.ts';
import type { Asking } from './asking.ts';
import { implyingThrough } from './implying.ts';
import { everyJudged, type Judged, judgedAs, type Matching, tried } from './matching.ts';
import { relatesExactly } from './relations.ts';
import { shapeJudged } from './shapes.ts';

/**
 * Whether a subject meets a condition: when it does, what each of its variables is; else what it
 * lacks, which a "not yet" knows only when no variable is left unbound.
 */
export type Met =
  | (YesAnswer & { readonly bound: ReadonlyMap<OpenKey, Type> })
  | Exclude<Judged, YesAnswer>;

/** Where a condition stands: on the subject asked, or on a field of it as a shape's entry. */
type Standing = 'asked' | 'entry';

/** Whether `subject` meets `condition`, asked through `asking`, its variables bound (the banner). */
export function meets(subject: Type, condition: Condition, asking: Asking): Met {
  const matching: Matching = {
    asking,
    variables: new Set(condition.variables.map(({ variable }) => variable)),
    bound: new Map(),
    unfolding: new UnfoldingPairs(),
  };
  const judged = conditionJudged(matching, subject, condition, 'asked');
  return judged.kind === 'yes' ? { ...judged, bound: matching.bound } : judged;
}

/**
 * What `subject` lacks to meet `condition`, which names no variable; nothing when it meets it.
 */
export function shortfallOf(
  subject: Type,
  condition: Condition,
  asking: Asking,
): Shortfall | undefined {
  const met = meets(subject, condition, asking);
  if (met.kind === 'yes') {
    return undefined;
  }
  return met.shortfall ?? unreachable('A condition naming no variable knows what it lacks.');
}

/** Implication as `asking` judges it (types/conditions/implication.ts). */
export function implyingAt(asking: Asking): Implying {
  return implyingThrough(
    asking.checker.typeRules,
    (subject, condition) => meets(subject, condition, asking).kind === 'yes',
  );
}

/** Whether `subject`, standing as `standing` says, meets one of `condition`'s alternatives. */
function conditionJudged(
  matching: Matching,
  subject: Type,
  condition: Condition,
  standing: Standing,
): Judged {
  const each: (Shortfall | undefined)[] = [];
  let open: NotYet | undefined;
  for (const alternative of condition.alternatives) {
    const judged: Judged = tried(matching, () =>
      everyJudged([
        () => conjunctionJudged(matching, alternative, subject, standing),
        ...(standing === 'asked'
          ? condition.variables.map((variable) => () => ownConditionJudged(matching, variable))
          : []),
      ]),
    );
    if (judged.kind === 'yes') {
      return judged;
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

/** Whether `subject` meets `conjunction`, in the order the banner gives. */
function conjunctionJudged(
  matching: Matching,
  { memberOf, exactly, within, shape, traits }: Conjunction,
  subject: Type,
  standing: Standing,
): Judged {
  const { checker } = matching.asking;
  const rules = checker.typeRules;
  const open = standing === 'asked' && awaitsInstantiation(subject);
  const decided = (judged: Judged): Judged =>
    open && judged.kind === 'no' ? { ...pendingAnswer, shortfall: judged.shortfall } : judged;
  const holds = (holding: boolean, shortfall: Shortfall): Judged =>
    decided(holding ? yesAnswer : { ...noAnswer, shortfall });
  const entry = (field: Type, entryCondition: Condition) =>
    conditionJudged(matching, field, entryCondition, 'entry');
  return everyJudged([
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
      : [() => holds(isWithin(subject, within, rules), { kind: 'notWithin', within })]),
    ...(shape === undefined ? [] : [() => decided(shapeJudged(matching, shape, subject, entry))]),
    ...traits.map(
      (bound) => () =>
        holds(matching.asking.trait(subject, constraintOn(bound, subject, rules)), {
          kind: 'unmetTrait',
          bound,
        }),
    ),
  ]);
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
