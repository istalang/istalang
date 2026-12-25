/**
 * What `migrate -- generate` writes, applied to a real database, any driver's (design.md §7): for random pairs of
 * schemas, tables referring in circles included, the database has the second's tables after it.
 *
 * The second schema is made of the first by what a program's author does to one: tables and columns dropped, renamed, in
 * chains and swaps too, changed and added. What is gone is told, as the command asks.
 */

import { setImmediate } from 'node:timers/promises';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { gives, programOf, runtimeOver } from '../library.test-kit.ts';
import { randomTables, tableNumbers } from './random-tables.test-kit.ts';

const program = programOf(`
from '/std/json' import * as json, Json
from '/std/decimal' import Decimal
from '/std/time' import Time
from './migrations/apply' import apply
from './migrations/changes' import operations
from './migrations/describe' import asFound, describe
from './migrations/differences' import differences
from './migrations/operations' import Migration, Op
from './migrations/plan' import stateAfter
from './migrations/source' import migrationSource
from './migrations/state' import State, unsettled
from './migrations/told' import Told
from './running/database' import db
from './running/transactions' import connection, Tx
from './schema/shapes' import ColumnInfo, columnNamed, ColumnType, IndexInfo, Reference, TableColumn, TableShape, widens
from './schema/soundness' import clashing, unsound
from './sql/errors' import inWords

${randomTables}

struct Pair { has: State, wants: State, told: Told }

# What becomes of a name: none where it is dropped.
fn _fate(picks: &Picks, name: String, free: Array<String>) -> String?:
  match _pick(&picks, 6):
    case 0: none
    case 1 | 2 if free.length() > 0: free[_pick(&picks, free.length())]
    case _: name

# The fate of each of \`names\`, no two alike: one may take the name of another that is dropped or renamed.
fn _fates(picks: &Picks, names: Array<String>, pool: Array<String>) -> Map<String, String?>:
  const kept = [for name in names if _pick(&picks, 2) == 0: name]
  let fates: Map<String, String?> = [:]
  let taken = clone(kept)
  for name in names:
    const fate = if name in kept: name else: _fate(&picks, name, pool.filter { it not in taken })
    fates[name] = if fate == name or fate == none or fate not in taken: fate else: none
    if fates[name] is String as now: taken.push(now)
  fates

fn _changedColumn(picks: &Picks, was: TableColumn, name: String) -> TableColumn:
  const same = TableColumn{...was, column: ColumnInfo{...was.column, name}}
  if was.generated or _pick(&picks, 2) == 0: return same
  const wider = _types.filter { widens(was.column.type, it) }
  const type = wider[_pick(&picks, wider.length())]
  const optional = _pick(&picks, 2) == 0
  TableColumn{
    column: ColumnInfo{name, type, optional}
    default: if not optional or _pick(&picks, 2) == 0: _value(type, 9) else: none
    references: if type == was.column.type: was.references else: none
  }

fn _pair(numbers: Array<Int>) -> Pair:
  let picks = Picks{numbers}
  const names = _tables[0..(1 + _pick(&picks, 4))]
  const has = names.map { _table(&picks, it, names, false) }
  const fates = _fates(&picks, names, _tables)
  let told = Told{}
  let wants: Array<TableShape> = []
  let ids: Map<String, String> = [:]
  for table in has:
    match fates[table.name]:
      case None: told.drops.push(table.name)
      case now:
        if now != table.name: told.renames.push((table.name, now))
        const columns = _fates(&picks, table.columns.map { it.column.name }, ["id", ..._columns])
        const id = columns["id"] ?? "id"
        ids[now] = id
        let made: Array<TableColumn> = []
        for each in table.columns:
          const name = each.column.name
          match if name == "id": id else: columns[name]:
            case None: told.drops.push(\`\${table.name}.\${name}\`)
            case to if name != "id" and to == id: told.drops.push(\`\${table.name}.\${name}\`)
            case to:
              if to != name: told.renames.push((\`\${table.name}.\${name}\`, to))
              made.push(if name == "id": TableColumn{...each, column: ColumnInfo{...each.column, name: to}} else: _changedColumn(&picks, each, to))
        # A new column has a name no other had, or it would be taken for that one.
        for name in _columns.filter { table.columnNamed(it) == none and not made.some(fn each: each.column.name == it) }:
          if _pick(&picks, 4) == 0: made.push(_column(&picks, name, true))
        wants.push(TableShape{name: now, columns: made, primaryKey: [id], indexes: _indexes(&picks, made)})
  for name in _tables.filter { it not in names and not wants.some(fn each: each.name == it) }:
    if _pick(&picks, 3) == 0:
      wants.push(_table(&picks, name, _tables.filter { it not in names }, false))
      ids[name] = "id"
  # What a column referred to it refers to still, if it is there.
  const settled = wants.map(fn table: TableShape{...table, columns: table.columns.map(fn each: TableColumn{
    ...each
    references: match each.references:
      case None: none
      case to:
        const now = if to.table in fates.keys(): fates[to.table] else: to.table
        if now is String as there and ids.has(there): Reference{table: there, column: ids[there]} else: none
  })})
  if clashing(settled) != none or unsettled(settled) != none or settled.some { unsound(it) != none }:
    return Pair{has: clone(has), wants: has, told: Told{}}
  Pair{has, wants: settled, told}

fn _indexes(picks: &Picks, columns: Array<TableColumn>) -> Array<IndexInfo>:
  let indexes: Array<IndexInfo> = []
  for each in columns:
    if _pick(&picks, 5) == 0: indexes.push(IndexInfo{columns: [each.column.name], unique: _pick(&picks, 2) == 0})
  indexes

fn _first(pair: Pair) -> Migration:
  Migration{name: "0001_first", after: [], ops: pair.has.map { Op.CreateTable(it) }}
fn _second(pair: Pair) -> Result<Migration, String>:
  Ok(Migration{name: "0002_second", after: ["0001_first"], ops: operations(pair.has, pair.wants, pair.told)?})

struct Written { pair: Pair, sources: Array<String> }

live async fn written(numbers: Array<Int>) -> Result<Written, String>:
  const pair = _pair(numbers)
  const both = [_first(pair), _second(pair)?]
  # Nothing is left to write after it.
  if operations(stateAfter(both)?, pair.wants)? != []: return Err("more is left to write")
  Ok(Written{pair, sources: both.map(migrationSource)})

struct Applied { found: State, wanted: State }

live async fn applied(numbers: Array<Int>) -> Result<Applied, String>:
  const pair = _pair(numbers)
  (await apply(db, [_first(pair)], fn _: ()))?
  (await apply(db, [_first(pair), _second(pair)?], fn _: ()))?
  const tx = inWords(await Tx.open(db))?
  Ok(Applied{
    found: (inWords(await describe(tx.connection()))?).filter { it.name != "_orm_migrations" }
    wanted: asFound(pair.wants, db.dialect)
  })
`);

