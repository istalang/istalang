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
 *
 * Any of these files marks a run or a check a filed bug makes show otherwise (design.md §5) in its
 * `knownBugs`, by the run's name, what it shows today beside it; a mark naming no run of either
 * tier's share is stale, and fails every tier.
 */

import { readdirSync } from 'node:fs';
import fc from 'fast-check';
import { unreachable } from '../../../src/foundation/structures/unreachable.ts';
import { sampleOf } from '../harness/sample.ts';
import type { StatedEnding } from '../harness/tree.ts';
import {
  type CheckedEquivalence,
  equivalenceChecks,
  equivalenceRuns,
  type RunEquivalence,
} from './equivalences.ts';
import type { GeneratedCheck, GeneratedRun, KnownBug } from './generated.ts';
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

/** What a generator's file marks: each run or check a filed bug makes show otherwise, by name. */
interface Marking {
  readonly knownBugs?: Readonly<Record<string, KnownBug<StatedEnding | readonly number[]>>>;
}

interface TemplatesModule extends Marking {
  readonly cases?: readonly Case[];
  readonly contexts?: readonly Context[];
}

interface EquivalencesModule extends Marking {
  readonly runSets?: readonly RunEquivalence[];
  readonly checkedSets?: readonly CheckedEquivalence[];
}

interface GridModule extends Marking {
  readonly grid: Grid<string>;
}

/** The context runs quick samples. */
const quickContextRuns = 60;

/** The seed quick samples by, and dense programs are drawn from: another draws another sample. */
export const sampleSeed = 1;

/** Every generation, at `tier`'s share, its runs and checks a filed bug makes show otherwise marked. */
export async function generationsAt(tier: Tier): Promise<readonly Generation[]> {
  const templates = await modulesIn<TemplatesModule>('templates');
  const equivalences = await modulesIn<EquivalencesModule>('equivalences');
  const grids = await modulesIn<GridModule>('grids');
  const allContextRuns = contextRuns(
    templates.flatMap(({ cases = [] }) => cases),
    templates.flatMap(({ contexts = [] }) => contexts),
  );
  const allRunSets = equivalences.flatMap(({ runSets = [] }) => runSets);
  const allCheckedSets = equivalences.flatMap(({ checkedSets = [] }) => checkedSets);
  const equivalence = {
    runs: equivalenceRuns(allRunSets),
    checks: equivalenceChecks(allCheckedSets),
  };
  // Quick draws whole sets, so a drawn set still compares every spelling of it (design §4, §7).
  const quickEquivalence = {
    runs: equivalenceRuns(sampledSets(allRunSets)),
    checks: equivalenceChecks(sampledSets(allCheckedSets)),
  };
  const gridsAt = (strength: number) =>
    grids.map(({ grid }) => ({
      name: `grid ${grid.name}`,
      runs: gridRuns(grid, strength),
      checks: [],
    }));
  const generations: readonly Generation[] = [
    {
      name: tier === 'quick' ? `contexts (seed ${sampleSeed})` : 'contexts',
      runs: tier === 'quick' ? sampled(allContextRuns, quickContextRuns) : allContextRuns,
      checks: [],
    },
    tier === 'quick'
      ? { name: 'equivalences (a sample of its sets)', ...quickEquivalence }
      : { name: 'equivalences', ...equivalence },
    ...gridsAt(tier === 'quick' ? 2 : 3),
  ];
  const marks = Object.assign(
    {},
    ...[...templates, ...equivalences, ...grids].map(({ knownBugs }) => knownBugs),
  ) as NonNullable<Marking['knownBugs']>;
  const named = new Set(
    [
      allContextRuns,
      equivalence.runs,
      equivalence.checks,
      ...[2, 3].flatMap((strength) => gridsAt(strength).map(({ runs }) => runs)),
    ]
      .flat()
      .map(({ name }) => name),
  );
  const stale = Object.keys(marks).filter((name) => !named.has(name));
  if (stale.length > 0) {
    throw new Error(`Known bugs marking no run or check: ${stale.join(', ')}`);
  }
  return generations.map(({ name, runs, checks }) => ({
    name,
    runs: runs.map((run) => markedRun(run, marks[run.name])),
    checks: checks.map((check) => markedCheck(check, marks[check.name])),
  }));
}

/** `run`, marked with `knownBug` when one marks it; throws where the mark observes codes. */
function markedRun(
  run: GeneratedRun,
  knownBug: KnownBug<StatedEnding | readonly number[]> | undefined,
): GeneratedRun {
  if (knownBug === undefined) {
    return run;
  }
  const { bug, observed } = knownBug;
  return Array.isArray(observed)
    ? unreachable(`${bug} marks the run ${run.name} with codes, as a check's`)
    : { ...run, knownBug: { bug, observed: observed as StatedEnding } };
}

/** `check`, marked with `knownBug` when one marks it; throws where the mark observes an ending. */
function markedCheck(
  check: GeneratedCheck,
  knownBug: KnownBug<StatedEnding | readonly number[]> | undefined,
): GeneratedCheck {
  if (knownBug === undefined) {
    return check;
  }
  const { bug, observed } = knownBug;
  return Array.isArray(observed)
    ? { ...check, knownBug: { bug, observed } }
    : unreachable(`${bug} marks the check ${check.name} with an ending, as a run's`);
}

/** The sample of `sets` quick runs, by their names (../harness/sample.ts). */
function sampledSets<Set extends { readonly name: string }>(sets: readonly Set[]): readonly Set[] {
  const drawn = sampleOf(sets.map(({ name }) => name));
  return sets.filter(({ name }) => drawn.has(name));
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
