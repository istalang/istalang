/**
 * Pairwise grids (docs/work/language-coverage/design.md §4): dimensions whose values meet in a run,
 * each combination of `strength` values covered by some row, all pairs in quick and all triples in
 * slow, since bugs at the run level escape where two or three features meet
 * (research/bug-history.md §3: holds, async, defaults and persistence).
 *
 * - Rows come from covertable's covering arrays, so a grid states its dimensions and the
 *   constraints between them, never its rows. A combination no row may hold is pruned, never
 *   reported, so a constraint is what says a combination makes no program.
 * - Covertable's default order is a hash of each value, so rows, and the names built from them,
 *   are the same on every run.
 * - A cell is named by its row's values, in the order of the grid's dimensions, so a failing name
 *   says which combination failed whatever strength drew it.
 */

import { make } from 'covertable';
import { type GeneratedRun, runName } from './generated.ts';

/** A row: a value of each dimension, by the dimension's name. */
export type Row<Dimension extends string> = Readonly<Record<Dimension, string>>;

/** Values of `requires` that can't share a row, named for why. */
interface Constraint<Dimension extends string> {
  readonly requires: readonly Dimension[];
  readonly holds: (row: Row<Dimension>) => boolean;
}

/** Dimensions whose values meet, and the run a row of them makes. */
export interface Grid<Dimension extends string> {
  readonly name: string;
  /** Each dimension's values, by name. */
  readonly dimensions: Readonly<Record<Dimension, readonly string[]>>;
  readonly constraints?: readonly Constraint<Dimension>[];
  /** The run of `row`, whose own declarations are named after `id`, unique among the rows. */
  readonly cell: (row: Row<Dimension>, id: number) => Omit<GeneratedRun, 'name'>;
}

/** The runs of rows covering every combination of `strength` of `grid`'s dimensions' values. */
export function gridRuns<Dimension extends string>(
  grid: Grid<Dimension>,
  strength: number,
): readonly GeneratedRun[] {
  const names = Object.keys(grid.dimensions) as Dimension[];
  const rows = make({ ...grid.dimensions } as Record<Dimension, string[]>, {
    strength,
    constraints: (grid.constraints ?? []).map(({ requires, holds }) => ({
      operator: 'fn' as const,
      requires: [...requires],
      evaluate: (row: Record<string, unknown>) => holds(row as Row<Dimension>),
    })),
  }) as Row<Dimension>[];
  return rows.map((row, id) => ({
    name: runName(grid.name, ...names.map((name) => row[name] as string)),
    ...grid.cell(row, id),
  }));
}
