/**
 * A call of a function value an instance holds, the caller's own or one it was spawned from, run at
 * once in its holder, as a function bound in an instance's slot (../slots.ts) answers the calls of
 * the instances spawned from it (§18): the holder plays the host, as a host's extern is called
 * (§17.3). Within one instance it is a call of the caller's own run (within.ts); across two, an
 * input of the holder's segment followed by messages each side applies as its own (across.ts), what
 * crosses rebuilt as between a host and its caller (crossing.ts).
 */

import type { Value } from '../../../../definition/values/values.ts';
import type { Run } from '../../run.ts';
import { HeldCall } from './across.ts';
import { calledWithin } from './within.ts';

/** A function bound to entry `target` and the instance holding it, which may be the caller's own. */
export interface HeldFunction {
  readonly holder: string;
  readonly target: number;
}

/** What `held` gives `caller`'s call with `passed`, made the caller's own. */
export function calledIn(
  caller: Run,
  { holder, target }: HeldFunction,
  passed: readonly Value[],
): Value {
  if (holder === caller.instance.name) {
    return calledWithin(caller, target, passed);
  }
  const call = new HeldCall(holder, target, passed);
  caller.world.callIn(holder, (run) => call.answerIn(run));
  return call.answerFor(caller);
}
