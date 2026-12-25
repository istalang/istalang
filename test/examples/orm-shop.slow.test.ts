/** The shop as a user runs it: the built `ista run`, told of its database by `DATABASE_URL` alone. */

import { spawn } from 'node:child_process';
import { once as heard } from 'node:events';
import { join } from 'node:path';
import { execPath, env as inherited } from 'node:process';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Cell } from '../../examples/orm/library/host/driver.ts';
import { sqliteDriver } from '../../examples/orm/library/host/sqlite/driver.ts';
import { databasePath } from '../../examples/orm/library/library.test-kit.ts';
import { builtCli, istaProcessWith } from '../../src/cli/cli.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';

const shop = fileURLToPath(new URL('../../examples/orm/shop', import.meta.url));

/** The environment telling a program where its database is. */
const databaseAt = (address: string) => Object.fromEntries([['DATABASE_URL', address]]);

describe('the shop', { timeout: longTestTimeout }, () => {
  let path: string;
  /** The folder it keeps its purchase in. */
  let store: string;
  /** What the database holds, by a query of its own. */
  const held = async (text: string): Promise<readonly (readonly Cell[])[]> => {
    const connection = await sqliteDriver(path).connect();
    const { rows } = await connection.execute(text, []);
    await connection.release();
    return rows;
  };
  /** The one order the demonstration writes, as its tables hold it. */
  const theOrder = async () => ({
    orders: await held(
      'select o.id, c.email, o.state from orders o join customers c on c.id = o.customer_id',
    ),
    lines: await held(
      'select p.name, l.quantity from order_lines l join products p on p.id = l.product_id order by 1',
    ),
  });
  const written = {
    orders: [[1n, 'ada@example.com', 'paid']],
    lines: [
      ['chair', 1n],
      ['lamp', 2n],
    ],
  };
  const receipt = '{"_type":"Ok","value":{"order":1,"total":"84.8"}}\n';

  /** Runs the shop's command `args` as a user does, on its database. */
  const shopRun = (...args: string[]) =>
    istaProcessWith(databaseAt(`sqlite:${path}`), shop, 'run', ...args);

  beforeEach(() => {
    path = databasePath();
    store = join(path, '..', 'saved');
    const migrated = shopRun('migrate', '--', 'apply');
    if (migrated.code !== 0) {
      throw new Error(`The shop's migrations failed:\n${migrated.err}`);
    }
  }, longTestTimeout);

  it('sells once, however often it is run on what it saved', async () => {
    expect(shopRun('--store', store)).toMatchObject({ code: 0, out: receipt });
    expect(shopRun('--store', store)).toMatchObject({ code: 0, out: receipt });
    expect(await theOrder()).toEqual(written);
  });

  it('killed while it waits for the payment, sells once as it is run again', async () => {
    const env = { ...inherited, ...databaseAt(`sqlite:${path}`) };
    const child = spawn(execPath, [builtCli(), 'run', '--store', store], {
      cwd: shop,
      env,
    });
    const exited = heard(child, 'exit');
    let said = '';
    await new Promise<void>((waits, failed) => {
      child.stderr.on('data', (text) => {
        said += String(text);
        if (said.includes('Waiting for the payment')) {
          waits();
        }
      });
      child.on('exit', () => failed(new Error(`It ended before it waited:\n${said}`)));
    });
    child.kill('SIGKILL');
    await exited;
    expect((await theOrder()).orders).toEqual([]);
    expect(shopRun('--store', store)).toMatchObject({ code: 0, out: receipt });
    expect(await theOrder()).toEqual(written);
  });

  it('stops where its tables are not there yet, keeping nothing, and sells once they are', async () => {
    path = databasePath();
    const early = shopRun('--store', store);
    expect(early).toMatchObject({ code: 1, out: '' });
    expect(early.err).toContain('lacks the migrations orm/0001_done, 0001_initial');
    expect(shopRun('migrate', '--', 'apply')).toMatchObject({ code: 0 });
    expect(shopRun('--store', store)).toMatchObject({ code: 0, out: receipt });
    expect(await theOrder()).toEqual(written);
  });

  it('says what it needs, told of no database', () => {
    const run = istaProcessWith(databaseAt(''), shop, 'run');
    expect(run.code).not.toBe(0);
    expect(run.err).toContain('DATABASE_URL says where the database is');
  });
});
