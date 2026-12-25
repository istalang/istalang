/**
 * The shop's `migrate` program as its user runs it, `ista run migrate -- …`: processes of their own, on a SQLite file or
 * with no database, and how each exits.
 */

import { execFile } from 'node:child_process';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sqliteDriver } from '../../examples/orm/library/host/sqlite/driver.ts';
import { databasePath } from '../../examples/orm/library/library.test-kit.ts';
import { distRoot } from '../built-modules.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';

const shop = fileURLToPath(new URL('../../examples/orm/shop/', import.meta.url));

/** How `ista run migrate -- <args>` ends in the shop's folder, its database at `address`, if any. */
function migrate(address: string | undefined, ...args: readonly string[]) {
  const main = fileURLToPath(new URL('cli/main.js', distRoot()));
  const env = Object.fromEntries(address === undefined ? [] : [['DATABASE_URL', address]]);
  return new Promise<{ readonly code: unknown; readonly out: string; readonly err: string }>(
    (resolve) => {
      execFile(
        execPath,
        [main, 'run', 'migrate', '--', ...args],
        { cwd: shop, env },
        (error, out, err) => resolve({ code: error === null ? 0 : error.code, out, err }),
      );
    },
  );
}

describe('ista run migrate', { timeout: longTestTimeout }, () => {
  it('applies every migration once, two at once from an empty database', async () => {
    const path = databasePath();
    const runs = await Promise.all([
      migrate(`sqlite:${path}`, 'apply'),
      migrate(`sqlite:${path}`, 'apply'),
    ]);
    expect(runs.map(({ code, err }) => ({ code, err }))).toEqual([
      { code: 0, err: '' },
      { code: 0, err: '' },
    ]);
    const told = runs
      .flatMap(({ out }) => out.split('\n'))
      .filter((line) => line.startsWith('Applied '));
    expect(told.toSorted()).toEqual(['Applied 0001_initial.', 'Applied orm/0001_done.']);
    const connection = await sqliteDriver(path).connect();
    const { rows } = await connection.execute('select count(*) from orders', []);
    await connection.release();
    expect(rows).toEqual([[0n]]);
  });

  it('prints the SQL of a migration for either database, with none to reach', async () => {
    const { code, out } = await migrate(undefined, 'sql', '0001_initial', '--dialect', 'postgres');
    expect(code).toBe(0);
    expect(out).toContain('create table "customers" (');
    expect(out).toContain('add constraint "orders_customer_id_fkey" foreign key');
  });

  it.each([
    ['a word it lacks', 'sqlite:never.db', ['aply'], 'Say what to do'],
    ['a database it can’t reach', 'sqlite:no/such/folder.db', ['apply'], "can't be reached"],
    ['no address', undefined, ['apply'], 'DATABASE_URL says where the database is'],
    [
      'an address of no kind it knows',
      'mysql://shop',
      ['apply'],
      'begins with sqlite: or postgres:',
    ],
  ])('exits with 1 for %s', async (_, address, args, why) => {
    const { code, out, err } = await migrate(address, ...args);
    expect(code).toBe(1);
    expect(out + err).toContain(why);
  });
});
