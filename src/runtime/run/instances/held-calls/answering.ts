/**
 * The holder's side of a held function's call (§18): the function bound to an entry, run with what
 * the call passes, and what runs as the holder's own code comes to wait on a future it gave.
 */

import type { Value } from '../../../../definition/values/values.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Panic } from '../../../natives/panic.ts';
import type { Future } from '../../objects/future.ts';
import type { Run } from '../../run.ts';

/**
 * What the function bound to entry `target` in `holder` gives for `given`, which it holds while the
 * function runs: as a call of its own, `ownCall`, for a call from another instance, as a readied
 * callback is; none where it panicked, ending the holder's instance.
 */
export function answerOf(
  holder: Run,
  target: number,
  given: readonly Value[],
  ownCall: boolean,
): Value | Future | undefined {
  const called =
    holder.slots.boundHere(target) ?? unreachable('A held call is made of a bound function.');
  const held = given.map((each) => holder.lifetimes.adopt(each));
  const call = () => holder.callValue(called, held) as Value | Future | undefined;
  const answer = ownCall ? holder.executions.asCall(call) : call();
  holder.lifetimes.letGo(...held);
  return answer;
}

/**
 * Runs, in `run`, what runs as its own code comes to wait on `answer`, if it is pending, as the
 * prelude's `onAwait` does: so a slot serves a take the function gave (§15.1), and an answer
 * following another instance's in turn tells that one.
 */
export function servedIn(run: Run, answer: Future): void {
  if (answer.settled) {
    return;
  }
  run.heldCalls.cameToWait(answer, undefined);
  if (answer.waiting !== undefined) {
    run.lifetimes.letGo(run.callValue(answer.waiting.awaited, []) as Value);
  }
}

/** The panic of a call whose holder, the instance `holder`, panicked answering it. */
export function holderPanicked(holder: string): Error {
  return new Panic(`The instance ${holder} holding the called function panicked.`);
}

/** A held call's caller never hears its holder's panic, the holder's own to report (`Invocation.hears`). */
export const callerHearsNothing = (): boolean => false;
