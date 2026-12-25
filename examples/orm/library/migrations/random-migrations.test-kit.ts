/**
 * Random migrations applied to a real database, any driver's (design.md §7). Three things must agree: what replaying
 * them says the tables are, what the database itself says after them, and what it says of the same tables created at
 * once. Every row written after the first migration keeps its values, but for what an operation says of them.
 *
 * A case is a list of numbers, which the program turns into operations as it goes, each chosen among what the tables
 * before it allow, so nearly every case is migrations that can be applied, and a failing one shrinks as numbers do.
 */

import { setImmediate } from 'node:timers/promises';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { gives, programOf, runtimeOver } from '../library.test-kit.ts';

const program = programOf(`
from '/std/json' import * as json, Json
from '/std/decimal' import Decimal
from '/std/time' import Time
from './migrations/apply' import apply
from './migrations/describe' import asFound, describe
from './migrations/operations' import Migration, Op
from './migrations/state' import State, stepped, unsettled
from './running/database' import db
from './running/connections' import Performed
from './running/transactions' import connection, Tx
from './schema/references' import unheld
from './schema/shapes' import ColumnInfo, columnNamed, ColumnType, IndexInfo, Reference, TableColumn, TableShape, widens
from './sql/cells' import ResultColumn, ResultType
from './sql/errors' import DbError, spelled
from './sql/fragments' import joined, parameter, Part, quotedName, Sql, sqlName, sqlText

# What each table's columns hold, row by row, as JSON.
type Rows = Map<String, Map<String, Array<Json>>>

const _tables = ["user", "order", "Odd 'name'", "a_b", "a \\"table\\" of the longest name there is: sixty-three bytes, all in"]
const _columns = ["name", "group", "Two \\"words\\"", "b_c", "c", "é"]
const _types = [
  ColumnType.Integer, ColumnType.Text, ColumnType.Boolean, ColumnType.Real
  ColumnType.Decimal, ColumnType.Time, ColumnType.Json
]

# The numbers a case is made of, read one after another, 0 past the last.
struct Picks { numbers: Array<Int>, next: Int = 0 }
fn _pick(picks: &Picks, below: Int) -> Int:
  const number = picks.numbers.at(picks.next) ?? 0
  picks.next += 1
  number % below

# The value of the row \`row\` in a column of \`type\`, alike for a number and its text, so that widening one is known.
fn _value(type: ColumnType, row: Int) -> Json:
  match type:
    case Integer: row
    case Text: row.toString()
    case Boolean: row % 2 == 0
    case Real: row + 0.5
    case ColumnType.Decimal: json.encode(Decimal.from(row))
    case ColumnType.Time: json.encode(Time{value: row})
    case _: ["it's", row]

fn _widened(value: Json, from: ColumnType, to: ColumnType) -> Json:
  if from == to or value == none: return value
  match value:
    case Bool as bit: if bit: 1 else: 0
    case Int as whole: whole.toString()
    case _: value

fn _id(generated: Bool) -> TableColumn:
  TableColumn{column: ColumnInfo{name: "id", type: ColumnType.Integer, optional: false}, generated}

fn _column(picks: &Picks, name: String, isNew: Bool) -> TableColumn:
  const type = _types[_pick(&picks, 7)]
  const optional = _pick(&picks, 2) == 0
  const defaulted = _pick(&picks, 3) == 0 or (isNew and not optional)
  if type == ColumnType.Time and not optional and _pick(&picks, 2) == 0:
    return TableColumn{column: ColumnInfo{name, type, optional}, generated: true}
  TableColumn{column: ColumnInfo{name, type, optional}, default: if defaulted: _value(type, 7) else: none}

fn _table(picks: &Picks, name: String, others: Array<String>, isFirst: Bool) -> TableShape:
  let columns = [_id(_pick(&picks, 2) == 0)]
  for column in _columns[0.._pick(&picks, 4)]:
    if _pick(&picks, 3) == 0:
      const to = others[_pick(&picks, others.length())]
      columns.push(TableColumn{column: ColumnInfo{name: column, type: ColumnType.Integer, optional: true}, references: Reference{table: to, column: "id"}})
    else: columns.push(_column(&picks, column, false))
  let indexes: Array<IndexInfo> = []
  if columns.length() > 1 and _pick(&picks, 2) == 0:
    indexes.push(IndexInfo{columns: [columns[1].column.name], unique: not isFirst and _pick(&picks, 2) == 0})
  if columns.length() > 2 and _pick(&picks, 2) == 0:
    indexes.push(IndexInfo{columns: [columns[2].column.name, "id"], unique: true})
  TableShape{name, columns, primaryKey: ["id"], indexes}

fn _operation(picks: &Picks, state: State) -> Op:
  const free = _tables.filter(fn name: not state.some { it.name == name })
  const kind = if state.length() == 0: 0 else: _pick(&picks, 12)
  const table = if state.length() == 0: _table(&picks, "none", ["none"], false)
  else: state[_pick(&picks, state.length())]
  const others = table.columns.filter { it.column.name != "id" }
  const unused = _columns.filter(fn name: table.columnNamed(name) == none)
  const some = if others.length() == 0: _id(false) else: others[_pick(&picks, others.length())]
  match kind:
    case 0 if free.length() > 0:
      Op.CreateTable(_table(&picks, free[0], [...state.map { it.name }, free[0]], false))
    case 1: Op.DropTable(table.name)
    case 2 if free.length() > 0: Op.RenameTable(table.name, free[_pick(&picks, free.length())])
    case 3 | 4 if unused.length() > 0:
      const added = _column(&picks, unused[0], true)
      const to = state[_pick(&picks, state.length())]
      if added.column.optional and added.default == none and _pick(&picks, 2) == 0:
        Op.AddColumn(table.name, TableColumn{column: ColumnInfo{...added.column, type: ColumnType.Integer}, references: Reference{table: to.name, column: "id"}})
      else: Op.AddColumn(table.name, added)
    case 5 if others.length() > 0: Op.DropColumn(table.name, some.column.name)
    case 6 if unused.length() > 0:
      Op.RenameColumn(table.name, if _pick(&picks, 3) == 0: "id" else: some.column.name, unused[_pick(&picks, unused.length())])
    case 7 | 8 if others.length() > 0:
      const wider = _types.filter { widens(some.column.type, it) }
      const type = if wider.length() == 0 or _pick(&picks, 2) == 0: some.column.type else: wider[_pick(&picks, wider.length())]
      const optional = _pick(&picks, 2) == 0
      Op.AlterColumn(table.name, TableColumn{
        column: ColumnInfo{...some.column, type, optional}
        default: if not optional or _pick(&picks, 2) == 0: _value(type, 9) else: none
        references: if optional and type == some.column.type and _pick(&picks, 2) == 0: some.references else: none
      })
    case 9: Op.AlterColumn(table.name, TableColumn{..._id(_pick(&picks, 2) == 0), references: table.columnNamed("id")?.references})
    case 10 if others.length() > 0:
      Op.AddIndex(table.name, IndexInfo{columns: [some.column.name], unique: _pick(&picks, 2) == 0})
    case _:
      if table.indexes.length() == 0: Op.AddIndex(table.name, IndexInfo{columns: ["id", some.column.name]})
      else: Op.DropIndex(table.name, table.indexes[_pick(&picks, table.indexes.length())])

fn _cells(table: TableShape, of: fn(TableColumn) -> Array<Json>) -> Map<String, Array<Json>>:
  let cells: Map<String, Array<Json>> = [:]
  for each in table.columns: cells[each.column.name] = of(each)
  cells

# What \`op\` makes of the rows; none where the rows there would refuse it.
fn _kept(rows: Rows, op: Op, before: State) -> Rows?:
  let next = clone(rows)
  match op:
    case CreateTable(table): next[table.name] = _cells(table, fn _: [])
    case DropTable(table): _ = next.delete(table)
    case RenameTable(from, to):
      next[to] = clone(next[from])
      _ = next.delete(from)
    case AddColumn(table, column):
      # The moment a row is given is no value to foretell.
      if column.generated and next[table].values()[0].length() > 0: return none
      next[table][column.column.name] = next[table].values()[0].map(fn _: column.default)
    case DropColumn(table, column): _ = next[table].delete(column)
    case RenameColumn(table, from, to):
      next[table][to] = clone(next[table][from])
      _ = next[table].delete(from)
    case AlterColumn(table, column):
      const ColumnInfo{name, type, optional} = column.column
      const was = before.find { it.name == table }?.columnNamed(name)
      next[table][name] = clone(next[table][name]).map {
        const value = _widened(it, was?.column.type ?? type, type)
        if value == none and not optional: column.default else: value
      }
    case _: ()
  next

fn _isUnique(rows: Rows, state: State) -> Bool:
  state.every(fn table: table.indexes.every(fn index:
    not index.unique or _areDistinct(index.columns.map { rows[table.name][it] })))

# Whether every reference that holds finds its row: a table dropped and made again has lost those others refer to.
fn _isWhole(rows: Rows, state: State) -> Bool:
  state.every(fn table: table.columns.every(fn each:
    match each.references:
      case None: true
      case to:
        unheld(each, to, state) != none or rows[table.name][each.column.name].every { it == none or it in rows[to.table][to.column] }))

fn _areDistinct(columns: Array<Array<Json>>) -> Bool:
  const keys = [for i in 0..columns[0].length() if columns.every { it[i] != none }: json.stringify(columns.map { it[i] })]
  [for i in 0..keys.length() if keys[i] in keys[0..i]: i].length() == 0

struct Story { first: Migration, rest: Array<Migration>, state: State, born: State, seeds: Rows, rows: Rows }

fn _story(numbers: Array<Int>) -> Story:
  let picks = Picks{numbers}
  const names = _tables[0..(1 + _pick(&picks, 3))]
  const born = names.map { _table(&picks, it, names, true) }
  const first = Migration{name: "0000", after: [], ops: born.map { Op.CreateTable(it) }}
  let seeds: Rows = [:]
  for i in 0..born.length():
    seeds[born[i].name] = _cells(born[i], fn each: [for row in 1..=3: _seed(each, row, names[0..i])])
  let state = born
  let rows = clone(seeds)
  let rest: Array<Migration> = []
  while picks.next < numbers.length():
    let ops: Array<Op> = []
    let (now, held) = (state, clone(rows))
    for _ in 0..(1 + _pick(&picks, 3)):
      const op = _operation(&picks, now)
      if stepped(now, op) is Ok(after) and _kept(held, op, now) is Rows as kept and _isUnique(kept, after) and _isWhole(kept, after):
        ops.push(op)
        now = after
        held = kept
    if unsettled(now) == none and ops.length() > 0:
      const place = rest.length()
      rest.push(Migration{name: \`000\${place + 1}\`, after: [if place == 0: "0000" else: \`000\${place}\`], ops})
      state = now
      rows = held
  Story{first, rest, state, born, seeds, rows}

fn _seed(each: TableColumn, row: Int, earlier: Array<String>) -> Json:
  match each.references:
    case None: if each.column.optional and row == 2: none else: _value(each.column.type, row)
    case to: if to.table in earlier: row else: none

live async fn _inserted(tx: Tx, table: TableShape, rows: Map<String, Array<Json>>) -> Result<Unit, DbError>:
  const names = joined(table.columns.map { sqlName(it.column.name) }, ", ")
  for row in 0..3:
    const values = joined(table.columns.map { parameter(rows[it.column.name][row], it.column.type) }, ", ")
    _ = (await tx.perform<Unit>(sqlText("insert into ") + sqlName(table.name) + sqlText(" (") + names + sqlText(") values (") + values + sqlText(")"), []))?
  Ok(())

live async fn _stored(tx: Tx, table: TableShape) -> Result<Array<String>, DbError>:
  const chosen = table.columns.map { Sql{parts: [Part.Chosen([Part.Text(quotedName(it.column.name))], it.column.type)]} }
  const columns = table.columns.map { ResultColumn{name: it.column.name, type: ResultType.Value(it.column.type)} }
  const Performed{rows} = (await tx.perform<Map<String, Json>>(sqlText("select ") + joined(chosen, ", ") + sqlText(" from ") + sqlName(table.name), columns))?
  Ok(_lines(rows))

fn _rowsOf(cells: Map<String, Array<Json>>) -> Array<Map<String, Json>>:
  let rows: Array<Map<String, Json>> = []
  for name, column in cells:
    for i in 0..column.length():
      if rows.length() == i: rows.push([:])
      rows[i][name] = clone(column[i])
  rows

fn _lines(rows: Array<Map<String, Json>>) -> Array<String>:
  let lines = rows.map(fn row: json.stringify([for name in _sorted(row.keys()): (name, row[name])]))
  _sorted(lines)

fn _sorted(names: Array<String>) -> Array<String>:
  let sorted = [...names]
  sorted.sort(fn(a, b): if a < b: -1 elif a == b: 0 else: 1)
  sorted

struct Outcome:
  steps: Array<String>
  wanted: State
  found: State
  rows: Map<String, Array<String>>
  stored: Map<String, Array<String>>

fn _said<T>(result: Result<T, DbError>) -> Result<T, String>:
  match result:
    case Ok(value): Ok(value)
    case Err(error): Err(spelled(error))

live async fn migrated(numbers: Array<Int>) -> Result<Outcome, String>:
  const story = _story(numbers)
  (await apply(db, [story.first], fn _: ()))?
  const seeding = _said(await Tx.open(db))?
  for table in story.born: _said(await _inserted(seeding, table, story.seeds[table.name]))?
  _said(await seeding.commit())?
  (await apply(db, [story.first, ...story.rest], fn _: ()))?
  const tx = _said(await Tx.open(db))?
  const found = _said(await describe(tx.connection()))?
  let stored: Map<String, Array<String>> = [:]
  let rows: Map<String, Array<String>> = [:]
  for table in story.state:
    stored[table.name] = _said(await _stored(tx, table))?
    rows[table.name] = _lines(_rowsOf(clone(story.rows[table.name])))
  Ok(Outcome{
    steps: story.rest.flatMap(fn each: each.ops.map(_named))
    wanted: asFound(story.state, db.dialect)
    found: found.filter { it.name != "_orm_migrations" }
    rows
    stored
  })

live async fn created(numbers: Array<Int>) -> Result<State, String>:
  const story = _story(numbers)
  (await apply(db, [Migration{name: "0000", after: [], ops: story.state.map { Op.CreateTable(it) }}], fn _: ()))?
  const tx = _said(await Tx.open(db))?
  Ok((_said(await describe(tx.connection()))?).filter { it.name != "_orm_migrations" })

fn _named(op: Op) -> String:
  match op:
    case CreateTable(table): \`create \${table.name}\`
    case DropTable(table): \`drop \${table}\`
    case RenameTable(from, to): \`rename \${from} to \${to}\`
    case AddColumn(table, column): \`add \${table}.\${json.stringify(column)}\`
    case DropColumn(table, column): \`drop \${table}.\${column}\`
    case RenameColumn(table, from, to): \`rename \${table}.\${from} to \${to}\`
    case AlterColumn(table, column): \`alter \${table}.\${json.stringify(column)}\`
    case AddIndex(table, index): \`index \${table} \${json.stringify(index)}\`
    case DropIndex(table, index): \`unindex \${table} \${json.stringify(index)}\`
    case _: "own"
`);

