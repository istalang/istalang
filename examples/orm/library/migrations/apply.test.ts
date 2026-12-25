/** Migrations applied to a SQLite file. */

import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { testMigrations } from './apply.test-kit.ts';

testMigrations({
  name: 'SQLite',
  made: () => sqliteDriver(databasePath()),
  rebuilds: true,
  unreachable: () => sqliteDriver('/no/such/folder/test.db'),
});
