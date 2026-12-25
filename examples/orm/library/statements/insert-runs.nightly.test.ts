/** Inserts run on a real Postgres. */

import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testInserts } from './insert-runs.test-kit.ts';

const server = await postgresServer();

testInserts('Postgres', server.newDriver);
