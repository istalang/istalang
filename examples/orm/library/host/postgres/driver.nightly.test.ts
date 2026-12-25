/** The Postgres driver on a real server: what every driver promises, and what becomes of its connections. */

import { describe, expect, it } from 'vitest';
import { whenTestDone } from '../../../../../test/teardowns.ts';
import { failing, item, itemsOf, namesIn, testDriver } from '../driver.test-kit.ts';
import type { Cell, Connection, Driver } from '../driver.ts';
import type { Lost } from '../failures.ts';
import { type PostgresOptions, postgresDriver } from './driver.ts';
import { postgresServer } from './server.test-kit.ts';

const server = await postgresServer();
const postgres = { int: 'bigint', mark: (position: number) => `$${position}` };
const { create, insert } = itemsOf(postgres);

const lost = (kind: Lost) => failing({ kind, message: expect.any(String) });

testDriver({
  name: 'Postgres',
  database: async () => {
    const url = await server.newDatabase();
    return () => {
      const driver = postgresDriver(url);
      whenTestDone(() => driver.close());
      return driver;
    };
  },
  ...postgres,
  constraints: {
    key: 'item_pkey',
    unique: 'item_name_key',
    notNull: 'item.size',
    check: 'item_size_check',
    foreignKey: 'item_of_fkey',
  },
});

/** A driver of a new database holding `item`. */
async function driverOf(options?: PostgresOptions): Promise<Driver> {
  const driver = await server.newDriver(options);
  const connection = await driver.connect();
  await connection.execute(create, []);
  await connection.release();
  return driver;
}

/** Ends the server's side of `connection`, as a server going away does. */
async function cut(driver: Driver, connection: Connection): Promise<void> {
  const { rows } = await connection.execute('select pg_backend_pid()', []);
  const other = await driver.connect();
  await other.execute('select pg_terminate_backend($1::int, 5000)', rows.flat());
  await other.release();
}

describe('a statement', () => {
  it('gives a boolean and a float as one, and any other type as its text', async () => {
    const connection = await (await driverOf()).connect();
    const { rows } = await connection.execute(
      `select true, $1::boolean, 1.5::float8, $2::float8, 2::int, 0.10, '{"a": 1}'::jsonb`,
      [false, -1e300],
    );
    expect(rows).toEqual([[true, false, 1.5, -1e300, 2n, '0.10', '{"a": 1}']]);
  });

  it.each([
    {
      of: 'dropping a table another refers to',
      before: 'create table note (of bigint references item (id))',
      text: 'drop table item',
    },
    { of: 'no transaction may hold', before: 'begin', text: 'vacuum' },
    {
      of: 'reading a sequence not used yet',
      before: 'create sequence s',
      text: `select currval('s')`,
    },
    { of: 'that is two', before: 'select 1', text: 'select 1; select 2' },
    { of: 'given too few parameters', before: 'select 1', text: 'select $1::int' },
  ])('$of is invalid', async ({ before, text }) => {
    const connection = await (await driverOf()).connect();
    await connection.execute(before, []);
    await expect(connection.execute(text, [])).rejects.toEqual(
      failing({ kind: 'invalid', message: expect.any(String) }),
    );
  });

  it('that breaks our own code is no failure of the database', async () => {
    const connection = await (await driverOf()).connect();
    const mistaken = {
      toPostgres: () => {
        throw new TypeError('ours');
      },
    } as unknown as Cell;
    await expect(connection.execute('select $1::int', [mistaken])).rejects.toBeInstanceOf(
      TypeError,
    );
  });
});

