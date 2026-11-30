/**
 * Holds test/timeouts.ts's rule: once a run ends, every test and every suite's hooks that took more
 * than a third of its limit is warned of, so a drift shows before a loaded machine turns it into a
 * flaky timeout. It warns and never fails: a loaded machine passes a third for reasons unrelated
 * to the commit.
 *
 * A suite's hooks took its duration less its children's, both measured in the worker: hook events
 * reach a reporter throttled into packs, so a synchronous hook would read as instant timed here. The
 * reported API gives no suite's duration, so the walk reads the runner's tasks. Their limit is the
 * largest of the tests they set up (timeouts.ts). Under `describe.concurrent` the children's
 * durations overlap and add up to more than the suite's, so a slow hook there goes unreported.
 */

import {
  experimental_getRunnerTask,
  type Reporter,
  type TestModule,
  type Vitest,
} from 'vitest/node';
import { nearLimitShare } from './timeouts.ts';

/** What the walk reads of a runner task. */
export type TimedTask = {
  readonly name: string;
  readonly result?: { readonly duration?: number } | undefined;
} & (
  | { readonly type: 'test'; readonly timeout: number }
  | { readonly type: 'suite'; readonly tasks: readonly TimedTask[] }
);

export interface NearLimit {
  readonly name: string;
  readonly duration: number;
  readonly limit: number;
}

/** The tests under `task`, and the suites' hooks, that took more than their share of their limit. */
export function nearLimits(task: TimedTask, parent?: string): readonly NearLimit[] {
  const name = parent === undefined ? task.name : `${parent} > ${task.name}`;
  const duration = task.result?.duration;
  if (task.type === 'test') {
    return duration !== undefined && duration > task.timeout * nearLimitShare
      ? [{ name, duration, limit: task.timeout }]
      : [];
  }
  const children = task.tasks.flatMap((child) => nearLimits(child, name));
  const limit = Math.max(0, ...task.tasks.map(largestLimit));
  const hooks =
    (duration ?? 0) - task.tasks.reduce((sum, child) => sum + (child.result?.duration ?? 0), 0);
  return limit > 0 && hooks > limit * nearLimitShare
    ? [{ name: `${name} (hooks)`, duration: hooks, limit }, ...children]
    : children;
}

/** The largest limit among the tests under `task` that ran; 0 when none did. */
function largestLimit(task: TimedTask): number {
  if (task.type === 'test') {
    return task.result?.duration === undefined ? 0 : task.timeout;
  }
  return Math.max(0, ...task.tasks.map(largestLimit));
}

export class LimitReporter implements Reporter {
  #logger: Vitest['logger'] | undefined;

  onInit(vitest: Vitest): void {
    this.#logger = vitest.logger;
  }

  onTestRunEnd(modules: readonly TestModule[]): void {
    for (const { name, duration, limit } of modules.flatMap((each) =>
      nearLimits(experimental_getRunnerTask(each)),
    )) {
      this.#logger?.warn(
        `${name} took ${Math.round(duration)} ms of its ${limit} ms limit, more than ${Math.round(nearLimitShare * 100)}%: make it faster, slice it, or give it the longer limit (test/timeouts.ts).`,
      );
    }
  }
}
