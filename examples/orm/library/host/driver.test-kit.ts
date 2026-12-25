/**
 * What every driver promises (driver.ts, failures.ts), on a real database: what a statement gives, how it fails, and that
 * a transaction leaves nothing it didn't commit. What is one database's own is tested beside its driver.
 */

import { describe, expect, it } from 'vitest';
import type { Cell, Connection, Driver } from './driver.ts';

/** What differs between the databases, for the tests. */
export interface TestedDriver {
  readonly name: string;
  /** Gives drivers of one new database, each closed with the test. */
  readonly database: () => Promise<() => Driver>;
  /** What it calls a whole number of 64 bits. */
  readonly int: string;
  /** A parameter's mark. */
  readonly mark: (position: number) => string;
  /** How its errors name the constraints of the table `item`. */
  readonly constraints: Readonly<
    Record<'key' | 'unique' | 'notNull' | 'check' | 'foreignKey', string>
  >;
}

/** The failure a promise is rejected with. */
export const failing = (failure: object) => expect.objectContaining({ failure });

/** A row of `item`, its size 1 and referring to none. */
export const item = (id: bigint, name: string): readonly Cell[] => [id, name, 1n, null];

/** The statements over the table `item` a driver's tests use, as a database writes them. */
export function itemsOf({ int, mark }: Pick<TestedDriver, 'int' | 'mark'>) {
  const marks = [1, 2, 3, 4].map(mark).join(', ');
  return {
    create: `create table if not exists item (id ${int} primary key, name text unique, size ${int} not null check (size > 0), of ${int} references item (id))`,
    insert: `insert into item (id, name, size, of) values (${marks})`,
  };
}

/** The names stored, read by a connection of its own. */
export async function namesIn(driver: Driver): Promise<readonly Cell[]> {
  const connection = await driver.connect();
  const { rows } = await connection.execute('select name from item order by id', []);
  await connection.release();
  return rows.flat();
}

/** Declares the tests of a driver. */
export function testDriver(tested: TestedDriver): void {
  const { name, database, mark, constraints } = tested;
  const { create, insert } = itemsOf(tested);
  /** Drivers of a new database holding `item`, and a connection to it. */
  const connected = async (): Promise<{ another: () => Driver; connection: Connection }> => {
    const another = await database();
    const connection = await another().connect();
    await connection.execute(create, []);
    return { another, connection };
  };

  describe(`a statement on ${name}`, () => {
    it('gives its rows, every integer exact, and how many it changed', async () => {
      const { connection } = await connected();
      const most = 2n ** 63n - 1n;
      const second = [5, 6, 3, 4].map(mark).join(', ');
      expect(
        await connection.execute(`${insert}, (${second})`, [1n, 'a', most, null, 2n, null]),
      ).toEqual({ rows: [], changed: 2 });
      expect(
        await connection.execute('update item set of = 1 returning id, size, name', []),
      ).toEqual({
        rows: [
          [1n, most, 'a'],
          [2n, most, null],
        ],
        changed: 2,
      });
    });

    it.each([
      { constraint: 'unique', of: constraints.key, row: [1n, 'b', 1n, null] },
      { constraint: 'unique', of: constraints.unique, row: [2n, 'a', 1n, null] },
      { constraint: 'notNull', of: constraints.notNull, row: [2n, 'b', null, null] },
      { constraint: 'check', of: constraints.check, row: [2n, 'b', 0n, null] },
      { constraint: 'foreignKey', of: constraints.foreignKey, row: [2n, 'b', 1n, 9n] },
    ])('names the $constraint constraint it breaks, "$of"', async ({ constraint, of, row }) => {
      const { connection } = await connected();
      await connection.execute(insert, item(1n, 'a'));
      await expect(connection.execute(insert, row)).rejects.toEqual(
        failing({ kind: 'constraint', constraint, name: of }),
      );
    });

    it('refuses a text holding two, running neither, and takes one a comment ends', async () => {
      const { connection } = await connected();
      await expect(connection.execute('delete from item; select 1', [])).rejects.toMatchObject({
        failure: { kind: 'invalid' },
      });
      // A statement between two comments is not the inside of one.
      await expect(
        connection.execute('select 1; /* a */ delete from item /* b */', []),
      ).rejects.toMatchObject({ failure: { kind: 'invalid' } });
      const { rows } = await connection.execute('select 1; -- the end', []);
      expect(rows).toEqual([[1n]]);
    });

    it('it cannot read is invalid', async () => {
      const { connection } = await connected();
      await expect(connection.execute('selec 1', [])).rejects.toEqual(
        failing({ kind: 'invalid', message: expect.stringContaining('syntax error') }),
      );
    });
  });

  describe(`a transaction on ${name}`, () => {
    it('keeps nothing unless committed', async () => {
      const { another, connection: dropped } = await connected();
      const driver = another();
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

    it('is rolled back as its driver closes, once or twice', async () => {
      const { another } = await connected();
      const driver = another();
      const connection = await driver.connect();
      await connection.begin();
      await connection.execute(insert, item(1n, 'a'));
      await driver.close();
      await driver.close();
      expect(await namesIn(another())).toEqual([]);
    });
  });

  describe(`a connection to ${name}`, () => {
    it('let go of, once or twice, begins nothing more', async () => {
      const { connection } = await connected();
      await connection.release();
      await connection.release();
      await expect(connection.begin()).rejects.toEqual(
        failing({ kind: 'unavailable', message: 'The connection was let go of.' }),
      );
    });

    it('is given back as it came, whatever its caller ran', async () => {
      const { another } = await connected();
      const driver = another();
      const changed = await driver.connect();
      await changed.execute('begin', []);
      await changed.execute(insert, item(1n, 'a'));
      await changed.release();
      expect(await namesIn(driver)).toEqual([]);
    });
  });
}
