/** The SQLite driver on real files: what it gives, how it fails, and how two writers of a process take turns. */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { databasePath } from '../../library.test-kit.ts';
import type { Connection } from '../driver.ts';
import { sqliteDriver } from './driver.ts';

const failing = (failure: object) => expect.objectContaining({ failure });

async function connected(path = databasePath(), timeout = 20): Promise<Connection> {
  const connection = await sqliteDriver(path, { timeout }).connect();
  await connection.execute(
    'create table if not exists item (id integer primary key, name text unique, size integer not null check (size > 0), of integer references item (id)) strict',
    [],
  );
  return connection;
}

const insert = 'insert into item (id, name, size, of) values (?1, ?2, ?3, ?4)';
const names = async (connection: Connection) =>
  (await connection.execute('select name from item order by id', [])).rows.flat();

describe('a statement', () => {
  it('gives its rows, every integer exact, and how many it changed', async () => {
    const connection = await connected();
    expect(
      await connection.execute(`${insert}, (?5, ?6, ?3, ?4)`, [
        1n,
        'a',
        2n ** 63n - 1n,
        null,
        2n,
        null,
      ]),
    ).toEqual({ rows: [], changed: 2 });
    expect(await connection.execute('update item set of = 1 returning id, size, name', [])).toEqual(
      {
        rows: [
          [1n, 2n ** 63n - 1n, 'a'],
          [2n, 2n ** 63n - 1n, null],
        ],
        changed: 2,
      },
    );
    expect(await connection.execute('select 1.5, 3.0', [])).toEqual({
      rows: [[1.5, 3]],
      changed: 1,
    });
  });

  it.each([
    { constraint: 'unique', name: 'item.id', row: [1n, 'b', 1n, null] },
    { constraint: 'unique', name: 'item.name', row: [2n, 'a', 1n, null] },
    { constraint: 'notNull', name: 'item.size', row: [2n, 'b', null, null] },
    { constraint: 'check', name: 'size > 0', row: [2n, 'b', 0n, null] },
    { constraint: 'foreignKey', name: '', row: [2n, 'b', 1n, 9n] },
  ])('names the $constraint constraint it breaks', async ({ constraint, name, row }) => {
    const connection = await connected();
    await connection.execute(insert, [1n, 'a', 1n, null]);
    await expect(connection.execute(insert, row)).rejects.toEqual(
      failing({ kind: 'constraint', constraint, name }),
    );
  });

  it('it cannot read is invalid', async () => {
    const connection = await connected();
    await expect(connection.execute('selec 1', [])).rejects.toEqual(
      failing({ kind: 'invalid', message: expect.stringContaining('syntax error') }),
    );
  });
});

describe('a transaction', () => {
  it('keeps nothing unless committed, by whatever end', async () => {
    const path = databasePath();
    const [first, second, third] = [
      await connected(path),
      await connected(path),
      await connected(path),
    ];
    await first.begin();
    await first.execute(insert, [1n, 'a', 1n, null]);
    await first.rollback();
    await second.begin();
    await second.execute(insert, [2n, 'b', 1n, null]);
    await second.release();
    await third.begin();
    await third.execute(insert, [3n, 'c', 1n, null]);
    await third.commit();
    expect(await names(first)).toEqual(['c']);
  });

  it('waits for its turn in its process, and for another process only so long', async () => {
    const path = databasePath();
    await connected(path);
    const driver = sqliteDriver(path, { timeout: 20 });
    const [first, second, gone, last] = await Promise.all(
      Array.from({ length: 4 }, () => driver.connect()),
    );
    await first?.begin();
    const order: string[] = [];
    const waiting = [second, gone, last].map(async (connection, at) => {
      await connection?.begin().then(
        () => order.push(`${at} began`),
        () => order.push(`${at} was let go of`),
      );
      await connection?.release();
    });
    // The one in the middle goes while it waits: it hands its turn on.
    await gone?.release();
    // As another process, which knows no turn of theirs.
    const other = await sqliteDriver(path, { timeout: 20 }).connect();
    await expect(other.begin()).rejects.toEqual(failing({ kind: 'busy' }));
    expect(order).toEqual([]);
    await first?.commit();
    await Promise.all(waiting);
    expect(order).toEqual(['0 began', '1 was let go of', '2 began']);
  });

  it('is rolled back as its driver closes', async () => {
    const path = databasePath();
    await connected(path);
    const driver = sqliteDriver(path);
    const connection = await driver.connect();
    await connection.begin();
    await connection.execute(insert, [1n, 'a', 1n, null]);
    await driver.close();
    expect(await names(await connected(path))).toEqual([]);
  });
});

describe('a file', () => {
  it('that can not be opened is unavailable', async () => {
    const path = join(databasePath(), 'not-a-directory', 'x.db');
    await expect(sqliteDriver(path).connect()).rejects.toEqual(
      failing({ kind: 'unavailable', message: expect.any(String) }),
    );
  });

  it('is needed: a database in memory has one connection', () => {
    expect(() => sqliteDriver(':memory:')).toThrow('needs a file');
  });
});
