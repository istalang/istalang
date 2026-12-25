/**
 * Migrations at the edges of what a hand may write, on any driver (design.md §7): an `Sql` entry, a
 * trigger made by hand, a key and a default whose values read like something else.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { gives, programOf, runtimeOver } from '../library.test-kit.ts';

const program = programOf(`
from './migrations/apply' import apply
from './migrations/describe' import describe
from './migrations/operations' import Migration, Op
from './migrations/plan' import withLibrary
from './migrations/state' import State
from './running/database' import db
from './running/transactions' import Tx
from './schema/shapes' import ColumnInfo, ColumnType, IndexInfo, Reference, TableColumn, TableShape
from './sql/errors' import DbError

fn _column(name: String, type: ColumnType, generated: Bool = false) -> TableColumn:
  TableColumn{column: ColumnInfo{name, type, optional: false}, generated}

const _counted = _column("id", ColumnType.Integer, generated: true)
const _uncounted = _column("id", ColumnType.Integer)

fn _both(statement: String) -> Op: Op.Sql([statement], [statement])

const _first = Migration:
  name: "0001_first"
  after: []
  ops: [
    Op.CreateTable(TableShape{name: "people", columns: [_counted, _column("name", ColumnType.Text)], primaryKey: ["id"]})
    _both("insert into people (name) values ('ada'), ('bo')")
  ]

live async fn _then(esc ops: Array<Op>) -> Result<Unit, String>:
  await apply(db, withLibrary([_first, Migration{name: "0002_then", after: ["0001_first"], ops}])?, fn _: ())

live async fn twoAsOne() -> Result<Unit, String>:
  await _then([_both("delete from people where name = 'ada'; delete from people where name = 'bo'")])

# A trigger of one's own on a table SQLite then rebuilds.
live async fn triggered(on: String) -> Result<Unit, String>:
  await _then([
    Op.Sql([\`create trigger own after insert on \${on} begin select 1; end\`], [])
    Op.AlterColumn("people", _uncounted)
  ])

# Counted only once its one row has a number below zero.
live async fn countedBelowZero() -> Result<Unit, String>:
  await _then([
    Op.CreateTable(TableShape{name: "tallies", columns: [_uncounted], primaryKey: ["id"]})
    _both("insert into tallies (id) values (-5)")
    Op.AlterColumn("tallies", _counted)
  ])

live async fn defaulted(text: String) -> Result<Unit, String>:
  await _then([Op.AddColumn("people", TableColumn{..._column("motto", ColumnType.Text), default: text})])

# Two branches merged by hand: one refers to a column the other renames, and the database was given the other first.
const _teams = Migration:
  name: "0001_teams"
  after: []
  ops: [
    Op.CreateTable(TableShape{
      name: "teams"
      columns: [_counted, _column("code", ColumnType.Text)]
      primaryKey: ["id"]
      indexes: [IndexInfo{columns: ["code"], unique: true}]
    })
    Op.CreateTable(TableShape{name: "users", columns: [_counted], primaryKey: ["id"]})
  ]

fn _referring(column: String, after: String) -> Migration:
  const team = TableColumn{
    column: ColumnInfo{name: "team", type: ColumnType.Text, optional: true}
    references: Reference{table: "teams", column}
  }
  Migration{name: "0002_a", after: [after], ops: [Op.AddColumn("users", team)]}

const _renaming = Migration{name: "0003_b", after: ["0001_teams"], ops: [Op.RenameColumn("teams", "code", "slug")]}

live async fn oneBranch() -> Result<Unit, String>:
  await apply(db, withLibrary([_teams, _renaming])?, fn _: ())

live async fn bothBranches(column: String, after: String) -> Result<Unit, String>:
  const merged = Migration{name: "0004_merged", after: ["0002_a", "0003_b"], ops: []}
  await apply(db, withLibrary([_teams, _referring(column, after), _renaming, merged])?, fn _: ())

live async fn tables() -> Result<State, DbError>:
  const tx = (await Tx.open(db))?
  await describe(tx.connection)
`);

const outOfTurn =
  /^0002_a can't end so: users\.team refers to teams\.code, .*given 0003_b first.*name 0003_b in its after/u;

const ok = { _type: 'Ok', value: null };

interface Described {
  readonly value: readonly {
    readonly name: string;
    readonly columns: readonly {
      readonly column: { readonly name: string };
      readonly generated: boolean;
    }[];
  }[];
}

/** Declares the tests of hand-written migrations on a database `made` gives. */
export function testEdgeMigrations({
  name,
  made,
  rebuilds,
}: {
  readonly name: string;
  readonly made: () => Driver | Promise<Driver>;
  /** Whether it changes most columns by making their table again. */
  readonly rebuilds: boolean;
}): void {
  let driver: Driver;
  beforeEach(async () => {
    driver = await made();
  });
  const start = (started: string, ...arguments_: unknown[]) =>
    gives(runtimeOver(driver), program, started, { arguments: arguments_ });
  const asked = async (text: string) => {
    const connection = await driver.connect();
    const { rows } = await connection.execute(text, []);
    await connection.release();
    return rows.flat();
  };

  describe(`hand-written migrations on ${name}`, () => {
    it('run all of an Sql entry holding two statements, or none of it', async () => {
      const ended = (await start('twoAsOne')) as { readonly _type: string };
      const done = ended._type === 'Ok';
      // Never one of the two, with the migration recorded as applied.
      expect(await asked('select name from people order by name')).toEqual(
        done ? [] : ['ada', 'bo'],
      );
      expect(await asked("select name from _orm_migrations where name = '0002_then'")).toHaveLength(
        done ? 1 : 0,
      );
    });

    it('refuse one of a branch that would end in tables that can not be, after the other branch', async () => {
      expect(await start('oneBranch')).toEqual(ok);
      const before = await start('tables');
      const ended = await start('bothBranches', 'code', '0001_teams');
      expect(ended).toEqual({
        _type: 'Err',
        error: expect.stringMatching(outOfTurn),
      });
      expect(await start('tables')).toEqual(before);
      expect(await asked("select name from _orm_migrations where name = '0002_a'")).toEqual([]);
      // What it says to do.
      expect(await start('bothBranches', 'slug', '0003_b')).toEqual(ok);
    });

    // SQLite keeps a trigger's table as it was written, in whichever case.
    it.each(rebuilds ? ['people', 'PEOPLE'] : [])(
      'refuse to rebuild a table with a trigger written on %s',
      async (on) => {
        expect(await start('triggered', on)).toEqual({
          _type: 'Err',
          error: expect.stringContaining('(trigger own)'),
        });
      },
    );

    it('count a key whose rows are all below zero', async () => {
      expect(await start('countedBelowZero')).toEqual(ok);
    });

    it.each(['now()', 'unixepoch('])(
      'read a text default of %j back as no moment',
      async (text) => {
        expect(await start('defaulted', text)).toEqual(ok);
        const { value } = (await start('tables')) as Described;
        const motto = value
          .find((table) => table.name === 'people')
          ?.columns.find(({ column }) => column.name === 'motto');
        expect(motto?.generated).toBe(false);
      },
    );
  });
}
