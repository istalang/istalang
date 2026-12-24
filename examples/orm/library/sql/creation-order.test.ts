/**
 * The order `createTables` gives must be one Postgres takes (design.md §7): a reference may name
 * only a column that is there and already unique. SQLite accepts any order, so running on it shows
 * nothing; the statements themselves are read here.
 */

import { describe, expect, it } from 'vitest';
import { testRuntime } from '../../../../src/runtime/runtime.test-kit.ts';
import { databaseExterns } from '../host/database.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath, gives, programOf } from '../library.test-kit.ts';

const program = programOf(`
from './schema/annotations' import PrimaryKey, References, target, Unique
from './schema/table' import Schema, tableOf
from './sql/creation' import createTables
from './sql/dialects' import Dialect

struct Node:
  @PrimaryKey
  id: Int

  @Unique
  code: String

  @References{fn(): target<Node, "code">()}
  parent: String?

struct Team:
  @PrimaryKey
  id: Int

  @Unique
  @References{fn(): target<Person, "id">()}
  ownerId: Int?

struct Person:
  @PrimaryKey
  id: Int

  @References{fn(): target<Team, "ownerId">()}
  boss: Int?

live async fn toItself() -> Array<String>:
  createTables(Schema.of([tableOf<Node>()]), Dialect.Postgres)

live async fn throughAnAddedColumn() -> Array<String>:
  createTables(Schema.of([tableOf<Team>(), tableOf<Person>()]), Dialect.Postgres)
`);

const quoted = /"(?<name>[^"]+)"/gu;
const names = (list: string) => [...list.matchAll(quoted)].map(({ groups }) => groups?.name ?? '');

const tableNamed =
  /^(?:create table|alter table|create unique index "[^"]+" on) "(?<table>[^"]+)"/u;
const tableKey = /primary key \((?<columns>[^)]*)\)/u;
const columnKey = /"(?<column>[^"]+)" [^,(]* primary key/u;
const reference = /references "(?<to>[^"]+)" \("(?<column>[^"]+)"\)/gu;

/** The references in `statements` to a column that isn't yet there and unique. */
function early(statements: readonly string[]): string[] {
  const unique = new Set<string>();
  const found: string[] = [];
  const read = (statement: string) => {
    const table = tableNamed.exec(statement)?.groups?.table;
    if (statement.startsWith('create unique index')) {
      unique.add(`${table}.${names(statement.slice(statement.indexOf('('))).join()}`);
      return;
    }
    // A key made with its table is unique for the table's own references too.
    const key = tableKey.exec(statement)?.groups?.columns;
    const column =
      key === undefined ? columnKey.exec(statement)?.groups?.column : names(key).join();
    unique.add(`${table}.${column}`);
    for (const { groups } of statement.matchAll(reference)) {
      const target = `${groups?.to}.${groups?.column}`;
      if (!unique.has(target)) {
        found.push(`${target} in: ${statement}`);
      }
    }
  };
  for (const statement of statements) {
    read(statement);
  }
  return found;
}

describe("createTables' order for Postgres", () => {
  const made = async (name: string) => {
    const driver = sqliteDriver(databasePath());
    const test = testRuntime({ externs: databaseExterns({ main: driver }) });
    return (await gives(test, program, name)) as string[];
  };

  it('has a table referring to its own unique column find it unique', async () => {
    expect(early(await made('toItself'))).toEqual([]);
  });

  it('has a table refer to a unique column of one created after it only once that is there', async () => {
    expect(early(await made('throughAnAddedColumn'))).toEqual([]);
  });
});
