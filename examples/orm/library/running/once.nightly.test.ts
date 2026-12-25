/** Writes from ista code on a real Postgres. */

import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testWrites } from './once.test-kit.ts';

const server = await postgresServer();

testWrites({
  name: 'Postgres',
  uniqueEmail: 'user_email_key',
  outage: 'a server stopped',
  made: async () => ({
    driver: await server.newDriver(),
    breakDown: async () => {
      await server.stop();
      return server.start;
    },
  }),
});