/** What a case writes: the tables it is of, and the text of its two migrations. */
export interface Written {
  readonly pair: { readonly has: unknown; readonly wants: unknown; readonly told: unknown };
  readonly sources: readonly string[];
}

const givenFor = async (driver: Driver, started: string, numbers: readonly number[]) => {
  const ended = (await gives(runtimeOver(driver), program, started, {
    arguments: [numbers],
  })) as { readonly _type: string; readonly value: unknown };
  if (ended._type !== 'Ok') {
    throw new Error(`It was refused: ${JSON.stringify(ended)}`);
  }
  return ended.value;
};

/** What the case `numbers` writes, `driver` never asked. */
export const written = async (driver: Driver, numbers: readonly number[]) =>
  (await givenFor(driver, 'written', numbers)) as Written;

const cases = 40;

/** Declares the property over the databases `made` gives. */
export function testGenerated(name: string, made: () => Driver | Promise<Driver>): void {
  it(`a migration generated leaves on ${name} the tables of the schema`, async () => {
    await fc.assert(
      fc.asyncProperty(tableNumbers, async (numbers) => {
        // A SQLite file answers at once, so nothing else would let the watch of a test that hangs hear of it.
        await setImmediate();
        const { found, wanted } = (await givenFor(await made(), 'applied', numbers)) as {
          readonly found: unknown;
          readonly wanted: unknown;
        };
        expect(found).toEqual(wanted);
      }),
      { numRuns: cases },
    );
  });
}
