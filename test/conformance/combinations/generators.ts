/**
 * Every generator of the combination engine, read from its folder, so a phase adds a generator by
 * adding a file (docs/work/language-coverage/contracts.md: contexts and grids are one phase's,
 * equivalence sets another's): `templates/` files give cases and contexts, all of whose cases go
 * into all of whose contexts; `equivalences/` files give run and checked sets; `grids/` files give
 * a grid each.
 *
 * A tier asks for its share, stated once in `shares` for each generation kind (design.md §4, §7):
 * quick a sample of the context runs and of the equivalence sets, and pairs of each grid; slow all
 * of them, and triples of each grid. Every sample is `sampleOf`'s, by the hash of each name, so it
 * stays put as runs come and go, and an equivalence set is drawn whole, comparing every spelling.
 *
 * Any of these files marks a run or a check a filed bug makes show otherwise (design.md §5) in its
 * `knownBugs`, by the run's name, what it shows today beside it; a mark naming no run of either
 * tier's share is stale, and fails every tier.
 */

import { readdirSync } from 'node:fs';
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

/** What a tier runs of each generation kind. */
interface Share {
  /** One in how many context runs, by their names (../harness/sample.ts). */
  readonly contextsOneIn: number;
  /** One in how many equivalence sets, each drawn whole. */
  readonly setsOneIn: number;
  /** Of each grid, the rows covering every combination of this many dimensions' values. */
  readonly gridStrength: number;
  /** The dense programs drawn (dense.sweep.test.ts); quick, whose tests are slices, draws none. */
  readonly denseDraws: number;
}

/** Each tier's share (the banner): quick's samples keep about 60 context runs and ¼ of the sets. */
export const shares = {
  quick: { contextsOneIn: 11, setsOneIn: 4, gridStrength: 2, denseDraws: 0 },
  slow: { contextsOneIn: 1, setsOneIn: 1, gridStrength: 3, denseDraws: 60 },
} satisfies Record<Tier, Share>;

/** Every generation, at `tier`'s share, its runs and checks a filed bug makes show otherwise marked. */
export async function generationsAt(tier: Tier): Promise<readonly Generation[]> {
  const templates = await modulesIn<TemplatesModule>('templates');
  const equivalences = await modulesIn<EquivalencesModule>('equivalences');
  const grids = await modulesIn<GridModule>('grids');
  const share: Share = shares[tier];
  const allContextRuns = contextRuns(
    templates.flatMap(({ cases = [] }) => cases),
    templates.flatMap(({ contexts = [] }) => contexts),
  );
  const allRunSets = equivalences.flatMap(({ runSets = [] }) => runSets);
  const allCheckedSets = equivalences.flatMap(({ checkedSets = [] }) => checkedSets);
  const gridsAt = (strength: number) =>
    grids.map(({ grid }) => ({ name: `grid ${grid.name}`, runs: gridRuns(grid, strength) }));
  const generations: readonly Generation[] = [
    {
      name: sharedName('contexts', share.contextsOneIn),
      runs: sampled(allContextRuns, share.contextsOneIn),
      checks: [],
    },
    {
      name: sharedName('equivalences', share.setsOneIn),
      runs: equivalenceRuns(sampled(allRunSets, share.setsOneIn)),
      checks: equivalenceChecks(sampled(allCheckedSets, share.setsOneIn)),
    },
    ...gridsAt(share.gridStrength).map((generation) => ({ ...generation, checks: [] })),
  ];
  const marks = Object.assign(
    {},
    ...[...templates, ...equivalences, ...grids].map(({ knownBugs }) => knownBugs),
  ) as NonNullable<Marking['knownBugs']>;
  // A mark is stale where no tier's share names its run or check.
  const named = new Set(
    [
      allContextRuns,
      equivalenceRuns(allRunSets),
      equivalenceChecks(allCheckedSets),
      ...Object.values(shares).flatMap(({ gridStrength }) =>
        gridsAt(gridStrength).map(({ runs }) => runs),
      ),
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

/** A generation's name at a share of one in `oneIn` of it. */
function sharedName(name: string, oneIn: number): string {
  return oneIn === 1 ? name : `${name} (one in ${String(oneIn)})`;
}

/** One in `oneIn` of `items`, by their names (../harness/sample.ts), in their order. */
function sampled<Item extends { readonly name: string }>(
  items: readonly Item[],
  oneIn: number,
): readonly Item[] {
  const drawn = sampleOf(
    items.map(({ name }) => name),
    oneIn,
  );
  return items.filter(({ name }) => drawn.has(name));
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
