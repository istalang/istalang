/**
 * A program's `main` run for the value it gives, as TS tests write one: the one spelling of the
 * live `main` that runs an ista function in a context of its own (§17.1), and the one way a test
 * compiles and runs a snippet, through the batched primitive (conformance/harness/batch.ts), so a
 * snippet runs on the goldens' run path, its manual clock and seed, as every conformance case does.
 * A test module, written (`testModule`), builds there too, and runs through `reportsOfDefinition`,
 * the runner the batch's suites run on, with the runner's own options (filter, timeout, clock); a
 * test reads each test's outcome as its title and how it went (`outcomesOf`).
 *
 * A run's value is its outcome; a test of how a run ends reads its ending as the goldens show it
 * (`{ outcome }`, `{ panic, frame }`, `{ unsettled }`).
 */

import { blockUnder } from '../src/compiler/parser/parse.test-kit.ts';
import { decodeJson } from '../src/definition/formats/codec.ts';
import type { Definition } from '../src/definition/tables/index.ts';
import { memo } from '../src/foundation/structures/memo/index.ts';
import type { TestReport } from '../src/runtime/testing/run-tests.ts';
import {
  type ReportsOptions,
  reportsOfDefinition,
} from '../src/runtime/testing/testing.test-kit.ts';
import { type Batch, batchOf } from './conformance/harness/batch.ts';
import type { Ending } from './golden/observation.ts';
import type { RunWay } from './golden/pipeline/index.ts';

/** The import every program running ista code from a live `main` starts with. */
export const runtimeImport = "import * as runtime from '/std/runtime'";

/**
 * The live function `live`, giving a `result` (none when undefined), that runs the ista call `call`
 * in a context of its own: what a program's live code does to run ista code (§17.1).
 */
export function liveMain(
  result?: string,
  { call = '_main()', live = 'main' }: { readonly call?: string; readonly live?: string } = {},
): string {
  return `live async fn ${live}()${gives(result)}: ${contextRun(call)}`;
}

/** The ista call `call`, run in a context of its own from live code, awaited (§17.1). */
export function contextRun(call: string): string {
  return `await runtime.run(runtime.id()) ${call}`;
}

/** A function head's result: ` -> result`, or nothing when `result` is undefined. */
function gives(result: string | undefined): string {
  return result === undefined ? '' : ` -> ${result}`;
}

/**
 * A program whose live `main` runs an ista `_main` giving `result` (none when undefined), after
 * `declarations`: `body`, one line or several, is `_main`'s body written as at a module's top
 * level, each line indented under `_main` here.
 */
export function programRunning(
  result: string | undefined,
  body: string,
  ...declarations: string[]
): string {
  // Declarations a host test shares may hold the runtime's import already: it is written once.
  return [
    ...declarations.filter((line) => line !== runtimeImport),
    runtimeImport,
    liveMain(result),
    blockUnder(`ista async fn _main()${gives(result)}:`, body),
  ].join('\n');
}

/** The key a test's program `main` is loaded under. */
const mainKey = 'main';

/** Each program's batch, once per test file however many compiles and runs ask. */
const batches = new Map<string, Batch>();

/** The key a test's test module is loaded under: a test module by its file's name (§18). */
const testModuleKey = 'main.test.ista';

/** The batch of `files` rooted at `root` alone, the others serving its imports. */
function batchFor(files: Readonly<Record<string, string>>, root: string = mainKey): Batch {
  return memo(batches, JSON.stringify(files), () => batchOf(files, [root]));
}

/** The Definition built to run the tests of `source`, a test module importing what it needs. */
export function testDefinitionOf(source: string): Definition {
  return batchFor({ [testModuleKey]: source }, testModuleKey).testsCompiled(testModuleKey);
}

/** The reports of running the tests of `source`, a test module importing what it needs. */
export async function reportsOf(
  source: string,
  options: ReportsOptions = {},
): Promise<readonly TestReport[]> {
  return await reportsOfDefinition(testDefinitionOf(source), options);
}

/** The Definition of the program `main`, `others` beside it; throws, with its diagnostics, when it doesn't compile. */
export function definitionOf(
  main: string,
  others: Readonly<Record<string, string>> = {},
): Definition {
  return batchFor({ [mainKey]: main, ...others }).compiled(mainKey).definition;
}

/** How the program `main`, `others` beside it, ended run `way`, as the goldens show it. */
export async function programEnding(
  main: string,
  others: Readonly<Record<string, string>> = {},
  way?: RunWay,
): Promise<Ending> {
  return (await batchFor({ [mainKey]: main, ...others }).observe(mainKey, way)).ending;
}

/**
 * What the program `main` gives, `others` beside it, run `way`: its outcome read from JSON; throws,
 * showing how it ended, when it doesn't finish.
 */
export async function programGives(
  main: string,
  others: Readonly<Record<string, string>> = {},
  way?: RunWay,
): Promise<unknown> {
  const ending = await programEnding(main, others, way);
  if (!('outcome' in ending)) {
    throw new Error(`The program didn't finish: ${JSON.stringify(ending)}`);
  }
  return decodeJson(ending.outcome);
}

/** What a program whose ista `_main` gives `result` gives (`programRunning`). */
export async function mainGives(
  result: string,
  body: string,
  ...declarations: string[]
): Promise<unknown> {
  return await programGives(programRunning(result, body, ...declarations));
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
