/**
 * Tables referring to unique columns, one to its own and two to each other's, created on a real Postgres: it takes a
 * reference only to a column already there and unique, where SQLite takes any.
 */

import { expect, it } from 'vitest';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { gives, programOf, runtimeOver } from '../library.test-kit.ts';

const program = programOf(`
from './schema/annotations' import PrimaryKey, References, target, Unique
from './schema/table' import Schema, tableOf
from './sql/creation' import createTables
from './sql/errors' import DbError
from './running/database' import db
from './running/externs' import execute
from './running/transactions' import Tx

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

const schema = Schema.of([tableOf<Node>(), tableOf<Team>(), tableOf<Person>()])

live async fn created() -> Result<Unit, DbError>:
  const tx = (await Tx.open(db))?
  for statement in createTables(schema, db.dialect):
    _ = (await execute(tx.session, statement, []))?
  await tx.commit()
`);

it('takes the tables as createTables orders their statements, no reference lost', async () => {
  const driver = await (await postgresServer()).newDriver();
  expect(await gives(runtimeOver(driver), program, 'created')).toMatchObject({ _type: 'Ok' });
  const connection = await driver.connect();
  const { rows } = await connection.execute(
    "select conname::text from pg_constraint where contype = 'f' order by 1",
    [],
  );
  expect(rows.flat()).toEqual(['node_parent_fkey', 'person_boss_fkey', 'team_owner_id_fkey']);
});
