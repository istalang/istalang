/** The program the tests of running share, writing users to a real database, and what tests read of it. */

import { created, gives, programOf, type runtimeOver } from '../library.test-kit.ts';

/** `text` with a table of users before it, `create` making it and the library's own, and `stored` giving its rows. */
export const usersProgram = (text: string) =>
  programOf(`
from '/std/runtime' import * as runtime
from './schema/annotations' import PrimaryKey, Unique
from './schema/table' import generated, Schema, tableOf
from './sql/creation' import createTables
from './expressions/expr' import expr
from './statements/insert' import insert
from './statements/query' import asc, query
from './running/done' import librarySchema
from './sql/errors' import DbError
from './running/externs' import execute
from './running/database' import db
from './running/once' import attempt, Attempt
from './running/transactions' import Tx

struct User { @PrimaryKey id: Int, @Unique email: String }
const users = tableOf<User>().generated("id")
const schema = Schema.of([users])
${created}
live async fn create() -> Result<Unit, DbError>:
  const tx = (await _created(librarySchema, schema))?
  await tx.commit()

live async fn stored() -> Result<Array<User>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(from: users, orderBy: expr { [asc(it.email)] }))

live async fn _inserted(tx: Tx, email: String) -> Result<User?, DbError>:
  await tx.first(insert(into: users, row: struct{email}))
${text}`);

export const ok = (value: unknown) => ({ _type: 'Ok', value });
export const err = (error: unknown) => ({ _type: 'Err', error });

/** A user as a write gives it back or as it is stored. */
interface User {
  readonly id: number;
  readonly email: string;
}

/** The users stored in the database of `test`, by email. */
export async function storedIn(
  test: ReturnType<typeof runtimeOver>,
  program: ReturnType<typeof programOf>,
): Promise<readonly User[]> {
  const { value } = (await gives(test, program, 'stored')) as { value: readonly User[] };
  return value;
}
