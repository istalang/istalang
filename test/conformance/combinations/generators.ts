/**
 * Every generator of the combination engine, read from its folder, so a phase adds a generator by
 * adding a file (docs/work/language-coverage/contracts.md: contexts and grids are one phase's,
 * equivalence sets another's): `templates/` files give cases and contexts, all of whose cases go
 * into all of whose contexts; `equivalences/` files give run and checked sets; `grids/` files give
 * a grid each.
 *
 * A tier asks for its share: quick a fixed sample of the context runs and pairs of each grid, slow
 * every context run and triples of each grid (design.md §4). A sample is drawn from a seed, the
 * same on every run, and named by it.
 */

import { readdirSync } from 'node:fs';
import fc from 'fast-check';
import {
  type CheckedEquivalence,
  equivalenceChecks,
  equivalenceRuns,
  type RunEquivalence,
} from './equivalences.ts';
import type { GeneratedCheck, GeneratedRun } from './generated.ts';
import { type Grid, gridRuns } from './grids.ts';
import { type Case, type Context, contextRuns } from './templates.ts';

/** How much of the combination space a tier runs. */
export type Tier = 'quick' | 'slow';

/** A generator's runs and checks, by its name. */
export interface Generation {
  readonly name: string;
  readonly runs: readonly GeneratedRun[];
  readonly checks: readonly GeneratedCheck[];
}

interface TemplatesModule {
  readonly cases?: readonly Case[];
  readonly contexts?: readonly Context[];
}

interface EquivalencesModule {
  readonly runSets?: readonly RunEquivalence[];
  readonly checkedSets?: readonly CheckedEquivalence[];
}

interface GridModule {
  readonly grid: Grid<string>;
}

/** The context runs quick samples. */
const quickContextRuns = 60;

/** The seed quick samples by, and dense programs are drawn from: another draws another sample. */
export const sampleSeed = 1;

/** Every generation, at `tier`'s share. */
export async function generationsAt(tier: Tier): Promise<readonly Generation[]> {
  const templates = await modulesIn<TemplatesModule>('templates');
  const equivalences = await modulesIn<EquivalencesModule>('equivalences');
  const grids = await modulesIn<GridModule>('grids');
  const allContextRuns = contextRuns(
    templates.flatMap(({ cases = [] }) => cases),
    templates.flatMap(({ contexts = [] }) => contexts),
  );
  return [
    {
      name: tier === 'quick' ? `contexts (seed ${sampleSeed})` : 'contexts',
      runs: tier === 'quick' ? sampled(allContextRuns, quickContextRuns) : allContextRuns,
      checks: [],
    },
    {
      name: 'equivalences',
      runs: equivalenceRuns(equivalences.flatMap(({ runSets = [] }) => runSets)),
      checks: equivalenceChecks(equivalences.flatMap(({ checkedSets = [] }) => checkedSets)),
    },
    ...grids.map(({ grid }) => ({
      name: `grid ${grid.name}`,
      runs: gridRuns(grid, tier === 'quick' ? 2 : 3),
      checks: [],
    })),
  ];
}

/** `count` of `runs`, drawn from the seed, in their order. */
function sampled(runs: readonly GeneratedRun[], count: number): readonly GeneratedRun[] {
  const indexes = runs.map((_, at) => at);
  const [drawn = indexes] = fc.sample(
    fc.shuffledSubarray(indexes, { minLength: count, maxLength: count }),
    { seed: sampleSeed, numRuns: 1 },
  );
  return drawn.toSorted((first, second) => first - second).map((at) => runs[at] as GeneratedRun);
}

/** Each module of `folder`, beside this one, in the order of its file names. */
async function modulesIn<Module>(folder: string): Promise<readonly Module[]> {
  const directory = new URL(`./${folder}/`, import.meta.url);
  const names = readdirSync(directory)
    .filter((name) => name.endsWith('.ts'))
    .toSorted();
  return await Promise.all(
    names.map(async (name) => (await import(new URL(name, directory).href)) as Module),
  );
}
