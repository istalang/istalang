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
 * What a question past its budget reads as at a site deciding now: failing, while deciding, so a
 * choice errs toward the ordinary report; holding only where a failed choice is asked again, so one
 * it alone failed is reported as too large (`budgetReadingOf`). Each site states its reading.
 */
export type BudgetReading = 'holds' | 'fails';

/** Whether `answer` surely holds now: a yes; past its budget, as `budget` reads; never pending. */
export function mustHold(answer: Answer, budget: BudgetReading): boolean {
  switch (answer.kind) {
    case 'yes':
      return true;
    case 'no':
      return false;
    default:
      return answer.cause === 'budget' && budget === 'holds';
  }
}

/**
 * Whether `answer` may still hold: not a no; a pending one, whose settling decides it again; past
 * its budget, as `budget` reads.
 */
export function mayHold(answer: Answer, budget: BudgetReading): boolean {
  switch (answer.kind) {
    case 'yes':
      return true;
    case 'no':
      return false;
    default:
      return answer.cause === 'pending' || budget === 'holds';
  }
}

/** Whether `answer` waits on a type not known yet, which settling decides again (`pending`). */
export function isPending(answer: Answer): boolean {
  return answer.kind === 'notYet' && answer.cause === 'pending';
}

/** How a caller decides a question past its budget where a choice is made now (`TypeRules`). */
interface BudgetPolicy {
  readonly budgetHolds?: boolean | undefined;
}

/** The budget reading of `rules`: holding only where they ask a failed choice again. */
export function budgetReadingOf(rules: BudgetPolicy): BudgetReading {
  return rules.budgetHolds === true ? 'holds' : 'fails';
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

/**
 * Whether every item's answer holds, asking no further once one doesn't: that item's own no, else
 * the most telling not yet, else yes.
 */
export function everyAnswer<Item, Found extends Answer = Answer>(
  items: Iterable<Item>,
  answerOf: (item: Item) => Found,
): Found | YesAnswer {
  let open: (Found & NotYet) | undefined;
  for (const item of items) {
    const answer = answerOf(item);
    if (answer.kind === 'no') {
      return answer;
    }
    if (answer.kind === 'notYet') {
      open = moreTelling(open, answer as Found & NotYet);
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
export function everyAsked<Found extends Answer>(
  asks: readonly (() => Found)[],
): Found | YesAnswer {
  return everyAnswer(asks, (ask) => ask());
}

/** Whether some question `asks` asks holds, asking none after one that does. */
export function someAsked(asks: readonly (() => Answer)[]): Answer {
  return someAnswer(asks, (ask) => ask());
}

/**
 * Of two "not yet"s, the one a message should give: the first, unless only the second ran out of
 * budget.
 */
function moreTelling<Open extends NotYet>(first: Open | undefined, second: Open): Open {
  return first === undefined || (second.cause === 'budget' && first.cause !== 'budget')
    ? second
    : first;
}
