/** Inserts run on a SQLite file. */

import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { testInserts } from './insert-runs.test-kit.ts';

testInserts('SQLite', () => sqliteDriver(databasePath()));
