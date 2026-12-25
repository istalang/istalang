/** Conditions mean on a SQLite file what they mean in Ista. */

import { whenFileDone } from '../../../../test/teardowns.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath } from '../library.test-kit.ts';
import { testMeanings } from './meanings.test-kit.ts';

testMeanings({
  name: 'SQLite',
  made: () => sqliteDriver(databasePath(whenFileDone)),
  ordersDecimals: false,
});
