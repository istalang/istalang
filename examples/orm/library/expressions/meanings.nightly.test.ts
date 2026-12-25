/** Conditions mean on a real Postgres what they mean in Ista. */

import { whenFileDone } from '../../../../test/teardowns.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testMeanings } from './meanings.test-kit.ts';

const server = await postgresServer();

testMeanings({
  name: 'Postgres',
  made: () => server.newDriver({ when: whenFileDone }),
  ordersDecimals: true,
});
