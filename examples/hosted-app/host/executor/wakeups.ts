/**
 * What wakes an instance an executor runs: its timer, and the end of an instance it awaits. Both are
 * read from the instance's committed state after each activation, and from the store at start;
 * nothing about them is stored.
 */

import type { Clock } from 'istalang/clock';
import type { Runtime } from 'istalang/runtime';

export interface WakeupsOptions {
  readonly runtime: Pick<Runtime, 'inspect'>;
  readonly clock: Clock;
  /** Whether the instance runs on the other side, so nothing here wakes it. */
  readonly moved: (instance: string) => boolean;
  readonly wake: (instance: string) => unknown;
}

export function wakeups({ runtime, clock, moved, wake }: WakeupsOptions) {
  const timers = new Map<string, AbortController>();
  /** Each awaited instance's awaiters, and what each awaiter awaits. */
  const awaiters = new Map<string, Set<string>>();
  const awaiting = new Map<string, readonly string[]>();
  /** Stops `instance`'s timer and forgets what it awaited. */
  const disarm = (instance: string): void => {
    timers.get(instance)?.abort();
    timers.delete(instance);
    for (const awaited of awaiting.get(instance) ?? []) {
      awaiters.get(awaited)?.delete(instance);
    }
    awaiting.delete(instance);
  };
  return {
    disarm,
    /** Arms `instance`'s timer and notes what it awaits, as its committed state says. */
    arm: (instance: string): void => {
      disarm(instance);
      const { state } = moved(instance) ? { state: undefined } : runtime.inspect(instance);
      if (state?.kind !== 'waiting') {
        return;
      }
      awaiting.set(instance, state.watching);
      for (const awaited of state.watching) {
        awaiters.set(awaited, (awaiters.get(awaited) ?? new Set()).add(instance));
      }
      if (state.until !== undefined) {
        const timer = new AbortController();
        timers.set(instance, timer);
        clock.until(state.until, timer.signal).then(() => timer.signal.aborted || wake(instance));
      }
    },
    /** Wakes the awaiters of the instances that ended. */
    wakeAwaitersOf: (ended: readonly string[]): void => {
      for (const each of ended) {
        for (const awaiter of awaiters.get(each) ?? []) {
          wake(awaiter);
        }
        awaiters.delete(each);
      }
    },
  };
}
