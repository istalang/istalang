/**
 * The combination engine's tests (docs/work/language-coverage/design.md §4): each generation at a
 * tier's share (generators.ts), a test per run and per check, named `<generation> › <name>`.
 *
 * - The runs ending with a value share combined modules (generated.ts), each started once, its
 *   tuple read back value by value; a combined module that doesn't end so, as when one run breaks
 *   it, gives way to each of its runs built alone (../harness/batch.ts), so the failure names its
 *   run.
 * - A run that panics or states a known bug runs alone. A known bug's run passes while it ends
 *   otherwise than the spec says, and fails once it doesn't, so its fix removes the mark (§5).
 * - Everything runs as the file is collected, as the chapter runners do (../harness/chapter.ts).
 */

import { describe, expect, it } from 'vitest';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import type { Ending } from '../../golden/observation.ts';
import type { Slice } from '../../slices.ts';
import { batchOf } from '../harness/batch.ts';
import { endingAsStated } from '../harness/stated.ts';
import type { StatedEnding } from '../harness/tree.ts';
import { combinable, combinedModules, type GeneratedRun, moduleOf } from './generated.ts';
import { type Generation, generationsAt, type Tier } from './generators.ts';

/** How a run or a check went: what it showed beside what it states, and its known bug. */
export interface Result {
  readonly name: string;
  readonly shown: unknown;
  readonly stated: unknown;
  readonly knownBug?: string | undefined;
}

/** Registers every generation's tests at `tier`'s share, or those of `slice` when given. */
export async function registerCombinations(tier: Tier, slice?: Slice): Promise<void> {
  const generations = await generationsAt(tier);
  const chosen = slice?.of(generations) ?? generations;
  const results = await Promise.all(chosen.map(async (generation) => await resultsOf(generation)));
  for (const [at, { name }] of chosen.entries()) {
    const ofGeneration = results[at] ?? [];
    describe(name, () => {
      it.each(ofGeneration.filter(({ knownBug }) => knownBug === undefined))(
        '$name',
        ({ shown, stated }) => {
          expect(shown).toEqual(stated);
        },
      );
      it.each(ofGeneration.filter(({ knownBug }) => knownBug !== undefined))(
        '$name, known bug $knownBug',
        ({ shown, stated, knownBug }) => {
          expect(shown, `${knownBug} is fixed: remove its known-bug mark`).not.toEqual(stated);
        },
      );
    });
  }
}

/** How each run and check of `generation` went. */
export async function resultsOf({ name, runs, checks }: Generation): Promise<readonly Result[]> {
  const folder = `combinations/${name.replaceAll(/\W+/gu, '-')}`;
  const combined = combinedModules(runs.filter(combinable));
  const combinedKey = (at: number) => `${folder}/combined${at}`;
  const combinedBatch = batchOf(
    Object.fromEntries(combined.map(({ text }, at) => [combinedKey(at), text])),
  );
  const endings = await Promise.all(
    combined.map(async (_, at) => await observed(() => combinedBatch.observe(combinedKey(at)))),
  );
  const values = new Map(
    combined.flatMap(({ order }, at) =>
      (valuesOf(endings[at] ?? '', order.length) ?? []).map(
        (each, index) => [order[index] as GeneratedRun, each] as const,
      ),
    ),
  );
  const value = (run: GeneratedRun) => values.get(run);
  const alone = runs.filter((run) => !combinable(run) || value(run) === undefined);
  const aloneKey = (run: GeneratedRun) => `${folder}/run${runs.indexOf(run)}`;
  const aloneBatch = batchOf(
    Object.fromEntries(alone.map((run) => [aloneKey(run), moduleOf(run)])),
  );
  const runResults = await Promise.all(
    runs.map(async (run): Promise<Result> => {
      const shown = alone.includes(run)
        ? shownOf(await observed(() => aloneBatch.observe(aloneKey(run))))
        : { outcome: value(run) };
      return { name: run.name, shown, stated: expectedOf(run.expected), knownBug: run.knownBug };
    }),
  );
  const checkKey = (at: number) => `${folder}/check${at}`;
  const checkBatch = batchOf(
    Object.fromEntries(checks.map(({ text }, at) => [checkKey(at), text])),
  );
  const checkResults = checks.map(
    ({ name: checkName, codes, knownBug }, at): Result => ({
      name: checkName,
      shown: checkBatch
        .diagnostics(checkKey(at))
        .diagnostics.filter(isError)
        .map(({ code }) => code),
      stated: codes,
      knownBug,
    }),
  );
  return [...runResults, ...checkResults];
}

/** How a run ended, or why it couldn't run. */
async function observed(
  observe: () => Promise<{ readonly ending: Ending }>,
): Promise<Ending | string> {
  try {
    return (await observe()).ending;
  } catch (error) {
    return String(error);
  }
}

/** Each value of a combined module's `count` that `ending` gives, parsed; none when it gave none. */
function valuesOf(ending: Ending | string, count: number): readonly unknown[] | undefined {
  if (typeof ending === 'string' || !('outcome' in ending) || count === 0) {
    return undefined;
  }
  const value: unknown = JSON.parse(ending.outcome);
  return count === 1 ? [value] : (value as readonly unknown[]);
}

/** `ending` as a run states one, its outcome parsed, or why it couldn't run. */
function shownOf(ending: Ending | string): unknown {
  if (typeof ending === 'string') {
    return ending;
  }
  const stated = endingAsStated(ending);
  return 'outcome' in stated ? { outcome: JSON.parse(stated.outcome) as unknown } : stated;
}

/** `expected` as `shownOf` shows an ending. */
function expectedOf(expected: StatedEnding): unknown {
  return 'outcome' in expected ? { outcome: JSON.parse(expected.outcome) as unknown } : expected;
}
