/** The SQLite driver on real files: what every driver promises, how two writers of a process take turns, and its files. */

import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { databasePath } from '../../library.test-kit.ts';
import { failing, testDriver } from '../driver.test-kit.ts';
import { sqliteDriver } from './driver.ts';
import { newDrivers } from './files.test-kit.ts';

testDriver({
  name: 'SQLite',
  database: () => Promise.resolve(newDrivers()),
  int: 'integer',
  mark: (position) => `?${position}`,
  constraints: {
    key: 'item.id',
    unique: 'item.name',
    notNull: 'item.size',
    check: 'size > 0',
    foreignKey: '',
  },
});

it('gives a float as a number, a whole one too', async () => {
  const connection = await sqliteDriver(databasePath()).connect();
  expect((await connection.execute('select 1.5, 3.0', [])).rows).toEqual([[1.5, 3]]);
});

describe('a transaction', () => {
  it('waits for its turn in its process, and for another process only so long', async () => {
    const path = databasePath();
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
});

it.each([0, 1, 2, 3, 4, 5])(
  'hands its turn on, let go of %i microtasks after it was to begin',
  async (microtasks) => {
    const driver = newDrivers()();
    const [first, second] = await Promise.all([driver.connect(), driver.connect()]);
    const beginning = first.begin().catch(() => undefined);
    for (let passed = 0; passed < microtasks; passed += 1) {
      // biome-ignore lint/performance/noAwaitInLoops: each is one turn of the microtask queue.
      await Promise.resolve();
    }
    await first.release();
    await beginning;
    await second.begin();
    await second.commit();
  },
);

it('waits for another process without stopping its own', async () => {
  const path = databasePath();
  const [mine, other] = await Promise.all([
    sqliteDriver(path).connect(),
    sqliteDriver(path).connect(),
  ]);
  await other.begin();
  let began = false;
  const beginning = mine.begin().then(() => {
    began = true;
  });
  // The event loop turns while it waits, or the other could never commit.
  await delay(50);
  expect(began).toBe(false);
  await other.commit();
  await beginning;
  await mine.commit();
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
