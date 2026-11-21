/**
 * Answers combine as Kleene's three-valued logic (proposal 21, Rule 2): a "yes" decides a
 * disjunction and a "no" a conjunction, and of two "not yet"s the budget's is the one kept, in
 * whatever order they come; collapsed where a choice is made now by `mustHold` and `mayHold`, past
 * the budget as the site reads it.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Answer,
  type BudgetReading,
  budgetAnswer,
  everyAnswer,
  firstHolding,
  mayHold,
  mustHold,
  noAnswer,
  pendingAnswer,
  someAnswer,
  yesAnswer,
} from './answers.ts';

const answers = fc.array(fc.constantFrom<Answer>(yesAnswer, noAnswer, pendingAnswer, budgetAnswer));

/** The "not yet" a list's undecided answers combine to, if any. */
function notYetOf(list: readonly Answer[]): Answer | undefined {
  if (list.includes(budgetAnswer)) {
    return budgetAnswer;
  }
  return list.includes(pendingAnswer) ? pendingAnswer : undefined;
}

describe('answers combined', () => {
  it('hold for some item where one holds, else the budget wins over a pending one', () => {
    fc.assert(
      fc.property(answers, (list) => {
        const some = list.includes(yesAnswer) ? yesAnswer : (notYetOf(list) ?? noAnswer);
        expect(someAnswer(list, (answer) => answer)).toBe(some);
      }),
    );
  });

  it('hold for every item unless one fails, else the budget wins over a pending one', () => {
    fc.assert(
      fc.property(answers, (list) => {
        const every = list.includes(noAnswer) ? noAnswer : (notYetOf(list) ?? yesAnswer);
        expect(everyAnswer(list, (answer) => answer)).toBe(every);
      }),
    );
  });

  it('give the first item that holds, asking none after it', () => {
    fc.assert(
      fc.property(answers, (list) => {
        const asked: number[] = [];
        const { holding } = firstHolding(list.entries(), ([index, answer]) => {
          asked.push(index);
          return answer;
        });
        const first = list.indexOf(yesAnswer);
        expect(holding?.[0]).toBe(first < 0 ? undefined : first);
        expect(asked).toEqual(list.slice(0, first < 0 ? list.length : first + 1).map((_, i) => i));
      }),
    );
  });
});

describe('answers collapsed', () => {
  const readings: readonly BudgetReading[] = ['holds', 'fails'];
  const table = [
    { name: 'yes', answer: yesAnswer, must: () => true, may: () => true },
    { name: 'no', answer: noAnswer, must: () => false, may: () => false },
    { name: 'pending', answer: pendingAnswer, must: () => false, may: () => true },
    {
      name: 'budget',
      answer: budgetAnswer,
      must: (budget: BudgetReading) => budget === 'holds',
      may: (budget: BudgetReading) => budget === 'holds',
    },
  ];

  it.each(table)('read a $name answer as the truth table says', (row) => {
    for (const budget of readings) {
      expect(mustHold(row.answer, budget)).toBe(row.must(budget));
      expect(mayHold(row.answer, budget)).toBe(row.may(budget));
    }
  });
});
