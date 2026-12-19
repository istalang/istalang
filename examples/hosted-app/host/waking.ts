/**
 * What wakes an instance the host runs (host.ts): its timer, and the end of an instance it waits on.
 * Both are read from each instance's committed state after an activation ran it, and from the store
 * when the host starts, so work persisted before a restart resumes; nothing about them is stored.
 */

import type { Clock } from 'istalang/clock';
import type { Runtime } from 'istalang/runtime';

export interface WakingOptions {
  readonly inspect: Runtime['inspect'];
  readonly clock: Clock;
  /** Whether the instance runs elsewhere, so nothing here wakes it. */
  readonly elsewhere: (instance: string) => boolean;
  readonly wake: (instance: string) => unknown;
}

export function waking({ inspect, clock, elsewhere, wake }: WakingOptions) {
  const timers = new Map<string, AbortController>();
  const watchers = new Map<string, Set<string>>();
  /** What each instance watches, so a new state replaces what it watched before. */
  const watched = new Map<string, readonly string[]>();
  return {
    /** Arms `instance`'s timer and records what it watches, as its committed state says. */
    stand: (instance: string): void => {
      timers.get(instance)?.abort();
      timers.delete(instance);
      for (const each of watched.get(instance) ?? []) {
        watchers.get(each)?.delete(instance);
      }
      const { state } = elsewhere(instance) ? { state: undefined } : inspect(instance);
      if (state?.kind !== 'waiting') {
        watched.delete(instance);
        return;
      }
      watched.set(instance, state.watching);
      for (const each of state.watching) {
        watchers.set(each, (watchers.get(each) ?? new Set()).add(instance));
      }
      if (state.until !== undefined) {
        const stop = new AbortController();
        timers.set(instance, stop);
        clock.until(state.until, stop.signal).then(() => stop.signal.aborted || wake(instance));
      }
    },
    /** Wakes whatever waited on the instances that ended. */
    ended: (instances: readonly string[]): void => {
      for (const ended of instances) {
        for (const watcher of watchers.get(ended) ?? []) {
          wake(watcher);
        }
        watchers.delete(ended);
      }
    },
  };
}
