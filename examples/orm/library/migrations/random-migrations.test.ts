/** Random migrations on a SQLite file. */

import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { testRandomMigrations } from './random-migrations.test-kit.ts';

testRandomMigrations({ name: 'SQLite', made: () => sqliteDriver(databasePath()) });
