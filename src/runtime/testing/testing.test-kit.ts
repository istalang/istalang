/**
 * Running test programs in memory (§18): a test module's source compiled with the std modules and
 * run by `runTests` on a manual clock, which jumps to each time the run waits until, so a test
 * waiting on a timer takes no real time.
 */

import { stdProgramOf } from '../../compiler/binder/bind.test-kit.ts';
import { compileTests, diagnose } from '../../compiler/compile.ts';
import { encodeDefinition } from '../../definition/definition.ts';
import type { Definition } from '../../definition/tables/index.ts';
import { renderDiagnostics } from '../../foundation/diagnostics/render.ts';
import { stdNatives } from '../../stdlib/natives.ts';
import { ManualClock } from '../clock.ts';
import { runTests, type TestReport } from './run-tests.ts';

interface ReportsOptions {
  readonly filter?: string;
  /** How long a test may run, in milliseconds of the manual clock. */
  readonly timeout?: bigint;
  /** What the manual clock gives each time it is read, given what it gave before. */
  readonly tick?: (before: bigint) => bigint;
  /** Whether every test's contexts crash at every await (§18). */
  readonly crashEveryAwait?: boolean;
}

/** The reports of running the tests of `source`, a test module importing what it needs. */
export async function reportsOf(
  source: string,
  options: ReportsOptions = {},
): Promise<readonly TestReport[]> {
  return await reportsOfDefinition(testDefinitionOf(source), options);
}

/** The Definition built to run the tests of `source`, a test module importing what it needs. */
export function testDefinitionOf(source: string): Definition {
  const program = stdProgramOf({ 'main.test.ista': source });
  const compiled = compileTests(program);
  if (compiled.kind !== 'compiled') {
    const problems = renderDiagnostics(diagnose(program));
    throw new Error(`The test module didn't compile (${compiled.kind}):\n${problems.join('\n')}`);
  }
  return compiled.definition;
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

/** Each report as its title and how it went, with a failure's message. */
export function outcomesOf(reports: readonly TestReport[]): readonly string[] {
  return reports.map(({ title, outcome }) =>
    outcome.kind === 'failed'
      ? `${title}: failed: ${outcome.message}`
      : `${title}: ${outcome.kind}`,
  );
}

/** A test module: the imports the runner tests' programs use, then `body`. */
export function testModule(body: string): string {
  return [
    "import Suite, Test, test, group, skip, only, assert, assertEq, FakeClock, FakeQueue, mock, calls, handle from '/std/testing'",
    "import idle, reaches, waitingAt, state from '/std/testing'",
    "import Decodable from '/std/json'",
    "import * as testing from '/std/testing'",
    "import * as time from '/std/time'",
    "import Time, Duration from '/std/time'",
    body,
  ].join('\n');
}
