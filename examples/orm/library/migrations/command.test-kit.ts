/**
 * The `migrate` command's `generate`, `check` and `apply --baseline` on a real database, any driver's (design.md §7).
 *
 * `generate` runs over a package kept in memory, whose schema a test names; what it writes runs in the property's tests
 * and in the shop's (test/examples/orm-migrate.slow.test.ts). A rename is applied here, over rows.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { Driver, StatementResult } from '../host/driver.ts';
import { gives, programOf, runtimeOver } from '../library.test-kit.ts';
import { filesExterns } from './files.test-kit.ts';

const program = programOf(`
from '/std/json' import Json
from './migrations/apply' import apply
from './migrations/changes' import operations
from './migrations/migrate' import migrate
from './migrations/operations' import Migration, Op
from './migrations/plan' import stateAfter
from './migrations/told' import Told
from './running/database' import db
from './schema/shapes' import ColumnInfo, ColumnType, IndexInfo, Reference, TableColumn, TableShape
from './schema/table' import Schema, TableInfo

fn _of(name: String, type: ColumnType, optional: Bool = false, references: Reference? = none, default: Json = none) -> TableColumn:
  TableColumn{column: ColumnInfo{name, type, optional}, references, default}
const _id = TableColumn{column: ColumnInfo{name: "id", type: ColumnType.Integer, optional: false}, generated: true}

fn _people(columns: Array<TableColumn>, indexes: Array<IndexInfo> = []) -> TableShape:
  TableShape{name: "people", columns: [_id, ...columns], primaryKey: ["id"], indexes}

const _teams = TableShape{name: "teams", columns: [_id, _of("motto", ColumnType.Text, optional: true)], primaryKey: ["id"]}
const _columns = [
  _of("name", ColumnType.Text), _of("mail", ColumnType.Text), _of("age", ColumnType.Integer, optional: true)
  _of("team_id", ColumnType.Integer, optional: true, references: Reference{table: "teams", column: "id"})
]
const _named = IndexInfo{columns: ["name"], unique: true}

const _first = Migration{name: "0001_first", after: [], ops: [Op.CreateTable(_people(_columns, [_named])), Op.CreateTable(_teams)]}
const _onA = Migration{name: "0002_a", after: ["0001_first"], ops: [Op.AddColumn("people", _of("nick", ColumnType.Text, optional: true))]}
const _onB = Migration{name: "0002_b", after: ["0001_first"], ops: [Op.DropColumn("teams", "motto")]}

fn _schemaOf(tables: Array<TableShape>) -> Schema:
  Schema{tables: tables.map { TableInfo{shape: it, columnOf: [:]} }}

fn _schemaNamed(name: String) -> Schema:
  match name:
    case "same": _schemaOf([_teams, _people(_columns, [_named])])
    case "more": _schemaOf([_teams, _people([..._columns, _of("nick", ColumnType.Text, optional: true)], [_named])])
    case "less": _schemaOf([_teams, _people(_columns[1..], [])])
    case _: _schemaOf([])

fn _migrationsNamed(name: String) -> Array<Migration>:
  match name:
    case "none": []
    case "branches": [_first, _onA, _onB]
    case _: [_first]

live async fn command(schema: String, migrations: String, args: Array<String>) -> Unit:
  await migrate(_schemaNamed(schema), _migrationsNamed(migrations), args)

# Renames of people, over the rows \`apply\` finds.
live async fn renamed(renames: Array<(String, String)>, now: Array<String>) -> Result<Unit, String>:
  const renamedColumn = fn(each: TableColumn, at: Int): TableColumn{...each, column: ColumnInfo{...each.column, name: now[at]}}
  const texts = [renamedColumn(_columns[0], 0), renamedColumn(_columns[1], 1), ..._columns[2..]]
  const ops = operations(stateAfter([_first])?, [_teams, _people(texts, [IndexInfo{columns: [now[0]], unique: true}])], Told{renames})?
  await apply(db, [_first, Migration{name: "0002_renamed", after: ["0001_first"], ops}], fn _: ())

# \`people\` and \`teams\` take each other's names, the reference following its table.
live async fn swapped() -> Result<Unit, String>:
  const to = Reference{table: "people", column: "id"}
  const referring = _columns.map(fn each: TableColumn{...each, references: if each.references == none: none else: to})
  const wants = [TableShape{..._people(referring, [_named]), name: "teams"}, TableShape{..._teams, name: "people"}]
  const ops = operations(stateAfter([_first])?, wants, Told{renames: [("people", "teams"), ("teams", "people")]})?
  await apply(db, [_first, Migration{name: "0002_swapped", after: ["0001_first"], ops}], fn _: ())
`);

/** What is replaced in the statement making `people` by hand, for each way to make it otherwise. */
const changedBy: Readonly<Record<string, readonly (readonly [RegExp, string])[]>> = {
  id: [
    [/id (?<type>\w+)[^,]*,/u, 'id $<type> not null,'],
    [/\)(?<end>(?: strict)?)$/u, ', primary key (name))$<end>'],
  ],
  type: [[/age \w+/u, 'age real']],
  optional: [[/(?<column>age \w+)/u, '$<column> not null']],
  reference: [[/ references teams \(id\)/u, '']],
};

