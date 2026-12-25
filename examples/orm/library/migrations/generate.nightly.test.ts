/** What `migrate -- generate` writes, applied to a real Postgres. */

import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testGenerated } from './generate.test-kit.ts';

const server = await postgresServer();

testGenerated('Postgres', () => server.newDriver());
