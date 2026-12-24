/**
 * Writes from ista code on a real SQLite file (design.md §5): each happens once and gives its
 * result, however its job, its workflow or its database is interrupted.
 */

import { chmodSync, existsSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ManualClock } from '../../../../src/runtime/clock.ts';
import { recordingStore, testRuntime } from '../../../../src/runtime/runtime.test-kit.ts';
import { databaseExterns } from '../host/database.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { type Unreliable, unreliable } from '../host/unreliable.test-kit.ts';
import { databasePath, gives, programOf } from '../library.test-kit.ts';

const program = programOf(`
from '/std/runtime' import * as runtime
from './schema/annotations' import PrimaryKey, Unique
from './schema/table' import generated, Schema, tableOf
from './sql/creation' import createTables
from './schema/shapes' import ColumnType
from './sql/cells' import ResultColumn, ResultType
from './sql/fragments' import sqlText
from './statements/insert' import Conflict, insert
from './running/done' import librarySchema
from './sql/errors' import DbError
from './running/externs' import execute
from './running/database' import db
from './running/once' import attempt, Attempt
from './running/transactions' import Performed, Tx

struct User { @PrimaryKey id: Int, @Unique email: String }
const users = tableOf<User>().generated("id")
const schema = Schema.of([users])

live async fn create() -> Result<Unit, DbError>:
  const tx = (await Tx.open(db))?
  for statement in [...createTables(librarySchema, db.dialect), ...createTables(schema, db.dialect)]:
    _ = (await execute(tx.session, statement, []))?
  await tx.commit()

live async fn emails() -> Result<Array<{ email: String }>, DbError>:
  const tx = (await Tx.open(db))?
  const columns = [ResultColumn{name: "email", type: ResultType.Value(ColumnType.Text)}]
  const Performed{rows} = (await tx.perform<{ email: String }>(sqlText("select email from user order by id"), columns))?
  Ok(rows)

ista async fn _signUp(email: String) -> Result<User?, DbError>:
  await db.first(insert(into: users, row: struct{email}))
live async fn signUp(email: String) -> Result<User?, DbError>:
  await runtime.run(runtime.id()) _signUp(email)

ista const _signingUp = _signUp("ada@x")
ista async fn _signedUp() -> Result<User?, DbError>: await _signingUp
live async fn signedUp() -> Result<User?, DbError>:
  await runtime.run("sign-up") _signedUp()

ista async fn _both(second: String, bySession: Bool) -> Result<String, DbError>:
  await db.transaction {
    (await it.run(insert(into: users, row: struct{email: "ada@x"})))?
    if bySession: _ = await execute(it.session, "insert into user (email) values (null)", [])
    else: _ = await it.run(insert(into: users, row: struct{email: second}))
    Ok("both")
  }
live async fn both(second: String, bySession: Bool) -> Result<String, DbError>:
  await runtime.run(runtime.id()) _both(second, bySession)

ista async fn _refused(says: DbError) -> Result<Unit, DbError>:
  await db.transaction {
    (await it.run(insert(into: users, row: struct{email: "ada@x"})))?
    Err(says)
  }
live async fn refused(says: DbError) -> Result<Unit, DbError>:
  await runtime.run(runtime.id()) _refused(says)

ista async fn _hiding() -> Result<String, DbError>:
  await db.transaction {
    match await it.run(insert(into: users, row: struct{email: "ada@x"})):
      case Ok(...): Ok("stored")
      case Err(...): Err(DbError.Invalid("mine"))
  }
live async fn hiding() -> Result<String, DbError>: await runtime.run(runtime.id()) _hiding()

ista async fn _committing() -> Result<Unit, DbError>:
  await db.transaction {
    (await it.run(insert(into: users, row: struct{email: "ada@x"})))?
    await it.commit()
  }
live async fn committing() -> Result<Unit, DbError>: await runtime.run(runtime.id()) _committing()

live async fn _inserted(tx: Tx, email: String) -> Result<User?, DbError>:
  await tx.first(insert(into: users, row: struct{email}))

live async fn twice() -> Array<Attempt<User?>>:
  const first = attempt(db, "key") { await _inserted(it, "ada@x") }
  const second = attempt(db, "key") { await _inserted(it, "ada@x") }
  [await first, await second]

live async fn sideBySide() -> Array<Attempt<User?>>:
  const first = attempt(db, "a") { await _inserted(it, "ada@x") }
  const second = attempt(db, "b") { await _inserted(it, "bo@x") }
  [await first, await second]

live async fn afterCommit() -> Result<User?, DbError>:
  const tx = (await Tx.open(db))?
  (await tx.commit())?
  await _inserted(tx, "ada@x")

live async fn letGo() -> Result<Unit, DbError>:
  const tx = (await Tx.open(db))?
  _ = (await _inserted(tx, "ada@x"))?
  Ok(())
`);