/** A database random migrations are applied to. */
interface RandomMigrationsOf {
  readonly name: string;
  /** A new, empty database. */
  readonly made: () => Driver | Promise<Driver>;
}

// About seven numbers an operation.
const shortestCase = 20;
const longestCase = 140;
const cases = 40;

/** Declares the property over the databases `made` gives. */
export function testRandomMigrations({ name, made }: RandomMigrationsOf): void {
  it(`leave on ${name} the tables they say, as created at once, and every row's values`, async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.nat({ max: 5039 }), {
          minLength: shortestCase,
          maxLength: longestCase,
          size: 'max',
        }),
        async (numbers) => {
          // A SQLite file answers at once, so nothing else would let the watch of a test that hangs hear of it.
          await setImmediate();
          const start = async (started: string) =>
            gives(runtimeOver(await made()), program, started, { arguments: [numbers] });
          const migrated = (await start('migrated')) as {
            readonly value: {
              readonly wanted: unknown;
              readonly found: unknown;
              readonly rows: unknown;
              readonly stored: unknown;
            };
          };
          expect(migrated).toEqual({ _type: 'Ok', value: expect.anything() });
          const { wanted, found, rows, stored } = migrated.value;
          expect(found).toEqual(wanted);
          expect(stored).toEqual(rows);
          expect(await start('created')).toEqual({ _type: 'Ok', value: wanted });
        },
      ),
      { numRuns: cases },
    );
  });
}
