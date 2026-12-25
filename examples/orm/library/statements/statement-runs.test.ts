/** Joins, groups, nested rows, updates and deletes run on a SQLite file. */

import { whenFileDone } from '../../../../test/teardowns.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { testStatements } from './statement-runs.test-kit.ts';

testStatements('SQLite', () => sqliteDriver(databasePath(whenFileDone)));
