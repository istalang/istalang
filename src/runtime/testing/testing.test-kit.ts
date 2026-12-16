/**
 * Running test programs in memory (§18): a Definition built to run tests, run by `runTests` on a
 * manual clock, which jumps to each time the run waits until, so a test waiting on a timer takes no
 * real time: the runner the batch's suites run on. A test module's source, written, built and its
 * outcomes read, is the main-runs kit's (test/main-runs.test-kit.ts).
 */

import { encodeDefinition } from '../../definition/definition.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { stdNatives } from '../../stdlib/natives.ts';
import { ManualClock } from '../clock.ts';
import { runTests, type TestReport } from './run-tests.ts';

export interface ReportsOptions {
  readonly filter?: string;
  /** How long a test may run, in milliseconds of the manual clock. */
  readonly timeout?: bigint;
  /** What the manual clock gives each time it is read, given what it gave before. */
  readonly tick?: (before: bigint) => bigint;
  /** Whether every test's contexts crash at every await (§18). */
  readonly crashEveryAwait?: boolean;
}

/** The reports of running the tests of `definition`, one built to run tests. */
export async function reportsOfDefinition(
  definition: Definition,
  options: ReportsOptions = {},
): Promise<readonly TestReport[]> {
  const clock = new ManualClock(1_000_000n);
  const { tick } = options;
  const reports: TestReport[] = [];
  for await (const report of runTests(encodeDefinition(definition), {
    natives: stdNatives,
    clock: {
      now: () => {
        if (tick !== undefined) {
          clock.set(tick(clock.now()));
        }
        return clock.now();
      },
      until: clock.until,
    },
    timeout: options.timeout ?? 5000n,
    ...(options.filter === undefined ? {} : { filter: options.filter }),
    ...(options.crashEveryAwait === undefined ? {} : { crashEveryAwait: options.crashEveryAwait }),
  })) {
    reports.push(report);
  }
  return reports;
}
