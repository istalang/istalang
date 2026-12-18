/**
 * The run's own primitives (ir-first design, decision 6): what the prelude's futures, resolvers and
 * waits, written in Istalang, stand on, given to its natives as a capability
 * (runtime/natives/run-primitives.ts `WithRun`). Every backend implements these; the std's
 * other natives reach the run only through the other capabilities they are given (capabilities.ts).
 *
 * - A pending future keeps what waits on it as the prelude keeps it (`waiting`, prelude.ista
 *   `_Waiters`): the run calls it as the future settles (`Run.settle`, §15.2), or, as code its disposal
 *   runs, as it is disposed first. Which resolvers wait, in what order, and which can still decide
 *   are the prelude's.
 * - `later` readies a call of its own, as a `Resolver.of` callback and an `onCancel` run (§15.4).
 * - `unpark` readies a parked call to resume with its wait's decided position; a wait decided
 *   before its call parks readies it all the same, as awaiting still yields (§15.1), unless the call
 *   goes on without parking (`stayRunning`), as a `select` that doesn't wait does.
 * - A call holds the futures its wait's cases are registered on (`awaiting`) until the wait is let
 *   go of (`waitEnded`): the run holds them, since a future may reach whatever its callbacks do, so
 *   no value of the program's could hold them without a cycle the analysis of lifetimes would
 *   refuse. A trace reads them too, for the call awaiting a future (executions.ts `awaitChain`).
 */

import type { Value } from '../../definition/values/values.ts';
import type { RunPrimitives, Waiting } from '../natives/run-primitives.ts';
import type { Execution } from './objects/execution.ts';
import { Future, waitingValues } from './objects/future.ts';
import type { Run } from './run.ts';

/** `future` given as a value, the handle of one. */
const futureOf = (value: Value) => value as unknown as Future;

/** `call` given as a value, the handle of one. */
const callOf = (value: Value) => value as unknown as Execution;

/** The primitives of `run`. */
export function runPrimitivesOf(run: Run): RunPrimitives {
  return { ...futurePrimitives(run), ...callPrimitives(run) };
}

/** What futures, what waits on them and their settling stand on. */
function futurePrimitives(run: Run) {
  return {
    settled: (given: Value) => futureOf(given).settled,
    valueOf: (given: Value) => futureOf(given).value,
    waitersOf: (given: Value) => futureOf(given).waiting?.waiters,
    followed: (given: Value) => run.invocations.follows(futureOf(given)),
    cameToWait: (given: Value, taken: Value) => run.heldCalls.cameToWait(futureOf(given), taken),
    wait: (given: Value, waiting: Waiting) => {
      for (const value of waitingValues(waiting)) {
        run.lifetimes.hold(value);
      }
      futureOf(given).waiting = waiting;
    },
    settleAll: (given: readonly Value[], value: Value) => {
      const futures = given.map(futureOf);
      for (const _ of futures) {
        run.lifetimes.hold(value);
      }
      run.settleTogether(futures.map((each) => [each, value] as const));
    },
    pendingFuture: () => new Future(run.newId()) as unknown as Value,
    settle: (given: Value, value: Value) => {
      run.lifetimes.hold(value);
      run.settle(futureOf(given), value);
    },
  };
}

/** What calls readied, parked and unparked stand on. */
function callPrimitives(run: Run) {
  return {
    later: (callback: Value) => {
      run.lifetimes.hold(callback);
      run.queue.call(callback, []);
    },
    unpark: (given: Value, position: Value) => run.executions.unpark(callOf(given), position),
    awaiting: (given: Value, future: Value) => {
      run.lifetimes.hold(future);
      callOf(given).awaiting.push(future);
    },
    waitEnded: (given: Value) => run.lifetimes.letGo(...callOf(given).awaiting.splice(0)),
    stayRunning: (given: Value) => run.queue.unready(callOf(given)),
  };
}
