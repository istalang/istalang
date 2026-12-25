/** Inserts run on a real database, any driver's: what insert.test.ista pins as text must also be taken. */

import { describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { gives, programOf, runtimeOver } from '../library.test-kit.ts';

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

live async fn noRows() -> Result<Array<User>, DbError>:
  const tx = (await _created())?
  const rows: Array<Omit<User, "id">> = []
  _ = (await tx.all(insert(into: users, rows: rows, onConflict: Conflict.Skip)))?
  _ = (await tx.all(insert(into: users, rows: rows, onConflict: Conflict.Replace(["id"]))))?
  await tx.all(insert(into: users, rows: rows))

live async fn onlyGenerated() -> Result<Int, DbError>:
  const tx = (await _created())?
  await tx.run(insert(into: tickets, row: struct{}, onConflict: Conflict.Skip))
`);

/** Declares the tests of inserts on the empty databases `made` gives. */
export function testInserts(name: string, made: () => Driver | Promise<Driver>): void {
  const run = async (start: string) => await gives(runtimeOver(await made()), program, start);

  describe(`an insert on ${name}`, () => {
    it('puts each value in its own column, however the row is written', async () => {
      expect(await run('reordered')).toEqual({
        _type: 'Ok',
        value: [
          { id: 1, email: 'e', nick: 'n', age: 1 },
          { id: 2, email: 'f', nick: 'm', age: 2 },
        ],
      });
    });

    it('of no rows is taken, whatever it does on a conflict, and gives none', async () => {
      expect(await run('noRows')).toEqual({ _type: 'Ok', value: [] });
    });

    it('skips on a conflict in a table that fills every column itself', async () => {
      expect(await run('onlyGenerated')).toEqual({ _type: 'Ok', value: 1 });
    });
  });
}
