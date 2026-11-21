/**
 * Whether a question about types holds (proposal 21, Rule 2): yes, no, or not yet, while it depends
 * on a type not known yet (`pending`) or reads more than a question may (`budget`), so a caller can
 * word its message ("write the type", "the question is too large").
 *
 * - The seam answers with it (type-rules.ts), so it sits beside the representation.
 * - The four answers are interned: every question returns one of these constants, never a fresh
 *   literal, so two answers compare by identity, which the algebra's entries tables replay by.
 * - Answers combine as Kleene's three-valued logic: a "no" decides a conjunction and a "yes" a
 *   disjunction whatever else is not yet known. Where two "not yet"s meet, `budget` wins, so a
 *   question that ran out says so rather than asking for a type already written.
 */

/** A question decided to hold. */
export interface YesAnswer {
  readonly kind: 'yes';
}

/** A question decided not to hold. */
export interface NoAnswer {
  readonly kind: 'no';
}

/** A question not decided yet, and why. */
export interface NotYet {
  readonly kind: 'notYet';
  readonly cause: 'pending' | 'budget';
}

/** Whether a question about types holds: "not yet" while it depends on a type not known yet. */
export type Answer = YesAnswer | NoAnswer | NotYet;

export const yesAnswer: YesAnswer = Object.freeze({ kind: 'yes' });
export const noAnswer: NoAnswer = Object.freeze({ kind: 'no' });
export const pendingAnswer: NotYet = Object.freeze({ kind: 'notYet', cause: 'pending' });
export const budgetAnswer: NotYet = Object.freeze({ kind: 'notYet', cause: 'budget' });

/**
 * Whether `answer` is a decided yes: where a choice must be made now, "not yet" counts as no, so
 * every caller treating it so is found by this name (Rule 2).
 */
export function isYes(answer: Answer): boolean {
  return answer.kind === 'yes';
}

/**
 * Whether `answer` is a decided no: where a choice must be made now, "not yet" counts as yes, so
 * every caller treating it so is found by this name (Rule 2).
 */
export function isNo(answer: Answer): boolean {
  return answer.kind === 'no';
}

/** How a caller decides a question past its budget where a choice is made now (`TypeRules`). */
interface BudgetPolicy {
  readonly budgetHolds?: boolean | undefined;
}

/**
 * Whether `answer` holds where a choice is made now: a yes; a question past its budget only where
 * `rules` say it holds, as a failed choice asked again does (Rule 2).
 */
export function holdsNow(answer: Answer, rules: BudgetPolicy): boolean {
  return answer.kind === 'yes' || (answer === budgetAnswer && rules.budgetHolds === true);
}

/**
 * Whether `answer` rules a relation out now: a no; a question past its budget unless `rules` say
 * it holds; never a `pending` one, which only waits on a variable, whose settling decides it again.
 */
export function rulesOut(answer: Answer, rules: BudgetPolicy): boolean {
  return answer.kind === 'no' || (answer === budgetAnswer && rules.budgetHolds !== true);
}

/** The answer a decided question gets. */
export function answerFor(holds: boolean): Answer {
  return holds ? yesAnswer : noAnswer;
}

/** The answer of the opposite question: a "not yet" stays one. */
export function negatedAnswer(answer: Answer): Answer {
  switch (answer.kind) {
    case 'yes':
      return noAnswer;
    case 'no':
      return yesAnswer;
    default:
      return answer;
  }
}

/** Whether every item's answer holds, asking no further once one doesn't. */
export function everyAnswer<Item>(items: Iterable<Item>, answerOf: (item: Item) => Answer): Answer {
  let open: NotYet | undefined;
  for (const item of items) {
    const answer = answerOf(item);
    if (answer.kind === 'no') {
      return noAnswer;
    }
    if (answer.kind === 'notYet') {
      open = moreTelling(open, answer);
    }
  }
  return open ?? yesAnswer;
}

/** Whether some item's answer holds, asking no further once one does. */
export function someAnswer<Item>(items: Iterable<Item>, answerOf: (item: Item) => Answer): Answer {
  return firstHolding(items, answerOf).answer;
}

/**
 * Whether some item's answer holds, as `someAnswer`, with the first item whose answer does, asking
 * no further once one does.
 */
export function firstHolding<Item>(
  items: Iterable<Item>,
  answerOf: (item: Item) => Answer,
): { readonly answer: Answer; readonly holding?: Item } {
  let open: NotYet | undefined;
  for (const item of items) {
    const answer = answerOf(item);
    if (answer.kind === 'yes') {
      return { answer: yesAnswer, holding: item };
    }
    if (answer.kind === 'notYet') {
      open = moreTelling(open, answer);
    }
  }
  return { answer: open ?? noAnswer };
}

/** Whether every question `asks` asks holds, asking none after one that doesn't. */
export function everyAsked(asks: readonly (() => Answer)[]): Answer {
  return everyAnswer(asks, (ask) => ask());
}

/** Whether some question `asks` asks holds, asking none after one that does. */
export function someAsked(asks: readonly (() => Answer)[]): Answer {
  return someAnswer(asks, (ask) => ask());
}

/** Of two "not yet"s, the one a message should give: running out of budget. */
function moreTelling(first: NotYet | undefined, second: NotYet): NotYet {
  return first?.cause === 'budget' ? first : second;
}
