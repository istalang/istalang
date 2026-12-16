/**
 * The combination engine's tests (docs/work/language-coverage/design.md §4): each generation at a
 * tier's share (generators.ts), a test per run and per check, named `<generation> › <name>`.
 *
 * - The runs ending with a value share combined modules (generated.ts), each started once, its
 *   tuples read back value by value; a combined module that doesn't end so, as when one run breaks
 *   it, gives way to each of its runs built alone (../harness/batch.ts), so the failure names its
 *   run. Where every run of it then holds alone, what broke it is their meeting, which fails as the
 *   module's own test.
 * - A persisted run's module runs with its contexts crashing at every await (§18).
 * - A run that panics or states a known bug runs alone. A known bug (§5) holds while its run or
 *   check shows exactly what it observed, so a fix, or any other change, fails it.
 * - A generation declares each name one way across its runs, whichever runs chunking combines.
 * - Everything runs as the file is collected, as the chapter runners do (../harness/chapter.ts).
 */

import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { binderDiagnostics } from '../../../src/compiler/binder/diagnostics.ts';
import { codesOf } from '../../../src/compiler/checker/check.test-kit.ts';
import { checkerDiagnostics } from '../../../src/compiler/checker/diagnostics/index.ts';
import { isError } from '../../../src/foundation/diagnostics/diagnostic.ts';
import type { Ending } from '../../golden/observation.ts';
import type { Slice } from '../../slices.ts';
import { batchOf, endedIn } from '../harness/batch.ts';
import { endingAsStated } from '../harness/stated.ts';
import type { StatedEnding } from '../harness/tree.ts';
import {
  combinable,
  combinedModules,
  declarationsOf,
  type GeneratedRun,
  type KnownBug,
  mergedModules,
  moduleOf,
  type RunModule,
  valuesOf,
} from './generated.ts';
import { type Generation, generationsAt, type Tier } from './generators.ts';

/** The `./` an import path beside a module starts with. */
const currentFolder = /^\.\//u;

/**
 * What a module declaring one name two ways reports: the binder's, or the checker's for two
 * overloads alike. A combined module holds each declaration once by its text, so two runs
 * declaring a name two ways break whichever module chunking makes of both.
 */
const clashing: readonly number[] = [
  binderDiagnostics.duplicateDeclaration.code,
  binderDiagnostics.duplicateImport.code,
  binderDiagnostics.importClash.code,
  checkerDiagnostics.overloadClash.code,
];

/** How a run or a check went: what it showed beside what the spec states, and its known bug. */
export interface Result {
  readonly name: string;
  readonly shown: unknown;
  readonly stated: unknown;
  /** Its known bug, observing what it shows as `shown` does. */
  readonly knownBug?: KnownBug<unknown> | undefined;
}

/** Registers every generation's tests at `tier`'s share, or those of `slice` when given. */
export async function registerCombinations(tier: Tier, slice?: Slice): Promise<void> {
  const generations = await generationsAt(tier);
  const chosen = slice?.of(generations) ?? generations;
  const results = await Promise.all(chosen.map(async (generation) => await resultsOf(generation)));
  for (const [at, { name, runs }] of chosen.entries()) {
    const ofGeneration = results[at] ?? [];
    describe(name, () => {
      it('declares each name one way, as its combined modules keep one of each text', () => {
        expect(codesOf(...declarationsOf(runs)).filter((code) => clashing.includes(code))).toEqual(
          [],
        );
      });
      it.each(ofGeneration.filter(({ knownBug }) => knownBug === undefined))(
        '$name',
        ({ shown, stated }) => {
          expect(shown).toEqual(stated);
        },
      );
      it.each(
        ofGeneration.flatMap(({ name: each, shown, knownBug }) =>
          knownBug === undefined ? [] : [{ name: each, shown, ...knownBug }],
        ),
      )('$name, known bug $bug', ({ shown, observed, bug }) => {
        expect(shown, `${bug} shows otherwise now: if fixed, remove its known-bug mark`).toEqual(
          observed,
        );
      });
    });
  }
}

