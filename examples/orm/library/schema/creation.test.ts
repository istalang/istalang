/**
 * The order tables are created in, over any tables referring to each other's keys and unique
 * columns, required or not: nothing is named before it is there, everything is made once, and what
 * is refused is exactly what no order could make.
 */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { testRuntime } from '../../../../src/runtime/runtime.test-kit.ts';
import { gives, programOf } from '../library.test-kit.ts';

const program = programOf(`
from './schema/creation' import CreationStep, creationOf
from './schema/shapes' import TableShape
live async fn made(tables: Array<TableShape>) -> Result<Array<CreationStep>, String>: creationOf(tables)
`);

interface Column {
  readonly column: { readonly name: string; readonly type: object; readonly optional: boolean };
  readonly generated: boolean;
  readonly default: null;
  readonly references: { readonly table: string; readonly column: string } | null;
}
interface Index {
  readonly columns: readonly string[];
  readonly unique: boolean;
}
interface Table {
  readonly name: string;
  readonly columns: readonly Column[];
  readonly primaryKey: readonly string[];
  readonly indexes: readonly Index[];
}
type Step =
  | { readonly _type: 'Create'; readonly table: Table }
  | {
      readonly _type: 'Add';
      readonly table: string;
      readonly column: Column;
      readonly indexes: readonly Index[];
    };

const tableNames = ['a', 'b', 'c', 'd'];
const columnNames = ['id', 'x', 'y'];

/** A table whose key is `id`, `x` and `y` unique, each column maybe referring to any other. */
const table = (name: string) =>
  fc
    .tuple(
      ...columnNames.map((column) =>
        fc
          .record({
            optional: column === 'id' ? fc.constant(false) : fc.boolean(),
            to: fc.option(
              fc.record({
                table: fc.constantFrom(...tableNames),
                column: fc.constantFrom(...columnNames),
              }),
            ),
          })
          .map(
            ({ optional, to }): Column => ({
              column: { name: column, type: { _type: 'Integer' }, optional },
              generated: false,
              default: null,
              references: to,
            }),
          ),
      ),
    )
    .map(
      (columns): Table => ({
        name,
        columns,
        primaryKey: ['id'],
        indexes: [
          { columns: ['x'], unique: true },
          { columns: ['y'], unique: true },
          { columns: ['x', 'y'], unique: false },
        ],
      }),
    );
const schemas = fc.tuple(...tableNames.map(table));

const at = (owner: string, column: string) => `${owner}.${column}`;
const targetOf = ({ references }: Column) =>
  references === null ? undefined : at(references.table, references.column);

/** Whether some order makes every column of `tables`, found by making whatever can be until nothing can. */
function isPossible(tables: readonly Table[]): boolean {
  const there = new Set<string>();
  const created = new Set<string>();
  const total = tables.length * columnNames.length;
  for (let before = -1; before < there.size; ) {
    before = there.size;
    for (const each of tables) {
      const own = columnsMade(each, there, created.has(each.name));
      if (own.length > 0) {
        created.add(each.name);
      }
      for (const name of own) {
        there.add(at(each.name, name));
      }
    }
  }
  return there.size === total;
}

/** The columns of `each` that can be there now, once it can be created: none while it can't. */
function columnsMade(each: Table, there: ReadonlySet<string>, isCreated: boolean): string[] {
  const own = heldTogether(each.columns, each.name, there);
  const isWhole = each.columns.every((column) => column.column.optional || own.includes(column));
  return isCreated || isWhole ? own.map(({ column }) => column.name) : [];
}

/** Those of a table's `columns` that refer to what is there or to each other: the rest taken out till none is left. */
function heldTogether(
  columns: readonly Column[],
  owner: string,
  there: ReadonlySet<string>,
): readonly Column[] {
  const names = new Set(columns.map(({ column }) => at(owner, column.name)));
  const held = columns.filter((column) => {
    const target = targetOf(column);
    return target === undefined || there.has(target) || names.has(target);
  });
  return held.length === columns.length ? held : heldTogether(held, owner, there);
}

/** What each step makes, checked against what is there as it is made. */
function replayed(steps: readonly Step[]): { made: string[]; indexes: string[]; early: string[] } {
  const made: string[] = [];
  const indexes: string[] = [];
  const early: string[] = [];
  for (const step of steps) {
    const [name, columns, own] =
      step._type === 'Create'
        ? [step.table.name, step.table.columns, step.table.indexes]
        : [step.table, [step.column], step.indexes];
    made.push(...columns.map(({ column }) => at(name, column.name)));
    const there = new Set(made);
    early.push(
      ...columns
        .map(targetOf)
        .filter((to) => to !== undefined && !there.has(to))
        .map(String),
    );
    early.push(
      ...own
        .flatMap((index) => index.columns.map((each) => at(name, each)))
        .filter((each) => !there.has(each)),
    );
    indexes.push(...own.map((index) => at(name, index.columns.join())));
  }
  return { made, indexes, early };
}

/** How many times each of `names` is among them. */
const counted = (names: readonly string[]) =>
  Object.fromEntries(names.map((name) => [name, names.filter((each) => each === name).length]));

it('makes everything once, each after what it names, or refuses what no order makes', async () => {
  await fc.assert(
    fc.asyncProperty(schemas, async (tables) => {
      const given = (await gives(testRuntime(), program, 'made', { arguments: [tables] })) as {
        readonly _type: 'Ok' | 'Err';
        readonly value?: readonly Step[];
      };
      const all = (of: readonly string[]) =>
        given.value === undefined
          ? []
          : tableNames.flatMap((name) => of.map((each) => at(name, each)));
      const { made, indexes, early } = replayed(given.value ?? []);
      expect(given._type).toBe(isPossible(tables) ? 'Ok' : 'Err');
      expect(early).toEqual([]);
      expect(counted(made)).toEqual(counted(all(columnNames)));
      expect(counted(indexes)).toEqual(counted(all(['x', 'x,y', 'y'])));
    }),
    { numRuns: 1000 },
  );
});
