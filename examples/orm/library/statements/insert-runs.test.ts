/** Inserts run on a real SQLite file: what insert.test.ista pins as text must also be taken. */

import { describe, expect, it } from 'vitest';
import { testRuntime } from '../../../../src/runtime/runtime.test-kit.ts';
import { databaseExterns } from '../host/database.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath, gives, programOf } from '../library.test-kit.ts';

const program = programOf(`
from './schema/annotations' import PrimaryKey
from './schema/table' import generated, Schema, tableOf
from './sql/creation' import createTables
from './statements/insert' import Conflict, insert
from './running/database' import db
from './sql/errors' import DbError
from './running/externs' import execute
from './running/transactions' import Tx

struct User { @PrimaryKey id: Int, email: String, nick: String, age: Int }
const users = tableOf<User>().generated("id")
struct Ticket:
  @PrimaryKey
  id: Int
const tickets = tableOf<Ticket>().generated("id")

live async fn _created() -> Result<Tx, DbError>:
  const tx = (await Tx.open(db))?
  for statement in createTables(Schema.of([users, tickets]), db.dialect):
    _ = (await execute(tx.session, statement, []))?
  Ok(tx)

live async fn reordered() -> Result<Array<User>, DbError>:
  const tx = (await _created())?
  const rows = [
    struct{age: 1, nick: "n", email: "e"}
    struct{nick: "m", age: 2, email: "f"}
  ]
  await tx.all(insert(into: users, rows: rows))

live async fn onlyGenerated() -> Result<Int, DbError>:
  const tx = (await _created())?
  await tx.run(insert(into: tickets, row: struct{}, onConflict: Conflict.Skip))
`);

const run = (name: string) => {
  const driver = sqliteDriver(databasePath());
  return gives(testRuntime({ externs: databaseExterns({ main: driver }) }), program, name);
};

describe('an insert on SQLite', () => {
  it('puts each value in its own column, however the row is written', async () => {
    expect(await run('reordered')).toEqual({
      _type: 'Ok',
      value: [
        { id: 1, email: 'e', nick: 'n', age: 1 },
        { id: 2, email: 'f', nick: 'm', age: 2 },
      ],
    });
  });

  it('skips on a conflict in a table that fills every column itself', async () => {
    expect(await run('onlyGenerated')).toEqual({ _type: 'Ok', value: 1 });
  });
});
