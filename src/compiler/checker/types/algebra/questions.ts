/**
 * The algebra's questions (proposal 21, Rule 1), each one of emptiness: whether a type is empty,
 * below another, equivalent to it, disjoint from it; and the tables a checker keeps their answers
 * in.
 *
 * - A question's answer is kept in the tables a checker registers when it is built
 *   (`algebraTables`), whose entries log what they read, so a later revision takes an answer over
 *   only where every read still answers alike; a question reached again while it runs, through the
 *   seam, answers `pendingAnswer`. Asked with rules no checker registered (a unit test's), a
 *   question is asked afresh each time.
 * - Every question goes through `emptyTogether`, so it is where a budget answer is counted, kept or
 *   not, for a choice to tell why it failed (`watchingBudget`).
 * - Cheap checks come first (design 3.5): one key is one type; atoms of two components share no
 *   value, and one never empty is below none of the other's; two types of one value each
 *   (`isOneValue`) of two keys share none.
 */

import type { TableOptions } from '../../../../foundation/structures/entries/entry.ts';
import type { EntryTable } from '../../../../foundation/structures/entries/index.ts';
import {
  type Answer,
  budgetAnswer,
  everyAnswer,
  noAnswer,
  pendingAnswer,
  yesAnswer,
} from '../type/answers.ts';
import type { FormVariance } from '../type/form-variance.ts';
import type { Type } from '../type/index.ts';
import { isPrimitive } from '../type/primitives.ts';
import type { AlgebraRules } from './algebra-rules.ts';
import { related } from './components.ts';
import { type Clause, componentOf, isOneValue } from './descriptors.ts';
import { emptinessQuestion } from './emptiness.ts';
import { clauseKey, keyOf } from './keys.ts';

/** How a checker makes an entries table (foundation/structures/entries/). */
export type TableFactory = <Key, Value, Context>(
  options: TableOptions<Key, Value, Context>,
) => Pick<EntryTable<unknown, Key, Value, Context>, 'get'>;

/** The emptiness answers of the program each registered rules object belongs to. */
const registered = new WeakMap<object, Pick<EntryTable<unknown, string, Answer, Clause>, 'get'>>();

/**
 * Registers the tables keeping the answers of questions asked with `rules`, made by `table`, the
 * checker's own: called once, when the checker is built, so a revision taking over an entry that
 * read one finds it by name before any question is asked.
 */
export function algebraTables(rules: AlgebraRules, table: TableFactory): void {
  registered.set(
    rules,
    table<string, Answer, Clause>({
      name: 'algebra emptiness',
      compute: (_key, { pos, neg }) => emptinessQuestion(pos, neg, rules),
      cyclic: { standIn: () => pendingAnswer },
    }),
  );
}

/** How many questions answered `budgetAnswer`, kept or asked afresh: what `watchingBudget` reads. */
let budgetsSpent = 0;

/** Whether no value is of every type of `pos` and of no type of `neg`, kept where registered. */
export function emptyTogether(
  pos: readonly Type[],
  neg: readonly Type[],
  rules: AlgebraRules,
): Answer {
  const table = registered.get(rules);
  const answer =
    table === undefined
      ? emptinessQuestion(pos, neg, rules)
      : table.get(clauseKey(pos, neg), { pos, neg });
  if (answer === budgetAnswer) {
    budgetsSpent += 1;
  }
  return answer;
}

/**
 * What `decide` gives, and whether a question it asked ran past its budget: one that counted as no
 * there, so a choice `decide` then fails is reported as too large, not as a mismatch (Rule 2).
 */
export function watchingBudget<Result>(decide: () => Result): {
  readonly result: Result;
  readonly ranOut: boolean;
} {
  const before = budgetsSpent;
  const result = decide();
  return { result, ranOut: budgetsSpent !== before };
}

/** Whether `type` holds no value, for every instantiation of its type parameters (Rule 1). */
export function isEmpty(type: Type, rules: AlgebraRules): Answer {
  return emptyTogether([type], [], rules);
}

/**
 * Whether every value of `lower` is a value of `upper`: `lower - upper` is empty. The error type,
 * explained already, is below and above everything.
 */
export function isBelow(lower: Type, upper: Type, rules: AlgebraRules): Answer {
  if (
    keyOf(lower) === keyOf(upper) ||
    lower.kind === 'error' ||
    upper.kind === 'error' ||
    isPrimitive(lower, 'Never')
  ) {
    return yesAnswer;
  }
  return surelyApart(lower, upper) ? noAnswer : emptyTogether([lower], [upper], rules);
}

/** Whether `first` and `second`, of different keys, each hold one value: never the same one. */
function oneValueEach(first: Type, second: Type): boolean {
  return isOneValue(first) && isOneValue(second);
}

/** Whether `first` and `second` hold the same values: each below the other, the keys first. */
export function equivalent(first: Type, second: Type, rules: AlgebraRules): Answer {
  if (keyOf(first) === keyOf(second)) {
    return yesAnswer;
  }
  return everyAnswer([false, true], (back) =>
    back ? isBelow(second, first, rules) : isBelow(first, second, rules),
  );
}

/** Whether `lower` relates to `upper` at a position of `variance` (../type/form-variance.ts). */
export function relatedAt(
  variance: FormVariance,
  lower: Type,
  upper: Type,
  rules: AlgebraRules,
): Answer {
  return related((pos, neg) => emptyTogether(pos, neg, rules), variance, [lower], upper);
}

/** Whether no value is a value of both `first` and `second`. */
export function areDisjoint(first: Type, second: Type, rules: AlgebraRules): Answer {
  if (keyOf(first) !== keyOf(second) && oneValueEach(first, second)) {
    return yesAnswer;
  }
  return apartComponents(first, second) ? yesAnswer : emptyTogether([first, second], [], rules);
}

/** Whether two atoms are of components that hold no value together (descriptors.ts). */
function apartComponents(first: Type, second: Type): boolean {
  const one = componentOf(first);
  const other = componentOf(second);
  return one !== undefined && other !== undefined && one !== other;
}

/**
 * Whether `lower`, of another key, is surely not below `upper` by their forms alone: each of one
 * value, or apart, `lower` never empty. A tuple, shape or nominal type may be empty (Rule 8), and an empty type is below all.
 */
function surelyApart(lower: Type, upper: Type): boolean {
  if (oneValueEach(lower, upper)) {
    return true;
  }
  const neverEmpty =
    (lower.kind === 'primitive' && lower.name !== 'Never') ||
    lower.kind === 'literal' ||
    lower.kind === 'function';
  return neverEmpty && apartComponents(lower, upper);
}
