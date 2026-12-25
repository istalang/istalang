/** Writes from ista code on a real Postgres. */

import { whenTestDone } from '../../../../test/teardowns.ts';
import { postgresDriver } from '../host/postgres/driver.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testWrites } from './once.test-kit.ts';

const server = await postgresServer();

testWrites({
  name: 'Postgres',
  uniqueEmail: 'user_email_key',
  outage: 'a server stopped',
  made: async () => {
    const driver = postgresDriver(await server.newDatabase());
    whenTestDone(() => driver.close());
    return {
      driver,
      breakDown: async () => {
        await server.stop();
        return server.start;
      },
    };
  },
});
