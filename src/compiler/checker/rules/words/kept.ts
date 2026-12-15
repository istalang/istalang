/**
 * What a function's summary says it does with each of its by-value parameters' own values (proposal
 * 25B, rules 4 and 5): keeps it after the call, gives it in its result, or neither. The words
 * written on a parameter are checked against these, one reading for every function.
 *
 * - **Kept** means an effect makes something else hold the parameter's value, or a part of it
 *   inside the value (`keeps o in a`): a handle's state, a `&` parameter's place, a global, a cell.
 *   A part read through a handle the value holds is that handle's state, no part of the value, as an
 *   item read out of a collection is its own node, whose keeps are the copy demands' (rule 2); and a
 *   part that takes no word itself (a handle the value holds, an `Int`) never copies kept. A node
 *   kept is written as kept by every input reaching it, so a value keeps only where no deeper part
 *   of it is written kept too: a struct whose handle is kept reads `keeps s` beside `keeps s.h`,
 *   and only the handle is. An effect putting only what the value reaches somewhere (`inside`) is
 *   how a clone of it, or a value sharing its nodes, is kept, which the summary can't tell from an
 *   element of it kept: only the value itself counts, and an element kept is the copy demands' to
 *   find (rule 2), a second holder leaving.
 * - **Given** means its result, or the value a future it gives settles with, holds it: reaches it
 *   (a closure capturing it), or is it where that result holds a function itself. For a value that
 *   is no keep (returning isn't keeping, rule 4); for one that may be a function it is a call after
 *   the call, which `esc` says (rule 4). A result read out of what a function value reaches, or
 *   given by calling it, holds no function; nor does one narrowed to a union's other members and
 *   given where the result holds no function (`case v: v` after a function's case). The result's
 *   type decides, never the narrowed value's: a result that may hold a function counts any value of
 *   the parameter given in it, a conservative reading kept simple on purpose.
 */

import { wordsTakenBy } from '../../types/type/functions/words-taken.ts';
import { isParameterPart } from '../lifetimes/analysis/state/paths.ts';
import { type Input, sameInput } from '../lifetimes/input.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';

/**
 * Whether `input` is parameter `index`'s value, or a part of it inside the value, never a handle's
 * state; with `items`, an item read out of a collection it is counts too (the banner).
 */
export function isOwnPartOf(input: Input, index: number, items = true): boolean {
  return isParameterPart(input, (each) => each === index, items);
}

/**
 * Whether `summary` keeps parameter `index`'s value after the call (the banner); with `items`, an
 * item of it kept counts too, which is the reading an unneeded `esc` is warned of by.
 */
export function keepsParameter(summary: Summary, index: number, items = false): boolean {
  const own = (input: Input) => isOwnPartOf(input, index, items);
  const kept = summary.effects.map(({ to }) => to).filter(own);
  return summary.effects.some(
    ({ to, inside }) =>
      !inside &&
      own(to) &&
      (to.kind !== 'path' || wordsTakenBy(to.type) !== 'none') &&
      !kept.some((other) => isDeeperPart(other, to)),
  );
}

/** Whether `input` is a part of `whole`, below it. */
function isDeeperPart(input: Input, whole: Input): boolean {
  return input.kind === 'path' && (sameInput(input.of, whole) || isDeeperPart(input.of, whole));
}

/**
 * Whether what `summary`'s call gives holds parameter `index`'s value (the banner), where
 * `holdsFunction` says whether that result holds a function.
 */
export function givesParameter(summary: Summary, index: number, holdsFunction: boolean): boolean {
  return [...summary.result.relations, ...summary.gives.relations].some(
    ({ input, relation }) =>
      (relation === 'reaches' || (relation === 'aliases' && holdsFunction)) &&
      isOwnPartOf(input, index),
  );
}
