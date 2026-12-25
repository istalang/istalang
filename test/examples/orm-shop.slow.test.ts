/** The shop as a user runs it: the built `ista run`, told of its database by `DATABASE_URL` alone, its tables made before. */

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
import { loadedSideRunner } from '../../src/cli/compile-entry.ts';
import { compileProgram } from '../../src/compiler/compile.ts';
import { projectModuleId } from '../../src/compiler/program/module-ids.ts';
import { encodeDefinition } from '../../src/definition/definition.ts';
import { unreachable } from '../../src/foundation/structures/unreachable.ts';
import { loadProjectAfter } from '../../src/project/project.ts';
import { startToEnd, testRuntime } from '../../src/runtime/runtime.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';

const shop = fileURLToPath(new URL('../../examples/orm/shop', import.meta.url));

/** The statements that make the shop's tables, and the library's own, on SQLite. */
const tables = await (async (): Promise<readonly string[]> => {
  const id = projectModuleId('tables');
  const text = `
from '/lib/orm/running/done' import librarySchema
from '/lib/orm/sql/creation' import createTables
from '/lib/orm/sql/dialects' import Dialect
from './schema' import schema
live async fn tables() -> Array<String>:
  [...createTables(librarySchema, Dialect.SQLite), ...createTables(schema, Dialect.SQLite)]
`;
  const { program } = loadProjectAfter(undefined, shop, [], {
    buffers: [{ id, label: 'tables.ista', read: () => text }],
    sideRunner: await loadedSideRunner(),
  });
  const compiled = compileProgram(program, id, { starts: ['tables'] });
  const definition =
    compiled.kind === 'compiled' ? compiled.definition : unreachable('It compiles.');
  const [start] = definition.starts;
  const ended = await startToEnd(testRuntime(), encodeDefinition(definition), {
    function: start?.key ?? '',
  });
  return ended.kind === 'finished'
    ? (JSON.parse(ended.outcome) as readonly string[])
    : unreachable(`It ended ${ended.kind}.`);
})();

/** The environment telling a program where its database is. */
const databaseAt = (address: string) => Object.fromEntries([['DATABASE_URL', address]]);

describe('the shop', { timeout: longTestTimeout }, () => {
  let path: string;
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

  beforeEach(async () => {
    path = databasePath();
    const connection = await sqliteDriver(path).connect();
    for (const statement of tables) {
      // biome-ignore lint/performance/noAwaitInLoops: a table's index comes after it.
      await connection.execute(statement, []);
    }
    await connection.release();
  });

  it('sells once, however often it is run on what it saved', async () => {
    const store = join(path, '..', 'saved');
    const run = () => istaProcessWith(databaseAt(`sqlite:${path}`), shop, 'run', '--store', store);
    const first = run();
    expect(first).toMatchObject({ code: 0, out: receipt });
    expect(run()).toMatchObject({ code: 0, out: receipt });
    expect(await theOrder()).toEqual(written);
  });

  it('killed while it waits for the payment, sells once as it is run again', async () => {
    const store = join(path, '..', 'saved');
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
    const next = istaProcessWith(databaseAt(`sqlite:${path}`), shop, 'run', '--store', store);
    expect(next).toMatchObject({ code: 0, out: receipt });
    expect(await theOrder()).toEqual(written);
  });

  it('says what it needs, told of no database', () => {
    const run = istaProcessWith(databaseAt(''), shop, 'run');
    expect(run.code).not.toBe(0);
    expect(run.err).toContain('DATABASE_URL says where the database is');
  });
});