/** How each run and check of `generation` went. */
export async function resultsOf({ name, runs, checks }: Generation): Promise<readonly Result[]> {
  const folder = `combinations/${name.replaceAll(/\W+/gu, '-')}`;
  const combined = combinedModules(runs.filter(combinable));
  const endings = await endingsOf(folder, combined);
  const values = new Map(
    combined.flatMap(({ order }, at) => {
      const ending = endings[at];
      const given =
        typeof ending === 'object' && 'outcome' in ending ? valuesOf(ending.outcome) : [];
      return given.map((value, index) => [order[index] as GeneratedRun, value] as const);
    }),
  );
  const alone = runs.filter((run) => !heldIn(values, run));
  const aloneEndings = await endingsOf(folder, alone.map(moduleOf));
  const runResults = runs.map((run): Result => {
    const shown = heldIn(values, run)
      ? givenIn(values, run)
      : shownOf(aloneEndings[alone.indexOf(run)] ?? '');
    const knownBug = run.knownBug && {
      ...run.knownBug,
      observed: expectedOf(run.knownBug.observed),
    };
    return { name: run.name, shown, stated: expectedOf(run.expected), knownBug };
  });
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
  return [...runResults, ...meetingsBroken(combined, endings, values, runResults), ...checkResults];
}

/** How each of `modules`, kept in `folder`, ended, built as one batch, or why it couldn't run. */
async function endingsOf(
  folder: string,
  modules: readonly RunModule[],
): Promise<readonly (Ending | string)[]> {
  const key = (at: number) => `${folder}/module${at}`;
  const beside = mergedModules(modules.map(({ modules: each }) => each));
  const files = {
    ...Object.fromEntries(modules.map(({ text }, at) => [key(at), text])),
    ...Object.fromEntries(
      Object.entries(beside).map(([path, text]) => [
        `${folder}/${path.replace(currentFolder, '')}`,
        text,
      ]),
    ),
  };
  const batch = batchOf(
    files,
    modules.map((_, at) => key(at)),
  );
  return await Promise.all(
    modules.map(
      async ({ persisted }, at) =>
        await endedIn(batch, key(at), { start: { crashEveryAwait: persisted } }),
    ),
  );
}

/**
 * A failing result for each run of `combined` that its module gave otherwise than it gives alone,
 * and for each module that gave no values though each of its runs holds alone: what broke them is
 * where their declarations met, so they are named by their module, its place among the
 * generation's, which the same runs at the same seed rebuild.
 */
function meetingsBroken(
  combined: readonly RunModule[],
  endings: readonly (Ending | string)[],
  values: ReadonlyMap<GeneratedRun, unknown>,
  results: readonly Result[],
): readonly Result[] {
  const holds = (run: GeneratedRun) => {
    const result = results.find(({ name }) => name === run.name);
    return result !== undefined && isDeepStrictEqual(result.shown, result.stated);
  };
  return combined.flatMap(({ order }, at): readonly Result[] => {
    const module = `combined module #${at + 1}`;
    const ending = endings[at] ?? '';
    if (typeof ending === 'object' && 'outcome' in ending) {
      return order
        .filter((run) => holds(run) && !heldIn(values, run))
        .map((run) => ({
          name: `${run.name}, in ${module}`,
          shown: givenIn(values, run),
          stated: expectedOf(run.expected),
        }));
    }
    return order.every(holds)
      ? [
          {
            name: `${module}, of ${order.length} runs from ${order[0]?.name}`,
            shown: typeof ending === 'string' ? ending : endingAsStated(ending),
            stated: 'each run giving its value',
          },
        ]
      : [];
  });
}

/** What `run` gave in its combined module, of the `values` each run gave there. */
function givenIn(values: ReadonlyMap<GeneratedRun, unknown>, run: GeneratedRun): unknown {
  return { outcome: values.get(run) };
}

/** Whether `run` gave in its combined module what it states. */
function heldIn(values: ReadonlyMap<GeneratedRun, unknown>, run: GeneratedRun): boolean {
  return values.has(run) && isDeepStrictEqual(givenIn(values, run), expectedOf(run.expected));
}

/** `ending`, a module of one run's, as a run states one, or why it couldn't run. */
function shownOf(ending: Ending | string): unknown {
  if (typeof ending === 'string') {
    return ending;
  }
  const stated = endingAsStated(ending);
  return 'outcome' in stated ? { outcome: valuesOf(stated.outcome)[0] } : stated;
}

/** `expected` as `shownOf` shows an ending. */
function expectedOf(expected: StatedEnding): unknown {
  return 'outcome' in expected ? { outcome: JSON.parse(expected.outcome) as unknown } : expected;
}
