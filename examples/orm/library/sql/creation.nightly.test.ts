/**
 * Tables referring to unique columns, one to its own and two to each other's, created on a real Postgres: it takes a
 * reference only to a column already there and unique, where SQLite takes any.
 */

import { expect, it } from 'vitest';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { created, gives, programOf, runtimeOver } from '../library.test-kit.ts';

const server = await postgresServer();

const program = programOf(`
from './schema/annotations' import PrimaryKey, References, target, Unique
from './schema/table' import Schema, tableOf
from './sql/creation' import createTables
from './running/transactions' import Tx
from './running/database' import db
from './running/externs' import execute
from './sql/errors' import DbError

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

const nodes = tableOf<Node>()
const teams = tableOf<Team>()
const people = tableOf<Person>()
${created}
live async fn _committed(schema: Schema) -> Result<Unit, DbError>:
  const tx = (await _created(schema))?
  await tx.commit()

live async fn ntp() -> Result<Unit, DbError>: await _committed(Schema.of([nodes, teams, people]))
live async fn npt() -> Result<Unit, DbError>: await _committed(Schema.of([nodes, people, teams]))
live async fn tnp() -> Result<Unit, DbError>: await _committed(Schema.of([teams, nodes, people]))
live async fn tpn() -> Result<Unit, DbError>: await _committed(Schema.of([teams, people, nodes]))
live async fn pnt() -> Result<Unit, DbError>: await _committed(Schema.of([people, nodes, teams]))
live async fn ptn() -> Result<Unit, DbError>: await _committed(Schema.of([people, teams, nodes]))
`);

it.each(['ntp', 'npt', 'tnp', 'tpn', 'pnt', 'ptn'])(
  'takes the tables in the order %s, no reference lost',
  async (order) => {
    const driver = await server.newDriver();
    expect(await gives(runtimeOver(driver), program, order)).toMatchObject({ _type: 'Ok' });
    const connection = await driver.connect();
    const { rows } = await connection.execute(
      "select conname::text from pg_constraint where contype = 'f' order by 1",
      [],
    );
    expect(rows.flat()).toEqual(['node_parent_fkey', 'person_boss_fkey', 'team_owner_id_fkey']);
  },
);