/** What a run of the command is made of. */
interface CommandRun {
  readonly driver: Driver;
  readonly schema?: string;
  readonly migrations?: string;
  /** The files of the package's `migrations/`, where they aren't as they should be. */
  readonly names?: readonly string[];
}

/** What the command prints for `args`, over the schema and the migrations so named, and the package's files after it. */
export async function commanded(
  args: readonly string[],
  { driver, schema = 'same', migrations = 'first', names = ['all', 'm0001_first'] }: CommandRun,
) {
  const printed: string[] = [];
  const files = new Map(names.map((file) => [`migrations/${file}.ista`, '']));
  const externs = filesExterns({ files, print: (line) => printed.push(line) });
  await gives(runtimeOver(driver, { externs }), program, 'command', {
    arguments: [schema, migrations, args],
  });
  return { printed, files };
}

/** A kind of database the command is run on. */
interface CommandOn {
  readonly name: string;
  /** A new, empty database. */
  readonly made: () => Driver | Promise<Driver>;
  /** What makes the tables of the first migration by hand, as its tests' tables are, but for what a test replaces. */
  readonly byHand: readonly string[];
  /** What `byHand` keeps weaker than a migration would, as it is warned of. */
  readonly weaker: { readonly change: readonly [string, string]; readonly warning: string };
}

