/** Transactions of live code on a real Postgres. */

import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testLiveTransactions } from './live-transactions.test-kit.ts';

const server = await postgresServer();

testLiveTransactions({
  name: 'Postgres',
  drivers: server.newDrivers,
  impatient: [`set local lock_timeout = '20ms'`],
});
