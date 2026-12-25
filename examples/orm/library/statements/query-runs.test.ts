/** Queries run on a SQLite file. */

import { whenFileDone } from '../../../../test/teardowns.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { testQueries } from './query-runs.test-kit.ts';

testQueries('SQLite', () => sqliteDriver(databasePath(whenFileDone)));
