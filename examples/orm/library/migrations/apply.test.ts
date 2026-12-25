/** Migrations applied to a SQLite file. */

import { setImmediate, setTimeout } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { rebuildingOn, testMigrations } from './apply.test-kit.ts';
import { testEdgeMigrations } from './edge-migrations.test-kit.ts';

it('migrations wait for a transaction holding a SQLite file longer than its driver would', async () => {
  const path = databasePath();
  const holder = await sqliteDriver(path).connect();
  await holder.begin();
  const driver = sqliteDriver(path, { timeout: 20 });
  const applying = rebuildingOn({
    ...driver,
    // The tests' clock waits for nothing, so what lets the lock go has its turn here.
    connect: async () => {
      await setImmediate();
      return driver.connect();
    },
  });
  await setTimeout(200);
  await holder.release();
  expect(await applying).toEqual({ _type: 'Ok', value: null });
});

testMigrations({
  name: 'SQLite',
  made: () => sqliteDriver(databasePath()),
  rebuilds: true,
  unreachable: () => sqliteDriver('/no/such/folder/test.db'),
});
testEdgeMigrations({ name: 'SQLite', made: () => sqliteDriver(databasePath()), rebuilds: true });
