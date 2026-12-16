/**
 * The combination engine's shape (docs/work/language-coverage/plan.md § P2, § P4b), asserted
 * without running a program, so a later phase thinning a generator or a constraint fails here by
 * name: the floor of contexts, cases, equivalence sets (every generator file's, each of two
 * spellings at least) and grid dimensions; unique run names (a name alone must rebuild a case); and
 * every combination of a grid's values some row may hold covered, at each tier's strength.
 */

import { describe, expect, it } from 'vitest';
import { namePartsOf } from './generated.ts';
import { generationsAt } from './generators.ts';
import { grid } from './grids/holders.ts';
import { gridRuns, type Row } from './grids.ts';
import { contexts } from './templates/holders.ts';
import { cases } from './templates/values.ts';

type Dimension = keyof typeof grid.dimensions;
const dimensions = Object.keys(grid.dimensions) as Dimension[];

/** Every row of the grid's cross product that no constraint rules out. */
function allowedRows(): readonly Row<Dimension>[] {
  const rows = dimensions.reduce<Row<Dimension>[]>(
    (partial, name) =>
      partial.flatMap((row) =>
        grid.dimensions[name].map((value) => ({ ...row, [name]: value }) as Row<Dimension>),
      ),
    [{} as Row<Dimension>],
  );
  return rows.filter((row) => (grid.constraints ?? []).every(({ holds }) => holds(row)));
}

/** Each combination of `strength` dimensions' values, as text, that `rows` hold. */
function combinationsOf(rows: readonly Row<Dimension>[], strength: number): Set<string> {
  const subsets = (from: number, taken: Dimension[]): Dimension[][] =>
    taken.length === strength
      ? [taken]
      : dimensions.slice(from).flatMap((name, at) => subsets(from + at + 1, [...taken, name]));
  const chosen = subsets(0, []);
  return new Set(
    rows.flatMap((row) =>
      chosen.map((names) => names.map((name) => `${name}=${row[name]}`).join(' ')),
    ),
  );
}

describe('the combination engine, seeded', () => {
  it('holds at least 10 contexts and 20 cases, every case in every context it fits', async () => {
    expect(contexts.length).toBeGreaterThanOrEqual(10);
    expect(cases.length).toBeGreaterThanOrEqual(20);
    const runs = (await generationsAt('slow')).find(({ name }) => name === 'contexts')?.runs;
    const fitted = contexts.reduce(
      (count, context) => count + cases.filter((each) => context.fits?.(each) ?? true).length,
      0,
    );
    expect(runs?.length).toBe(fitted);
  });

  it('holds at least 100 equivalence sets, each of two spellings or more', async () => {
    const generation = (await generationsAt('slow')).find(({ name }) => name === 'equivalences');
    const membersBySet = Map.groupBy(
      [...(generation?.runs ?? []), ...(generation?.checks ?? [])],
      ({ name }) => namePartsOf(name)[0],
    );
    expect(membersBySet.size).toBeGreaterThanOrEqual(100);
    for (const [name, members] of membersBySet) {
      expect(members.length, `${name} has one spelling`).toBeGreaterThanOrEqual(2);
    }
  });

  it('holds one grid over the four dimensions: value kind, position, mark and event', () => {
    expect(dimensions.toSorted((first, second) => first.localeCompare(second))).toEqual([
      'event',
      'kind',
      'mark',
      'position',
    ]);
    for (const name of dimensions) {
      expect(grid.dimensions[name].length, `${name} has one value`).toBeGreaterThanOrEqual(2);
    }
  });

  it.each(['quick', 'slow'] as const)('names every run and check of %s once', async (tier) => {
    for (const { name, runs, checks } of await generationsAt(tier)) {
      const names = [...runs, ...checks].map((each) => each.name);
      const repeated = names.filter((each, at) => names.indexOf(each) !== at);
      expect(repeated, `${name}: names repeated`).toEqual([]);
    }
  });

  it.each([
    [2, 'every pair'],
    [3, 'every triple'],
  ])('covers %i dimensions at a time: %s a row may hold', (strength) => {
    const covered = combinationsOf(gridRuns(grid, strength).map(rowOf), strength);
    const holdable = combinationsOf(allowedRows(), strength);
    expect(holdable.size, 'no combination to cover').toBeGreaterThan(0);
    expect([...holdable].filter((each) => !covered.has(each))).toEqual([]);
  });
});

/** The row a grid run is named for: its values, in the order of the grid's dimensions. */
function rowOf({ name }: { readonly name: string }): Row<Dimension> {
  const values = namePartsOf(name).slice(1);
  return Object.fromEntries(dimensions.map((each, at) => [each, values[at]])) as Row<Dimension>;
}
