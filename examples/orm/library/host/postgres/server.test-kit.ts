/**
 * A real Postgres for the tests of a file (`*.nightly.test.ts`), from the `embedded-postgres` package, so an install is
 * enough. Each file starts one of its own, about a second's work, stopped once the file is done; each test takes a
 * database of its own there.
 */

import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { whenFileDone, whenTestDone } from '../../../../../test/teardowns.ts';
import type { Driver } from '../driver.ts';
import { type PostgresOptions, postgresDriver } from './driver.ts';

interface DriverOptions extends PostgresOptions {
  /** Has each driver closed once its user is done, a test by default. */
  readonly when?: (cleanup: () => unknown) => void;
}

export interface PostgresServer {
  /** The address of a new, empty database. */
  readonly newDatabase: () => Promise<string>;
  /** Gives drivers of one, each as another process has its own. */
  readonly newDrivers: (options?: DriverOptions) => Promise<() => Driver>;
  /** A driver of one. */
  readonly newDriver: (options?: DriverOptions) => Promise<Driver>;
  /** Stops it, every connection lost and its data kept; `start` has it back at the same address. */
  readonly stop: () => Promise<void>;
  readonly start: () => Promise<void>;
}

/** A server running until the test file is done. */
export async function postgresServer(): Promise<PostgresServer> {
  const port = await freePort();
  const said: string[] = [];
  const databaseDir = mkdtempSync(join(tmpdir(), 'orm-postgres-'));
  const cluster = new EmbeddedPostgres({
    databaseDir,
    port,
    // Kept when stopped, for a test to start it again.
    persistent: true,
    // Text sorts by a language here unless a column says otherwise, as on most servers.
    initdbFlags: ['--encoding=UTF8', '--locale-provider=icu', '--icu-locale=en'],
    // Its own user's sockets would stand in a directory every test's server shares.
    postgresFlags: ['-c', 'unix_socket_directories='],
    // For an install that runs no package's scripts, which would have made them.
    autoRehydrateSymlinks: true,
    onLog: (message) => said.push(String(message)),
    onError: (error) => said.push(String(error)),
  });
  await cluster.initialise();
  let made = 0;
  await cluster.start().catch(() => {
    throw new Error(`Postgres didn't start:\n${said.join('')}`);
  });
  whenFileDone(async () => {
    await cluster.stop();
    rmSync(databaseDir, { recursive: true, force: true });
  });
  const newDatabase = async () => {
    made += 1;
    const name = `test_${made}`;
    await cluster.createDatabase(name);
    return `postgres://postgres:password@localhost:${port}/${name}`;
  };
  const newDrivers: PostgresServer['newDrivers'] = async ({
    when = whenTestDone,
    ...options
  } = {}) => {
    const url = await newDatabase();
    return () => {
      const driver = postgresDriver(url, options);
      when(() => driver.close());
      return driver;
    };
  };
  return {
    newDatabase,
    newDriver: async (options) => (await newDrivers(options))(),
    newDrivers,
    stop: () => cluster.stop(),
    start: () => cluster.start(),
  };
}

/** A port nothing listens on. */
async function freePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const address = server.address();
  server.close();
  await once(server, 'close');
  if (address === null || typeof address === 'string') {
    throw new Error('A server listening on a port has one.');
  }
  return address.port;
}
