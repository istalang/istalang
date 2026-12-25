/** Tables whose references must wait on Postgres: one's to its own unique column, and two tables' to each other's. */

import { programOf } from '../library.test-kit.ts';

export const program = programOf(`
from './schema/annotations' import PrimaryKey, References, target, Unique
from './schema/table' import Schema, tableOf
from './sql/creation' import createTables
from './sql/dialects' import Dialect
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

const schemas = [Schema.of([tableOf<Node>()]), Schema.of([tableOf<Team>(), tableOf<Person>()])]

live async fn toItself() -> Array<String>: createTables(schemas[0], Dialect.Postgres)

live async fn toEachOther() -> Array<String>: createTables(schemas[1], Dialect.Postgres)

live async fn created() -> Result<Unit, DbError>:
  const tx = (await Tx.open(db))?
  for statement in schemas.flatMap(fn each: createTables(each, db.dialect)):
    _ = (await execute(tx.session, statement, []))?
  await tx.commit()
`);
