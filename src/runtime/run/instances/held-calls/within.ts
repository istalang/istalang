/**
 * A call of a function the caller's own instance holds (§18): run in the caller's run, what it gives
 * the caller's at once. A future it gives is followed by one of the caller's, a call into the
 * instance waiting on it (invocations.ts), so following it is waiting on it: the follower settles in
 * the same event, and a run read back from the instance's snapshot answers its own follower again,
 * the invocation kept by its future's id and told the run it is read back into (`readBack`).
 */

import type { Value } from '../../../../definition/values/values.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import { Future } from '../../objects/future.ts';
import type { Run } from '../../run.ts';
import type { InvocationEnd } from '../instances.ts';
import type { Invocation } from '../invocations.ts';
import { answerOf, callerHearsNothing, holderPanicked, servedIn } from './answering.ts';
import { arrived, crossed } from './crossing.ts';

/** What the function bound to entry `target` in `run`, its own, gives its call with `passed`. */
export function calledWithin(run: Run, target: number, passed: readonly Value[]): Value {
  const given = passed.map((each) => crossed(each, true));
  const answer = answerOf(run, target, given, false);
  if (answer === undefined) {
    throw holderPanicked(run.instance.name);
  }
  if (answer instanceof Future) {
    return run.lifetimes.adopt(new WithinFollow(run, answer).follower as unknown as Value);
  }
  const value = arrived(run, crossed(answer, true), true);
  run.lifetimes.letGo(answer);
  return run.lifetimes.adopt(value);
}

/** A future of the caller's following `answer`, its own: the invocation answering it (the banner). */
class WithinFollow implements Invocation {
  readonly root = false;
  readonly hears = callerHearsNothing;
  #run: Run;
  #follower: Future;

  constructor(run: Run, answer: Future) {
    this.#run = run;
    this.#follower = new Future(run.newId());
    this.#follower.cancels.push(() => this.#run.invocations.withdraw(this));
    run.invocations.attach(answer, this);
    servedIn(run, answer);
  }

  get follower(): Future {
    return this.#follower;
  }

  answer(end: InvocationEnd): void {
    // An instance that ends first leaves its follower pending, as a host that never fills one does.
    if (end.kind === 'returned') {
      const run = this.#run;
      run.settleArrived(this.#follower, arrived(run, crossed(end.value, true), true));
    }
  }

  /** Answers, from now on, the follower `run`, read back from the instance's snapshot, made. */
  readBack(run: Run): void {
    const kept = run.arrivals.readBack(this.#follower.object);
    if (!(kept instanceof Future)) {
      unreachable('A snapshot keeps the follower of a call it keeps running.');
    }
    this.#run = run;
    this.#follower = kept;
    kept.cancels.push(() => this.#run.invocations.withdraw(this));
  }
}
