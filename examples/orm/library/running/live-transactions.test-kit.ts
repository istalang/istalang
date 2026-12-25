/**
 * A transaction of live code on a real database, any driver's (design.md §5): each error a `DbError` tells apart comes as
 * itself, at once, and leaves nothing written.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import type { Driver } from '../host/driver.ts';
import { lost, once, type Step, type Unreliable, unreliable } from '../host/unreliable.test-kit.ts';
import { gives, runtimeOver } from '../library.test-kit.ts';
import { err, ok, storedIn, usersProgram } from './users.test-kit.ts';

const program = usersProgram(`
struct Note { @PrimaryKey id: Int, tags: Array<String> }
const notes = tableOf<Note>()

live async fn createNotes() -> Result<Unit, DbError>:
  const tx = (await _created(Schema.of([notes])))?
  await tx.commit()

live async fn inserted(email: String) -> Result<User?, DbError>:
  const tx = (await Tx.open(db))?
  const user = (await _inserted(tx, email))?
  (await tx.commit())?
  Ok(user)

# Whether what came after an ignored failure, and the commit, gave that same failure.
live async fn ignoring(statements: Array<String>) -> Result<{ failed: DbError?, then: DbError?, commit: DbError? }, DbError>:
  const tx = (await Tx.open(db))?
  let failed: DbError? = none
  for text in statements:
    match await execute(tx.connection.session, text, []):
      case Err(error): failed = failed ?? error
      case Ok(...): ()
  const then = match await _inserted(tx, "after@x"):
    case Err(error): error
    case Ok(...): none
  const committed = match await tx.commit():
    case Err(error): error
    case Ok(...): none
  Ok(struct{failed, then, commit: committed})

live async fn unsaid() -> Result<Array<User>, DbError>:
  const tx = (await Tx.open(db))?
  await tx.all(query(from: users, limit: -1))

live async fn afterCommit() -> Result<User?, DbError>:
  const tx = (await Tx.open(db))?
  (await tx.commit())?
  await _inserted(tx, "ada@x")

live async fn letGo() -> Result<Unit, DbError>:
  const tx = (await Tx.open(db))?
  _ = (await _inserted(tx, "ada@x"))?
  Ok(())

live async fn leaving() -> Result<Unit, DbError>:
  const opening = Tx.open(db)
  if db.name == "main": panic("mine")
  const tx = (await opening)?
  await tx.commit()

live async fn misshapen() -> Result<Array<Note>, DbError>:
  const tx = (await Tx.open(db))?
  (await execute(tx.connection.session, "insert into \\"note\\" (id, tags) values (1, '{\\"a\\": 1}')", []))?
  await tx.all(query(from: notes))
`);

/** What differs between the databases. */
interface TestedDatabase {
  readonly name: string;
  readonly drivers: () => Promise<() => Driver>;
  /** Has a transaction wait only shortly for another's, by a statement of its own where a driver isn't told to. */
  readonly impatient: readonly string[];
}

const lostError = { _type: 'Unavailable', message: 'The connection was lost.' };

/** Declares the tests of live transactions on a database. */
export function testLiveTransactions({ name, drivers, impatient }: TestedDatabase): void {
  let another: () => Driver;
  let driver: Unreliable;
  const start = (called: string, ...arguments_: unknown[]) =>
    gives(runtimeOver(driver), program, called, { arguments: arguments_ });
  const stored = async () => await storedIn(runtimeOver(another()), program);

  beforeEach(async () => {
    another = await drivers();
    driver = unreliable(another());
    await start('create');
    await start('createNotes');
  });

  describe(`a transaction of live code on ${name}`, () => {
    it('that commits is kept, its connection let go of', async () => {
      const result = await start('inserted', 'ada@x');
      expect([result]).toEqual((await stored()).map(ok));
      await expect.poll(() => driver.held).toBe(0);
    });

    it('takes no statement after its commit', async () => {
      expect(await start('afterCommit')).toMatchObject({ error: { _type: 'Invalid' } });
      expect(await stored()).toEqual([]);
    });

    it('whose connection is still made as its program panics, gives it back', async () => {
      // Those that made the tables, which Postgres takes a trip or two to give back.
      await expect.poll(() => driver.held).toBe(0);
      const reached = Promise.withResolvers<void>();
      const goingOn = Promise.withResolvers<void>();
      driver.interrupt = once(({ call }) => call === 'connect', {
        when: 'after',
        by: () => {
          reached.resolve();
          return goingOn.promise;
        },
      });
      const leaving = start('leaving');
      await expect(leaving).rejects.toThrow('mine');
      await reached.promise;
      expect(driver.held).toBe(1);
      goingOn.resolve();
      await expect.poll(() => driver.held).toBe(0);
    });

    it('let go of uncommitted, stores nothing', async () => {
      expect(await start('letGo')).toEqual(ok(null));
      expect(await stored()).toEqual([]);
    });

    it.each([
      { call: 'connect', when: 'before', error: lostError },
      { call: 'begin', when: 'before', error: lostError },
      { call: 'execute', when: 'after', error: lostError },
      { call: 'commit', when: 'before', error: { ...lostError, _type: 'Uncertain' } },
    ] as const)(
      'whose connection is lost at its $call says so at once, and asks for no other',
      async ({ call, when, error }) => {
        const before = driver.asked;
        const isLost = (step: Step) => step.call === call;
        driver.interrupt = once(isLost, {
          when,
          by: () => {
            throw lost(call === 'commit' ? 'uncertain' : 'unavailable');
          },
        });
        expect(await start('inserted', 'ada@x')).toEqual(err(error));
        expect(driver.asked).toBe(before + 1);
        await expect.poll(() => driver.held).toBe(0);
        expect(await stored()).toEqual([]);
      },
    );

    it('that another keeps waiting past its time is busy', async () => {
      const other = await another().connect();
      await other.begin();
      await other.execute(`insert into "user" (email) values ('ada@x')`, []);
      const insert = `insert into "user" (email) values ('ada@x')`;
      const result = await start('ignoring', [...impatient, insert]);
      // SQLite's other writer is met as the transaction begins, Postgres's as it writes the same.
      expect(JSON.stringify(result)).toContain('{"_type":"Busy"}');
      await other.release();
      expect(await stored()).toEqual([]);
    });

    it.each([
      {
        failing: 'a broken constraint',
        text: 'insert into "user" (email) values (null)',
        type: 'Constraint',
      },
      { failing: 'a statement it can not read', text: 'selec 1', type: 'Invalid' },
    ])(
      'that ignores $failing gives it for every later statement, and its commit',
      async ({ text, type }) => {
        const { value } = (await start('ignoring', [text])) as {
          value: Readonly<Record<'failed' | 'then' | 'commit', { _type: string }>>;
        };
        expect(value.failed._type).toBe(type);
        expect(value.then).toEqual(value.failed);
        expect(value.commit).toEqual(value.failed);
        expect(await stored()).toEqual([]);
      },
    );

    it('asked what no dialect says, or giving a row that is none of its type, says so', async () => {
      expect(await start('unsaid')).toMatchObject({ error: { _type: 'Unsupported' } });
      expect(await start('misshapen')).toMatchObject({ error: { _type: 'Shape' } });
    });
  });
}
