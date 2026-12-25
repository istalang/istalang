/** Queries run on a real Postgres. */

import { whenFileDone } from '../../../../test/teardowns.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testQueries } from './query-runs.test-kit.ts';

const server = await postgresServer();

testQueries('Postgres', () => server.newDriver({ when: whenFileDone }));
