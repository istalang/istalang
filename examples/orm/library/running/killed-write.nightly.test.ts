/** Writes whose process is killed, on a real Postgres. */

import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testKilledWrites } from './killed-write.test-kit.ts';

const server = await postgresServer();

testKilledWrites('Postgres', server.newDatabase);
