/** The Postgres driver on a real server: what it gives, how it fails, and what becomes of its connections. */

import { describe, expect, it } from 'vitest';
import { whenTestDone } from '../../../../../test/teardowns.ts';
import type { Cell, Connection, Driver } from '../driver.ts';
import { type PostgresOptions, postgresDriver } from './driver.ts';
import { postgresServer } from './server.test-kit.ts';

const server = await postgresServer();

const failing = (failure: object) => expect.objectContaining({ failure });
const lost = (kind: 'unavailable' | 'uncertain') => failing({ kind, message: expect.any(String) });

/** A driver of a new database holding one table, closed with its test. */
async function driverOf(options?: PostgresOptions): Promise<Driver> {
  const driver = postgresDriver(await server.newDatabase(), options);
  whenTestDone(() => driver.close());
  const connection = await driver.connect();
  await connection.execute(
    'create table item (id bigint primary key, name text unique, size bigint not null check (size > 0), of bigint references item (id))',
    [],
  );
  await connection.release();
  return driver;
}

const insert = 'insert into item (id, name, size, of) values ($1, $2, $3, $4)';
const item = (id: bigint, name: string): readonly Cell[] => [id, name, 1n, null];

/** The names stored, read by a connection of its own. */
async function namesIn(driver: Driver): Promise<readonly unknown[]> {
  const connection = await driver.connect();
  const { rows } = await connection.execute('select name from item order by id', []);
  await connection.release();
  return rows.flat();
}

/** Ends the server's side of `connection`, as a server going away does. */
async function cut(driver: Driver, connection: Connection): Promise<void> {
  const { rows } = await connection.execute('select pg_backend_pid()', []);
  const other = await driver.connect();
  await other.execute('select pg_terminate_backend($1::int, 5000)', rows.flat());
  await other.release();
}

describe('a statement', () => {
  it('gives its rows, every integer exact, and how many it changed', async () => {
    const connection = await (await driverOf()).connect();
    const most = 2n ** 63n - 1n;
    expect(
      await connection.execute(`${insert}, ($5, $6, $3, $4)`, [1n, 'a', most, null, 2n, null]),
    ).toEqual({ rows: [], changed: 2 });
    const { rows, changed } = await connection.execute(
      'update item set of = 1 returning id, size, name',
      [],
    );
    expect([rows, changed]).toEqual([
      [
        [1n, most, 'a'],
        [2n, most, null],
      ],
      2,
    ]);
  });

  it('gives a boolean and a float as one, and any other type as its text', async () => {
    const connection = await (await driverOf()).connect();
    const { rows } = await connection.execute(
      `select true, $1::boolean, 1.5::float8, $2::float8, 2::int, 0.10, '{"a": 1}'::jsonb`,
      [false, -1e300],
    );
    expect(rows).toEqual([[true, false, 1.5, -1e300, 2n, '0.10', '{"a": 1}']]);
  });

  it.each([
    { constraint: 'unique', name: 'item_pkey', row: [1n, 'b', 1n, null] },
    { constraint: 'unique', name: 'item_name_key', row: [2n, 'a', 1n, null] },
    { constraint: 'notNull', name: 'item.size', row: [2n, 'b', null, null] },
    { constraint: 'check', name: 'item_size_check', row: [2n, 'b', 0n, null] },
    { constraint: 'foreignKey', name: 'item_of_fkey', row: [2n, 'b', 1n, 9n] },
  ])('names the $constraint constraint it breaks, $name', async ({ constraint, name, row }) => {
    const connection = await (await driverOf()).connect();
    await connection.execute(insert, item(1n, 'a'));
    await expect(connection.execute(insert, row)).rejects.toEqual(
      failing({ kind: 'constraint', constraint, name }),
    );
  });

  it.each([
    { of: 'it cannot read', text: 'selec 1' },
    { of: 'that is two', text: 'select 1; select 2' },
    { of: 'given too few parameters', text: 'select $1::int' },
  ])('$of is invalid', async ({ text }) => {
    const connection = await (await driverOf()).connect();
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
  it('keeps nothing unless committed, and lets its connection go as it came', async () => {
    const driver = await driverOf({ connections: 1 });
    const dropped = await driver.connect();
    await dropped.begin();
    await dropped.execute(insert, item(2n, 'b'));
    await dropped.release();
    const kept = await driver.connect();
    await kept.begin();
    await kept.execute(insert, item(3n, 'c'));
    await kept.commit();
    await kept.release();
    expect(await namesIn(driver)).toEqual(['c']);
  });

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

  it('is rolled back as its driver closes', async () => {
    const url = await server.newDatabase();
    const [closed, other] = [postgresDriver(url), postgresDriver(url)];
    whenTestDone(() => other.close());
    const connection = await closed.connect();
    await connection.execute('create table item (id bigint, name text)', []);
    await connection.begin();
    await connection.execute(`insert into item values (1, 'a')`, []);
    await closed.close();
    expect(await namesIn(other)).toEqual([]);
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

  it('let go of runs nothing more, another holding it by then', async () => {
    const driver = await driverOf({ connections: 1 });
    const connection = await driver.connect();
    await connection.release();
    await connection.release();
    await expect(connection.begin()).rejects.toEqual(lost('unavailable'));
    await expect(connection.execute('select 1', [])).rejects.toEqual(lost('unavailable'));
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
