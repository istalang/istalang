/** Writes from ista code interrupted at every step, on a real Postgres. */

import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testEveryStep } from './every-step.test-kit.ts';

const server = await postgresServer();

testEveryStep({ name: 'Postgres', drivers: server.newDrivers });
