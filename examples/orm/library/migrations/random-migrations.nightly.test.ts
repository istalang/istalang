/** Random migrations on a real Postgres. */

import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testRandomMigrations } from './random-migrations.test-kit.ts';

const server = await postgresServer();

testRandomMigrations({ name: 'Postgres', made: () => server.newDriver() });