const readOnly = 0o444;
const writable = 0o644;
const ada = { id: 1, email: 'ada@x' };
const ok = (value: unknown) => ({ _type: 'Ok', value });
const err = (error: unknown) => ({ _type: 'Err', error });
const settled = (result: unknown) => ({ _type: 'Settled', result });

/** What a test runs against: a database holding the tables, and the runtime over it. */
let path: string;
let driver: Unreliable;
let test: ReturnType<typeof testRuntime>;

const stored = async () => {
  const rows = (await gives(testOver(), program, 'emails')) as { value: { email: string }[] };
  return rows.value.map(({ email }) => email);
};

/** A runtime over the database, of a process of its own unless given the `store` of another. */
const testOver = (store = recordingStore()) =>
  testRuntime({ store, clock: new ManualClock(), externs: databaseExterns({ main: driver }) });

beforeEach(async () => {
  path = databasePath();
  driver = unreliable(sqliteDriver(path));
  test = testOver();
  await gives(test, program, 'create');
});

const signUp = (options: Parameters<typeof gives>[3] = {}) =>
  gives(test, program, 'signUp', { arguments: ['ada@x'], ...options });

describe('a write from ista code', () => {
  it('happens once and gives its result, crashing at every await', async () => {
    expect(await signUp({ crashEveryAwait: true })).toEqual(ok(ada));
    expect(await stored()).toEqual(['ada@x']);
  });

  it.each([{ when: 'before' as const }, { when: 'after' as const }])(
    'goes on once a connection lost $when its commit and a database then down are back',
    async ({ when }) => {
      driver.loses = { when, thenRefuses: 2 };
      const before = driver.asked;
      expect(await signUp({ crashEveryAwait: true })).toEqual(ok(ada));
      expect(driver.asked).toBe(before + 4);
      expect(await stored()).toEqual(['ada@x']);
    },
  );

  it('committed as its process died, goes on at the next start while the database is down', async () => {
    const store = recordingStore();
    driver.dies = true;
    const committed = driver.asked;
    // The process that dies: its commit happens and nothing hears of it, so its start never ends.
    gives(testOver(store), program, 'signedUp').catch(() => undefined);
    await expect.poll(() => driver.asked > committed && !driver.dies).toBe(true);
    driver.refuse = 3;
    const next = testOver(store);
    expect(await gives(next, program, 'signedUp', { instance: 'next' })).toEqual(ok(ada));
    expect(driver.refuse).toBe(0);
    expect(await stored()).toEqual(['ada@x']);
  });

  it('committed as its process died, goes on past a file gone read-only', async () => {
    const store = recordingStore();
    driver.dies = true;
    const committed = driver.asked;
    gives(testOver(store), program, 'signedUp').catch(() => undefined);
    await expect.poll(() => driver.asked > committed && !driver.dies).toBe(true);
    const files = [path, `${path}-wal`, `${path}-shm`].filter((file) => existsSync(file));
    const allow = (mode: number) => {
      for (const file of files) {
        chmodSync(file, mode);
      }
    };
    allow(readOnly);
    const refusals = 3;
    const last = driver.asked + refusals;
    // The clock never waits, so the file is made writable where it is asked for.
    driver.hears = (asked) => {
      if (asked > last) {
        allow(writable);
      }
    };
    expect(await gives(testOver(store), program, 'signedUp', { instance: 'next' })).toEqual(
      ok(ada),
    );
    expect(driver.asked).toBeGreaterThan(last);
    expect(await stored()).toEqual(['ada@x']);
  });

  it('waits for a database not there yet, longer each time', async () => {
    driver.refuse = 8;
    const { clock } = test;
    expect(await signUp()).toEqual(ok(ada));
    // 1, 2, 4, 8, 16, 32, then a minute at most.
    expect(clock.now()).toBe(BigInt((63 + 2 * 60) * 1000));
  });

  it.each([{ bySession: false }, { bySession: true }])(
    'fails whole when a statement in it fails, though its block ignores it (its own execute: $bySession)',
    async ({ bySession }) => {
      const arguments_ = ['ada@x', bySession];
      expect(await gives(test, program, 'both', { arguments: arguments_ })).toEqual(
        err({
          _type: 'Constraint',
          kind: bySession ? 'notNull' : 'unique',
          name: 'user.email',
        }),
      );
      expect(await stored()).toEqual([]);
    },
  );

  it('fails whole for a value no database keeps, though its block ignores it', async () => {
    expect(await gives(test, program, 'both', { arguments: ['a\u0000b', false] })).toMatchObject({
      _type: 'Err',
      error: { _type: 'Invalid' },
    });
    expect(await stored()).toEqual([]);
  });

  it("gives its block's own error, tried once, whatever it says", async () => {
    const before = driver.asked;
    const says = { _type: 'Unavailable', message: 'mine' };
    expect(await gives(test, program, 'refused', { arguments: [says] })).toEqual(err(says));
    expect(driver.asked).toBe(before + 1);
    expect(await stored()).toEqual([]);
  });

  it('tries again after the database failed it, though its block answers with its own error', async () => {
    driver.breaksAt = 'into "user"';
    expect(await gives(test, program, 'hiding')).toEqual(ok('stored'));
    expect(await stored()).toEqual(['ada@x']);
  });

  it('refuses a block that commits by itself', async () => {
    expect(await gives(test, program, 'committing')).toMatchObject({
      _type: 'Err',
      error: { _type: 'Invalid' },
    });
    expect(await stored()).toEqual([]);
  });

  it("says to migrate where the library's table is missing", async () => {
    driver = unreliable(sqliteDriver(databasePath()));
    test = testOver();
    expect(await signUp()).toMatchObject({
      error: { _type: 'Invalid', message: expect.stringContaining('migrate apply') },
    });
  });
});

describe('two transactions of one process', () => {
  it('of one job insert once, and both give its result', async () => {
    expect(await gives(test, program, 'twice')).toEqual([settled(ok(ada)), settled(ok(ada))]);
    expect(await stored()).toEqual(['ada@x']);
  });

  it('unrelated to each other both succeed', async () => {
    expect(await gives(test, program, 'sideBySide')).toEqual([
      settled(ok(ada)),
      settled(ok({ id: 2, email: 'bo@x' })),
    ]);
    expect(await stored()).toEqual(['ada@x', 'bo@x']);
  });
});

describe('a transaction of live code', () => {
  it('takes no statement after its commit', async () => {
    expect(await gives(test, program, 'afterCommit')).toMatchObject({
      _type: 'Err',
      error: { _type: 'Invalid' },
    });
    expect(await stored()).toEqual([]);
  });

  it('let go of uncommitted, stores nothing', async () => {
    expect(await gives(test, program, 'letGo')).toEqual(ok(null));
    expect(await stored()).toEqual([]);
  });
});
