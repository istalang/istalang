/**
 * Migrations applied to a real database, any driver's (design.md §7): each whole or not at all, once however many apply
 * at once, no row lost that no operation drops, and `requireMigrated` after them.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { gives, programOf, runtimeOver } from '../library.test-kit.ts';

const program = programOf(`
from '/std/json' import Json
from './migrations/applied' import requireMigrated
from './migrations/apply' import apply
from './migrations/describe' import describe
from './migrations/migrate' import migrate
from './migrations/operations' import Migration, Op
from './migrations/plan' import withLibrary
from './migrations/state' import State
from './running/database' import db
from './running/externs' import execute
from './running/transactions' import connection, Tx
from './schema/shapes' import ColumnInfo, ColumnType, IndexInfo, Reference, TableColumn, TableShape
from './schema/table' import Schema
from './sql/errors' import DbError

fn _of(name: String, type: ColumnType, optional: Bool = false, references: Reference? = none, default: Json = none) -> TableColumn:
  TableColumn{column: ColumnInfo{name, type, optional}, references, default}
const _id = TableColumn{column: ColumnInfo{name: "id", type: ColumnType.Integer, optional: false}, generated: true}

fn _both(...statements: Array<String>) -> Op: Op.Sql(statements, statements)

# People and teams referring to each other, and notes of a person, which go with them.
const _first = Migration:
  name: "0001_first"
  after: []
  ops: [
    Op.CreateTable(TableShape{
      name: "people"
      columns: [_id, _of("name", ColumnType.Text), _of("team_id", ColumnType.Integer, optional: true, references: Reference{table: "teams", column: "id"})]
      primaryKey: ["id"]
      indexes: [IndexInfo{columns: ["name"], unique: true}]
    })
    Op.CreateTable(TableShape{
      name: "teams"
      columns: [_id, _of("owner_id", ColumnType.Integer, optional: true, references: Reference{table: "people", column: "id"})]
      primaryKey: ["id"]
    })
    Op.Sql(
      ["create table notes (id integer primary key, by integer not null references people (id) on delete cascade) strict"]
      ["create table notes (id bigint primary key, by bigint not null references people (id) on delete cascade)"]
    )
    _both(
      "insert into people (name) values ('ada'), ('bo'), ('cy')"
      "insert into teams (owner_id) values (1)"
      "update people set team_id = 1"
      "insert into notes (id, by) values (1, 1), (2, 2)"
      "delete from people where name = 'cy'"
    )
  ]

# Every operation SQLite rebuilds a table for, on one others refer to.
const _rebuilding = Migration:
  name: "0002_rebuilding"
  after: ["0001_first"]
  ops: [
    Op.AlterColumn("people", _of("team_id", ColumnType.Integer, optional: true))
    Op.AddColumn("people", TableColumn{column: ColumnInfo{name: "since", type: ColumnType.Time, optional: false}, generated: true})
    Op.AlterColumn("people", _of("team_id", ColumnType.Integer, optional: true, references: Reference{table: "teams", column: "id"}))
    Op.AddColumn("people", _of("age", ColumnType.Integer, default: 30))
  ]

fn _second(name: String, ops: Array<Op>, after: Array<String> = ["0001_first"]) -> Migration: Migration{name, after, ops}

live async fn _apply(migrations: Array<Migration>) -> Result<Unit, String>:
  await apply(db, withLibrary(migrations)?, fn _: ())

live async fn first() -> Result<Unit, String>: await _apply([_first])
live async fn rebuilding() -> Result<Unit, String>: await _apply([_first, _rebuilding])

live async fn atOnce() -> Array<Result<Unit, String>>:
  const (one, other, third) = (_apply([_first, _rebuilding]), _apply([_first, _rebuilding]), _apply([_first, _rebuilding]))
  [await one, await other, await third]

# Fails halfway while anyone is named bo, how \`how\` says.
live async fn halfway(how: String) -> Result<Unit, String>:
  await _apply([_first, _second("0002_halfway", [
    Op.AlterColumn("people", _of("name", ColumnType.Text, optional: true))
    Op.AddColumn("teams", _of("motto", ColumnType.Text, optional: true))
    Op.CreateTable(TableShape{name: "extra", columns: [_id], primaryKey: ["id"]})
    match how:
      case "sql": _both("insert into people (name) select 'ada' from people where name = 'bo'")
      case "err": Op.Run(live async fn tx: if (await _anyBo(tx))?: Err(DbError.Invalid("not while bo is here")) else: Ok(()))
      case "ignored": Op.Run(_ignoring)
      case "committed": Op.Run(live async fn tx: if (await _anyBo(tx))?: await tx.commit() else: Ok(()))
      case _: _both("delete from people where name = 'bo'", "insert into notes (id, by) select 3, 2 where not exists (select 1 from teams where id = 7)")
  ])])

live async fn _ignoring(tx: Tx) -> Result<Unit, DbError>:
  if (await _anyBo(tx))?: _ = await execute(tx.session, "insert into nowhere values (1)", [])
  Ok(())

live async fn _anyBo(tx: Tx) -> Result<Bool, DbError>:
  const answer = (await execute(tx.session, "select 1 from people where name = 'bo'", []))?
  Ok(answer.rows.length() > 0)

# Two migrations of two branches, the second applied first.
const _onA = _second("0002_a", [Op.AlterColumn("people", _of("name", ColumnType.Text, optional: true))])
const _onB = _second("0002_b", [Op.AddColumn("people", _of("nick", ColumnType.Text, default: "?"))])
live async fn branchB() -> Result<Unit, String>: await _apply([_first, _onB])
live async fn merged() -> Result<Unit, String>:
  await _apply([_first, _onA, _onB, _second("0003_merged", [], ["0002_a", "0002_b"])])

# The other branch alone, where the database was given this one's: its column is one no operation here made.
live async fn switched() -> Result<Unit, String>: await _apply([_first, _onA])

# A column, an index or a trigger of one's own, on a table SQLite rebuilds.
live async fn beside(sql: String) -> Result<Unit, String>:
  await _apply([_first, _second("0002_beside", [_both(sql), Op.AlterColumn("people", _of("name", ColumnType.Text, optional: true))])])

# Deletes a person beside an operation done in place, so what refers to them goes as ever.
live async fn cascading() -> Result<Unit, String>:
  await _apply([_first, _second("0002_cascading", [
    Op.AddColumn("teams", _of("motto", ColumnType.Text, optional: true))
    _both("delete from people where name = 'bo'")
  ])])

live async fn recased() -> Result<Unit, String>:
  await _apply([_first, _second("0002_recased", [Op.RenameTable("people", "People"), Op.RenameColumn("People", "name", "Name")])])

const _uncounted = _second("0002_uncounted", [Op.AlterColumn("people", TableColumn{..._id, generated: false})])
const _recounted = _second("0003_recounted", [Op.AlterColumn("people", _id)], ["0002_uncounted"])
live async fn recounted() -> Result<Unit, String>: await _apply([_first, _uncounted, _recounted])

live async fn required(withSecond: Bool) -> Unit:
  await requireMigrated(db, if withSecond: [_first, _rebuilding] else: [_first])

live async fn tables() -> Result<State, DbError>:
  const tx = (await Tx.open(db))?
  await describe(tx.connection())

live async fn command(args: Array<String>) -> Unit:
  await migrate(Schema{tables: []}, [_first, _rebuilding], args)
`);

const ok = (value: unknown = null) => ({ _type: 'Ok', value });
const err = (message: string) => ({ _type: 'Err', error: expect.stringContaining(message) });

/** Runs `started` over `driver`, in a package whose `migrations/` holds `files`; `print` hears each line it prints. */
const ran = (
  driver: Driver,
  started: string,
  arguments_: readonly unknown[],
  { files = [], print = () => undefined }: Printing = {},
) =>
  gives(
    runtimeOver(driver, {
      externs: {
        '/pkg/migrations/files.filesIn(String)': () => files,
        '/pkg/migrations/files.print(String)': (line: string) => {
          print(line);
          return null;
        },
      },
    }),
    program,
    started,
    { arguments: arguments_ },
  );

