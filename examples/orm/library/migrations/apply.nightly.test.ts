/** Migrations applied to a real Postgres. */

import { postgresDriver } from '../host/postgres/driver.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testMigrations } from './apply.test-kit.ts';

const server = await postgresServer();

testMigrations({
  name: 'Postgres',
  made: () => server.newDriver(),
  rebuilds: false,
  // Nothing listens on the port no server may take.
  unreachable: () => postgresDriver('postgres://postgres@localhost:1/none'),
});