/** Declares the tests of the command on a database `made` gives. */
export function testCommand({ name, made, byHand, weaker }: CommandOn): void {
  let driver: Driver;
  beforeEach(async () => {
    driver = await made();
  });

  const asked = async (...texts: readonly string[]) => {
    const connection = await driver.connect();
    const answers: StatementResult[] = [];
    for (const text of texts) {
      // One after another, on one connection.
      // biome-ignore lint/performance/noAwaitInLoops: each statement needs the one before it.
      answers.push(await connection.execute(text, []));
    }
    await connection.release();
    return answers.at(-1)?.rows;
  };
  const applied = async () =>
    (await asked('select name from _orm_migrations order by name'))?.flat();

  /** What the command prints for `args`, over the migrations so named. */
  const command = async (args: readonly string[], migrations = 'first') =>
    (await commanded(args, { driver, migrations, names: [] })).printed;

  describe(`columns renamed on ${name}`, () => {
    it.each([
      ['one', [['people.mail', 'post']], ['name', 'post']],
      [
        'a chain of two',
        [
          ['people.name', 'mail'],
          ['people.mail', 'post'],
        ],
        ['mail', 'post'],
      ],
      [
        'a swap',
        [
          ['people.name', 'mail'],
          ['people.mail', 'name'],
        ],
        ['mail', 'name'],
      ],
    ])('keep every value: %s', async (_, renames, now) => {
      await command(['apply']);
      await asked("insert into people (name, mail) values ('ada', 'ada@x'), ('bo', 'bo@x')");
      expect(
        await gives(runtimeOver(driver, { externs: filesExterns({}) }), program, 'renamed', {
          arguments: [renames, now],
        }),
      ).toEqual({ _type: 'Ok', value: null });
      expect(await asked(`select ${now.join(', ')} from people order by 1`)).toEqual([
        ['ada', 'ada@x'],
        ['bo', 'bo@x'],
      ]);
    });
  });

  describe(`tables that swap names on ${name}`, () => {
    it('keep every row and what each refers to', async () => {
      await command(['apply']);
      await asked(
        "insert into teams (motto) values ('go'), ('on')",
        "insert into people (name, mail, team_id) values ('ada', 'ada@x', 2)",
      );
      expect(
        await gives(runtimeOver(driver, { externs: filesExterns({}) }), program, 'swapped'),
      ).toEqual({ _type: 'Ok', value: null });
      expect(
        await asked('select t.name, p.motto from teams t join people p on p.id = t.team_id'),
      ).toEqual([['ada', 'on']]);
      // The reference holds against the table that took the name.
      await expect(
        asked("insert into teams (name, mail, team_id) values ('bo', 'bo@x', 9)"),
      ).rejects.toThrow();
    });
  });

  describe(`check on ${name}`, () => {
    it('finds nothing on a database only migrated, and says what is left', async () => {
      await command(['apply']);
      expect(await command(['check'])).toEqual([
        'The database is what the migrations it was given say.',
      ]);
      const merged = command(['check'], 'branches');
      await expect(merged).rejects.toThrow('generate --merge');
      await asked('create table other (id integer primary key)');
      expect(await command(['check'])).toEqual([
        'No migration knows the table other.',
        'The database is what the migrations it was given say.',
      ]);
    });

    it('says what is not applied yet, on an empty database too', async () => {
      expect(await command(['check'])).toEqual([
        'orm/0001_done is not applied yet.',
        '0001_first is not applied yet.',
        'The database is what the migrations it was given say.',
      ]);
    });

    it.each([
      ['a column more', ['alter table people add column extra text'], 'people.extra is of no'],
      ['a column less', ['alter table people drop column age'], 'it has no column people.age'],
      ['an index more', ['create index own on people (age)'], 'the index people_age_index (over'],
      ['an index less', ['drop index people_name_key'], 'it has no index people_name_key (unique'],
      ['a table less', ['drop table people'], 'it has no table people'],
    ])('fails for %s', async (_, texts, why) => {
      await command(['apply']);
      await asked(...texts);
      await expect(command(['check'])).rejects.toThrow(why);
    });

    it.each([
      ['a key', 'id', 'the primary key of people is'],
      ['a type', 'type', 'people.age is'],
      ['an optional', 'optional', 'people.age is Int, not Int?'],
      ['a reference', 'reference', 'people.team_id is Int?, not Int? referring to teams.id'],
    ])('fails for %s made otherwise', async (_, what, why) => {
      await command(['apply']);
      const [people = '', ...others] = byHand;
      await asked(
        'drop table people',
        (changedBy[what] ?? []).reduce((text, [from, to]) => text.replace(from, to), people),
        ...others.filter((text) => text.includes('index')),
      );
      await expect(command(['check'])).rejects.toThrow(why);
    });
  });

  describe(`a baseline on ${name}`, () => {
    it('takes a database that has the tables, and apply gives it the rest', async () => {
      await asked(...byHand, "insert into people (name, mail) values ('ada', 'x')");
      expect(await command(['apply', '--baseline', '0001_first'])).toEqual([
        'The database is taken as having 0001_first and those before it. `apply` gives it the rest.',
      ]);
      expect(await applied()).toEqual(['0001_first']);
      expect(await command(['apply'])).toEqual([
        'Applied orm/0001_done.',
        'The database has every migration.',
      ]);
      expect(await asked('select name from people')).toEqual([['ada']]);
      expect(await command(['check'])).toHaveLength(1);
    });

    it('warns of what it keeps weaker than a migration would', async () => {
      const [from, to] = weaker.change;
      await asked(...byHand.map((text) => text.replace(from, to)));
      const said = await command(['apply', '--baseline', '0001_first']);
      expect(said[0]).toBe(`Warning: ${weaker.warning}.`);
      expect(await command(['check'])).toContain(`Warning: ${weaker.warning}.`);
    });

    it('refuses any other, recording nothing', async () => {
      await asked(...byHand, 'alter table people drop column age');
      await expect(command(['apply', '--baseline', '0001_first'])).rejects.toThrow(
        "The database isn't what 0001_first gives: it has no column people.age",
      );
      await expect(applied()).rejects.toThrow();
    });

    it("takes the library's own table where it is as it should be, and refuses another", async () => {
      await command(['apply']);
      await asked('drop table _orm_migrations');
      await command(['apply', '--baseline', '0001_first']);
      expect(await applied()).toEqual(['0001_first', 'orm/0001_done']);
      await asked(
        'drop table _orm_migrations',
        'drop table _orm_done',
        'create table _orm_done (id integer primary key)',
      );
      await expect(command(['apply', '--baseline', '0001_first'])).rejects.toThrow(
        'it has no column _orm_done.key',
      );
    });

    it('refuses one given migrations already, and a migration that is not there', async () => {
      await expect(command(['apply', '--baseline', '0002'])).rejects.toThrow(
        'There is no migration 0002: they are 0001_first',
      );
      await command(['apply']);
      await expect(command(['apply', '--baseline', '0001_first'])).rejects.toThrow(
        'given migrations already: 0001_first',
      );
    });
  });
}