interface Printing {
  readonly files?: readonly string[];
  readonly print?: (line: string) => void;
}

/** How a run of `apply` ends on the database of `driver`, empty until then. */
export const rebuildingOn = (driver: Driver) => ran(driver, 'rebuilding', []);

/** A kind of database migrations are applied to. */
interface MigratedOf {
  readonly name: string;
  /** A new, empty database. */
  readonly made: () => Driver | Promise<Driver>;
  /** Whether it changes most columns by making their table again. */
  readonly rebuilds: boolean;
  /** One that can't be reached. */
  readonly unreachable: () => Driver;
}

/** Declares the tests of migrations applied to a database `made` gives. */
export function testMigrations({ name, made, rebuilds, unreachable }: MigratedOf): void {
  let driver: Driver;
  beforeEach(async () => {
    driver = await made();
  });
  const start = (started: string, ...arguments_: unknown[]) => ran(driver, started, arguments_);

  /** What `text` gives on a connection of its own. */
  const asked = async (text: string) => {
    const connection = await driver.connect();
    const { rows } = await connection.execute(text, []);
    await connection.release();
    return rows;
  };
  const people = () => asked('select name from people order by name');
  const applied = async () =>
    (await asked('select name from _orm_migrations order by name')).flat();

  describe(`migrations applied on ${name}`, () => {
    it('keep the rows of a table changed, and of those that refer to it', async () => {
      expect(await start('rebuilding')).toEqual(ok());
      expect(await asked('select name, team_id, age from people order by name')).toEqual([
        ['ada', 1n, 30n],
        ['bo', 1n, 30n],
      ]);
      expect(await asked('select id, by from notes order by id')).toEqual([
        [1n, 1n],
        [2n, 2n],
      ]);
      expect(await asked('select owner_id from teams')).toEqual([[1n]]);
      // They still go with their person, foreign keys being on for every connection.
      await asked('update teams set owner_id = null');
      await asked("delete from people where name = 'ada'");
      expect(await asked('select id from notes')).toEqual([[2n]]);
    });

    it('leave a counted key counting from where it was, a row deleted or not', async () => {
      await start('rebuilding');
      await asked("insert into people (name) values ('dee')");
      expect(await asked("select id from people where name = 'dee'")).toEqual([[4n]]);
    });

    it('have a key counted again go on from the largest there', async () => {
      expect(await start('recounted')).toEqual(ok());
      await asked("insert into people (name) values ('dee')");
      expect(await asked("select id from people where name = 'dee'")).toEqual([[3n]]);
    });

    it('are each applied once, by three at once, from an empty database', async () => {
      expect(await start('atOnce')).toEqual([ok(), ok(), ok()]);
      expect(await applied()).toEqual(['0001_first', '0002_rebuilding', 'orm/0001_done']);
      expect(await people()).toEqual([['ada'], ['bo']]);
    });

    it.each([
      ['sql', 'the only one is there twice'],
      ['err', 'not while bo is here'],
      ['ignored', 'nowhere'],
      ['committed', 'commits as the block ends'],
      ['rows', 'refer'],
    ])(
      'failing halfway (%s) leave the database as it was, and go on once they can',
      async (how, why) => {
        await start('first');
        const before = await start('tables');
        const failed = await start('halfway', how);
        expect(failed).toEqual(err('0002_halfway failed, and nothing of it is applied: '));
        expect(failed).toEqual(err(why));
        expect(await start('tables')).toEqual(before);
        expect(await people()).toEqual([['ada'], ['bo']]);
        expect(await applied()).toEqual(['0001_first', 'orm/0001_done']);
        await expect(asked('insert into notes (id, by) values (9, 9)')).rejects.toMatchObject({
          failure: { kind: 'constraint', constraint: 'foreignKey' },
        });
        await asked('delete from notes');
        await asked(
          how === 'rows'
            ? 'insert into teams (id) values (7)'
            : "delete from people where name = 'bo'",
        );
        expect(await start('halfway', how)).toEqual(ok());
        expect(await applied()).toEqual(['0001_first', '0002_halfway', 'orm/0001_done']);
      },
    );

    it('delete with a row those that refer to it by cascade, beside a column added', async () => {
      expect(await start('cascading')).toEqual(ok());
      expect(await asked('select id from notes')).toEqual([[1n]]);
    });

    it('rename a table and a column by their case alone', async () => {
      expect(await start('recased')).toEqual(ok());
      expect(await asked('select "Name" from "People" order by 1')).toEqual([['ada'], ['bo']]);
      expect(await asked('select id from notes order by id')).toEqual([[1n], [2n]]);
    });

    it('of a branch merged keep the columns the other branch added', async () => {
      expect(await start('branchB')).toEqual(ok());
      expect(await start('merged')).toEqual(ok());
      expect(await asked('select name, nick from people order by name')).toEqual([
        ['ada', '?'],
        ['bo', '?'],
      ]);
    });
  });

  describe(`a table that has more than its migrations say, on ${name}`, () => {
    it.each([
      ['column extra', "alter table people add column extra text default 'precious'"],
      ['index own', "create index own on people (name) where name <> ''"],
    ])('keeps its %s', async (what, sql) => {
      expect(await start('beside', sql)).toEqual(rebuilds ? err(`(${what})`) : ok());
      // Refused whole, so the statement making it is undone too; on its own, it is kept.
      await asked(sql).catch(() => undefined);
      expect(await start('switched')).toEqual(rebuilds ? err(`(${what})`) : ok());
      expect(await people()).toEqual([['ada'], ['bo']]);
    });

    it("keeps a column of another branch's", async () => {
      await start('branchB');
      expect(await start('switched')).toEqual(rebuilds ? err('(column nick)') : ok());
      expect(await asked('select distinct nick from people')).toEqual([['?']]);
    });
  });

  describe(`requireMigrated on ${name}`, () => {
    it('passes a database that has every migration', async () => {
      await start('rebuilding');
      expect(await start('required', true)).toBeNull();
    });

    it("stops a program whose database lacks the library's migrations, or one of its own", async () => {
      await expect(start('required', false)).rejects.toThrow(
        'lacks the migrations orm/0001_done, 0001_first',
      );
      await start('first');
      await expect(start('required', true)).rejects.toThrow('lacks the migrations 0002_rebuilding');
    });

    it('stops one whose database is not where it says', async () => {
      driver = unreachable();
      await expect(start('required', true)).rejects.toThrow("can't be reached");
    });
  });

  describe(`the migrate command on ${name}`, () => {
    /** The lines it prints for `args`, and each statement it runs. */
    const command = async (args: readonly string[], files: readonly string[] = []) => {
      const printed: string[] = [];
      const statements: string[] = [];
      const listened: Driver = {
        ...driver,
        connect: async () => {
          const connection = await driver.connect();
          return {
            ...connection,
            execute: (text, parameters) => {
              statements.push(text);
              return connection.execute(text, parameters);
            },
          };
        },
      };
      await ran(listened, 'command', [args], { files, print: (line) => printed.push(line) });
      return { printed, statements };
    };
    const dialect = name.toLowerCase();

    it('prints by sql, each migration in turn, what apply runs', async () => {
      const files = ['all.ista', 'm0001_first.ista', 'm0002_rebuilding.ista', 'helpers.ista'];
      const said = await Promise.all(
        ['orm/0001_done', '0001_first', '0002_rebuilding'].map((migration) =>
          command(['sql', migration, '--dialect', dialect], files),
        ),
      );
      expect(said.flatMap((each) => each.statements)).toEqual([]);
      const printed = said.flatMap((each) => each.printed).filter((line) => !line.startsWith('--'));
      const { statements, printed: told } = await command(['apply'], files);
      expect(told).toEqual([
        'Applied orm/0001_done.',
        'Applied 0001_first.',
        'Applied 0002_rebuilding.',
        'The database has every migration.',
      ]);
      const written = statements.map((text) => `${text};`);
      expect(written.filter((text) => printed.includes(text))).toEqual(printed);
    });

    it.each([
      [['aply'], [], 'Say what to do'],
      [['sql', '0003', '--dialect', 'sqlite'], [], 'There is no migration 0003'],
      [['sql', '0001_first', '--dialect', 'oracle'], [], 'There is no dialect oracle'],
      [['apply'], ['m0003_new.ista'], 'migrations/m0003_new.ista holds a migration that'],
      [['sql', '0001_first', '--dialect', 'sqlite'], ['m0003_new.ista'], 'm0003_new.ista'],
    ])('refuses %j with the files %j', async (args, files, why) => {
      await expect(command(args, files)).rejects.toThrow(why);
    });
  });
}
