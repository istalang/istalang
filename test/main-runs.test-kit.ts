/**
 * A program's `main` run for the value it gives, as TS tests write one: the one spelling of the
 * live `main` that runs an ista function in a context of its own (§17.1), and the one way a test
 * runs a snippet, through the batched primitive (conformance/harness/batch.ts), so a snippet runs
 * on the goldens' run path, its manual clock and seed, as every conformance case does.
 *
 * A run that doesn't finish gives its ending as the goldens show it (`{ panic, frame }`,
 * `{ unsettled }`), so a test asserts on one shape whichever way a program ended.
 */

import { blockUnder } from '../src/compiler/parser/parse.test-kit.ts';
import { decodeJson } from '../src/definition/formats/codec.ts';
import type { Definition } from '../src/definition/tables/index.ts';
import { memo } from '../src/foundation/structures/memo/index.ts';
import { type Batch, batchOf } from './conformance/harness/batch.ts';
import type { Ending } from './golden/observation.ts';
import type { RunWay } from './golden/pipeline/index.ts';

/** The import every program running ista code from a live `main` starts with. */
export const runtimeImport = "import * as runtime from '/std/runtime'";

/**
 * The live function `live`, giving a `result` (none when undefined), that runs the ista call `call`
 * in a context of its own: what a program's live code does to run ista code (§17.1).
 */
export function liveMain(result?: string, call = '_main()', live = 'main'): string {
  return `live async fn ${live}()${gives(result)}: await runtime.run(runtime.id()) ${call}`;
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
export function mainProgram(
  result: string | undefined,
  body: string,
  ...declarations: string[]
): string {
  return [
    ...declarations,
    runtimeImport,
    liveMain(result),
    blockUnder(`ista async fn _main()${gives(result)}:`, body),
  ].join('\n');
}

/** The key a test's program `main` is loaded under. */
const mainKey = 'main';

/** Each program's batch, once per test file however many compiles and runs ask. */
const batches = new Map<string, Batch>();

/** The batch of the program `main` rooted alone, `others` serving its imports. */
function batchFor(main: string, others: Readonly<Record<string, string>>): Batch {
  const files = { [mainKey]: main, ...others };
  return memo(batches, JSON.stringify(files), () => batchOf(files, [mainKey]));
}

/** The Definition of the program `main`, `others` beside it; throws, with its diagnostics, when it doesn't compile. */
export function definitionOf(
  main: string,
  others: Readonly<Record<string, string>> = {},
): Definition {
  return batchFor(main, others).compiled(mainKey).definition;
}

/**
 * What the program `main` gives, `others` beside it, run `way`: its outcome read from JSON, or its
 * ending when it doesn't finish.
 */
export async function programGives(
  main: string,
  others: Readonly<Record<string, string>> = {},
  way?: RunWay,
): Promise<unknown> {
  const { ending } = await batchFor(main, others).observe(mainKey, way);
  return outcomeOf(ending);
}

/** What a program whose ista `_main` gives `result` gives (`mainProgram`). */
export async function mainGives(
  result: string,
  body: string,
  ...declarations: string[]
): Promise<unknown> {
  return await programGives(mainProgram(result, body, ...declarations));
}

/** `ending`'s outcome read from JSON, or `ending` itself when the run didn't finish. */
function outcomeOf(ending: Ending): unknown {
  return 'outcome' in ending ? decodeJson(ending.outcome) : ending;
}
