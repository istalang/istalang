/** Inserts run on a real Postgres. */

import { postgresDriver } from '../host/postgres/driver.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testInserts } from './insert-runs.test-kit.ts';

const server = await postgresServer();

testInserts('Postgres', async () => postgresDriver(await server.newDatabase()));
