/** Transactions of live code on a SQLite file. */

import { newDrivers } from '../host/sqlite/files.test-kit.ts';
import { testLiveTransactions } from './live-transactions.test-kit.ts';

testLiveTransactions({
  name: 'SQLite',
  drivers: () => Promise.resolve(newDrivers({ timeout: 20 })),
  impatient: [],
});
