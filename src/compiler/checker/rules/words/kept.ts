/**
 * What a function's summary says it does with each of its by-value parameters' own values (proposal
 * 25B, rules 4 and 5): keeps it after the call, gives it in its result, or neither. The words
 * written on a parameter are checked against these, one reading for every function.
 *
 * - **Kept** means an effect makes something else hold the parameter's value, or a part of it
 *   inside the value (`keeps o in a`): a handle's state, a `&` parameter's place, a global, a cell;
 *   or a call of a function input, a function parameter or a witness, is given it (or what holds
 *   it) where that input takes it `esc`, its words being the claim the unseen code keeps to.
 *   Callers substitute such a call with what they pass, so only these words read the claim.
 *   A part read through a handle the value holds is that handle's state, no part of the value, as an
 *   item read out of a collection is its own node, whose keeps are the copy demands' (rule 2); and a
 *   part that takes no word itself (a handle the value holds, an `Int`) never copies kept. A node
 *   kept is written as kept by every input reaching it, so a value keeps only where no deeper part
 *   of it is written kept too: a struct whose handle is kept reads `keeps s` beside `keeps s.h`,
 *   and only the handle is. An effect putting only what the value reaches somewhere (`inside`) is
 *   how a clone of it, or a value sharing its nodes, is kept, which the summary can't tell from an
 *   element of it kept: only the value itself counts, and an element kept is the copy demands' to
 *   find (rule 2), a second holder leaving.
 * - **Given** means its result, or the value a future it gives settles with, holds it (is it, or
 *   reaches it: a closure capturing it), and is asked only where that result's type holds a
 *   closure, whichever relation says so (§6.1: a bare `T` holds none). For a value that
 *   is no keep (returning isn't keeping, rule 4); for one that may be a function it is a call after
 *   the call, which `esc` says (rule 4). A result read out of what a function value reaches, or
 *   given by calling it, holds no function; nor does one narrowed to a union's other members and
 *   given where the result holds no function (`case v: v` after a function's case). The result's
 *   type decides, never the narrowed value's: a result that may hold a function counts any value of
 *   the parameter given in it, a conservative reading kept simple on purpose.
 */

import { wordsTakenBy } from '../../types/type/functions/words-taken.ts';
import { mayKeepArgument } from '../lifetimes/analysis/calls/unseen-given.ts';
import { isParameterPart } from '../lifetimes/analysis/state/paths.ts';
import { type Input, sameInput } from '../lifetimes/input.ts';
import type { Summary } from '../lifetimes/summaries/summary.ts';
import type { GivenValue } from '../lifetimes/summaries/summary-items.ts';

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
  const keptByEffect = summary.effects.some(
    ({ to, inside }) =>
      !inside &&
      own(to) &&
      (to.kind !== 'path' || wordsTakenBy(to.type) !== 'none') &&
      !kept.some((other) => isDeeperPart(other, to)),
  );
  return (
    keptByEffect ||
    summary.invocations.some(({ arguments: given, passings }) =>
      given.some(
        (value, position) =>
          mayKeepArgument(passings[position]) && holdsParameter(value, index, items),
      ),
    )
  );
}

/** Whether `input` is a part of `whole`, below it. */
function isDeeperPart(input: Input, whole: Input): boolean {
  return input.kind === 'path' && (sameInput(input.of, whole) || isDeeperPart(input.of, whole));
}

/**
 * Whether what `summary`'s call gives holds parameter `index`'s value (the banner); the caller asks
 * only where that result's type holds a closure.
 */
export function givesParameter(summary: Summary, index: number): boolean {
  return [summary.result, summary.gives].some((value) => holdsParameter(value, index));
}

/** Whether `value` is parameter `index`'s value or reaches it, a part of it inside it too. */
function holdsParameter(value: GivenValue, index: number, items = true): boolean {
  return value.relations.some(
    ({ input, relation }) =>
      (relation === 'reaches' || relation === 'aliases') && isOwnPartOf(input, index, items),
  );
}
