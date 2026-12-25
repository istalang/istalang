/**
 * The shop's `migrate` program as its user runs it, `ista run migrate -- …`: processes of their own, on a SQLite file or
 * with no database, how each exits, and the files it writes in the shop's folder, copied.
 */

import { execFile } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sqliteDriver } from '../../examples/orm/library/host/sqlite/driver.ts';
import { databasePath } from '../../examples/orm/library/library.test-kit.ts';
import { distRoot } from '../built-modules.test-kit.ts';
import { whenTestDone } from '../teardowns.ts';
import { longTestTimeout } from '../timeouts.ts';

const shop = fileURLToPath(new URL('../../examples/orm/shop/', import.meta.url));

/** A copy of the shop, beside the library it links, removed when the test is done. */
function shopCopy(): string {
  const beside = mkdtempSync(join(tmpdir(), 'orm-shop-'));
  whenTestDone(() => rmSync(beside, { recursive: true, force: true }));
  symlinkSync(join(shop, '../library'), join(beside, 'library'));
  const folder = join(beside, 'shop');
  cpSync(shop, folder, { recursive: true });
  return folder;
}

/** How `ista run migrate -- <args>` ends in the shop's folder, its database at `address`, if any. */
const migrate = (address: string | undefined, ...args: readonly string[]) =>
  ista(shop, address, 'run', 'migrate', '--', ...args);

/** How `ista <args>` ends in `folder`, the database its programs are given at `address`, if any. */
function ista(folder: string, address: string | undefined, ...args: readonly string[]) {
  const main = fileURLToPath(new URL('cli/main.js', distRoot()));
  const env = Object.fromEntries(address === undefined ? [] : [['DATABASE_URL', address]]);
  return new Promise<{ readonly code: unknown; readonly out: string; readonly err: string }>(
    (resolve) => {
      execFile(execPath, [main, ...args], { cwd: folder, env }, (error, out, err) =>
        resolve({ code: error === null ? 0 : error.code, out, err }),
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

  it('writes the shop’s migrations as they stand, from an empty list and no database', async () => {
    const folder = shopCopy();
    const all = join(folder, 'migrations/all.ista');
    const first = join(folder, 'migrations/m0001_initial.ista');
    const written = [all, first].map((path) => readFileSync(path, 'utf8'));
    rmSync(first);
    writeFileSync(
      all,
      "from '/lib/orm/migrations/operations' import Migration\n\nconst migrations: Array<Migration> = []\n",
    );
    const generate = (...args: readonly string[]) =>
      ista(folder, undefined, 'run', 'migrate', '--', 'generate', ...args);
    expect((await generate('--check')).code).toBe(1);
    expect(await generate()).toMatchObject({ code: 0, err: '' });
    expect([all, first].map((path) => readFileSync(path, 'utf8'))).toEqual(written);
    expect(await generate('--check')).toMatchObject({ code: 0, err: '' });
    expect(await ista(folder, undefined, 'fmt', '--check')).toEqual({ code: 0, out: '', err: '' });
  });

  it('writes a migration for a column added, which check then finds applied', async () => {
    const folder = shopCopy();
    const schema = join(folder, 'schema.ista');
    writeFileSync(
      schema,
      readFileSync(schema, 'utf8').replace(
        '  email: String\n',
        '  email: String\n\n  nick: String?\n',
      ),
    );
    const address = `sqlite:${databasePath()}`;
    const run = (...args: readonly string[]) =>
      ista(folder, address, 'run', 'migrate', '--', ...args);
    const { out } = await run('generate');
    expect(out).toBe('Wrote migrations/m0002_add_customers_nick.ista: add customers nick.\n');
    expect((await run('apply')).out).toContain('Applied 0002_add_customers_nick.');
    expect(await run('check')).toEqual({
      code: 0,
      out: 'The database is what the migrations it was given say.\n',
      err: '',
    });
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
