/**
 * What wakes an instance a host runs: its timer, and the end of an instance it awaits (§17.1). Both
 * are read from the instance's committed state, after each activation and from the store at a
 * start, so nothing about them is stored.
 *
 * - **An awaited instance that ended already** wakes its awaiter at once: it may have ended while
 *   the awaiter ran, which no later activation would tell of.
 * - **A ready instance,** spawned and not run yet (a retry leaves its spawns so), is woken at once.
 */

import type { Clock } from '../runtime/clock.ts';
import type { InstanceState } from '../runtime/instance-state.ts';

export interface WakesOptions {
  readonly clock: Clock;
  /** Where `instance` stands at its last commit, or nothing for one this host doesn't wake. */
  readonly stateOf: (instance: string) => InstanceState | undefined;
  readonly wake: (instance: string) => void;
}

export interface Wakes {
  /** Plans `instance`'s wake as its committed state says, in place of what was planned. */
  readonly arm: (instance: string) => void;
  /** Stops `instance`'s timer and forgets what it awaited. */
  readonly disarm: (instance: string) => void;
  /** Wakes `instance` at `time`, whatever its state says, in place of its timer. */
  readonly wakeAt: (instance: string, time: bigint) => void;
  /** Wakes the awaiters of the instances that ended. */
  readonly wakeAwaitersOf: (ended: readonly string[]) => void;
}

const ENDED: ReadonlySet<InstanceState['kind']> = new Set(['finished', 'panicked', 'terminated']);

export function wakes({ clock, stateOf, wake }: WakesOptions): Wakes {
  const timers = new Map<string, AbortController>();
  /** Each awaited instance's awaiters, and what each awaiter awaits. */
  const awaiters = new Map<string, Set<string>>();
  const awaiting = new Map<string, readonly string[]>();
  const hasEnded = (instance: string): boolean => {
    const state = stateOf(instance);
    return state !== undefined && ENDED.has(state.kind);
  };
  const disarm = (instance: string): void => {
    timers.get(instance)?.abort();
    timers.delete(instance);
    for (const awaited of awaiting.get(instance) ?? []) {
      awaiters.get(awaited)?.delete(instance);
    }
    awaiting.delete(instance);
  };
  const wakeAt = (instance: string, time: bigint): void => {
    timers.get(instance)?.abort();
    const timer = new AbortController();
    timers.set(instance, timer);
    clock.until(time, timer.signal).then(() => timer.signal.aborted || wake(instance));
  };
  return {
    disarm,
    wakeAt,
    arm: (instance) => {
      disarm(instance);
      const state = stateOf(instance);
      if (state?.kind === 'ready') {
        wake(instance);
      }
      if (state?.kind !== 'waiting') {
        return;
      }
      awaiting.set(instance, state.watching);
      for (const awaited of state.watching) {
        awaiters.set(awaited, (awaiters.get(awaited) ?? new Set()).add(instance));
      }
      if (state.watching.some(hasEnded)) {
        wake(instance);
      } else if (state.until !== undefined) {
        wakeAt(instance, state.until);
      }
    },
    wakeAwaitersOf: (ended) => {
      for (const each of ended) {
        for (const awaiter of awaiters.get(each) ?? []) {
          wake(awaiter);
        }
        awaiters.delete(each);
      }
    },
  };
}