describe('a transaction', () => {
  it('writes beside another', async () => {
    const driver = await driverOf();
    const [first, second] = [await driver.connect(), await driver.connect()];
    await first.begin();
    await second.begin();
    await first.execute(insert, item(1n, 'a'));
    await second.execute(insert, item(2n, 'b'));
    await second.commit();
    await first.commit();
    expect(await namesIn(driver)).toEqual(['a', 'b']);
  });

  it('let go of while a statement of it runs is rolled back after it', async () => {
    const driver = await driverOf({ connections: 1 });
    const connection = await driver.connect();
    await connection.begin();
    await connection.execute(insert, item(1n, 'a'));
    const running = connection.execute('select pg_sleep(0.1)', []);
    await connection.release();
    expect((await running).changed).toBe(1);
    expect(await namesIn(driver)).toEqual([]);
  });

  it('a statement failed in is not committed, and its commit says so', async () => {
    const driver = await driverOf();
    const connection = await driver.connect();
    await connection.begin();
    await connection.execute(insert, item(1n, 'a'));
    await expect(connection.execute('select 1 / 0', [])).rejects.toEqual(
      failing({ kind: 'invalid', message: 'division by zero' }),
    );
    await expect(connection.commit()).rejects.toEqual(
      failing({ kind: 'invalid', message: expect.stringContaining('rolled it back') }),
    );
    expect(await namesIn(driver)).toEqual([]);
  });

  it('in the way of another both ways is one Postgres could not put in an order', async () => {
    const driver = await driverOf();
    const [first, second] = [await driver.connect(), await driver.connect()];
    await first.execute(insert, item(1n, 'a'));
    await first.execute(insert, item(2n, 'b'));
    const grow = 'update item set size = size + 1 where id = $1::bigint';
    await first.begin();
    await second.begin();
    await first.execute(grow, [1n]);
    await second.execute(grow, [2n]);
    const crossed = await Promise.allSettled([
      first.execute(grow, [2n]).finally(() => first.release()),
      second.execute(grow, [1n]).finally(() => second.release()),
    ]);
    const failed = crossed.flatMap((each) => (each.status === 'rejected' ? [each.reason] : []));
    expect(failed).toEqual([failing({ kind: 'serialization' })]);
  });
});

describe('a connection', () => {
  it('lost is unavailable, uncertain in a commit, and the next one is another', async () => {
    const driver = await driverOf({ connections: 2 });
    const [cutEarly, cutLate] = [await driver.connect(), await driver.connect()];
    await cutEarly.release();
    await cutLate.begin();
    await cutLate.execute(insert, item(1n, 'a'));
    await cut(driver, cutLate);
    await expect(cutLate.commit()).rejects.toEqual(lost('uncertain'));
    await expect(cutLate.execute('select 1', [])).rejects.toEqual(lost('unavailable'));
    await cutLate.release();
    expect(await namesIn(driver)).toEqual([]);
  });

  it('lost while no one holds it is not given', async () => {
    const driver = await driverOf({ connections: 2 });
    const idle = await driver.connect();
    const { rows } = await idle.execute('select pg_backend_pid()', []);
    const other = await driver.connect();
    await idle.release();
    await other.execute('select pg_terminate_backend($1::int, 5000)', rows.flat());
    await other.release();
    expect(await namesIn(driver)).toEqual([]);
    expect(await namesIn(driver)).toEqual([]);
  });

  it("let go of is another caller's by then, and holds nothing of what the last one set", async () => {
    const driver = await driverOf({ connections: 1 });
    const connection = await driver.connect();
    await connection.begin();
    await connection.execute('set search_path = nowhere', []);
    await connection.execute('select pg_advisory_lock(1)', []);
    await connection.commit();
    await connection.release();
    await expect(connection.execute('select 1', [])).rejects.toEqual(lost('unavailable'));
    const next = await driver.connect();
    const { rows } = await next.execute(
      `select current_setting('search_path'), (select count(*) from pg_locks where locktype = 'advisory')`,
      [],
    );
    expect(rows).toEqual([['"$user", public', 0n]]);
  });

  it('is waited for only so long, by a server not there or a pool all in use', async () => {
    const driver = await driverOf({ connections: 1, timeout: 50 });
    const held = await driver.connect();
    await expect(driver.connect()).rejects.toEqual(lost('unavailable'));
    await held.release();
    const nowhere = postgresDriver('postgres://localhost:1/none');
    await expect(nowhere.connect()).rejects.toEqual(lost('unavailable'));
  });
});
