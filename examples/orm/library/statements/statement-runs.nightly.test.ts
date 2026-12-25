/** Joins, groups, nested rows, updates and deletes run on a real Postgres. */

import { whenFileDone } from '../../../../test/teardowns.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { testStatements } from './statement-runs.test-kit.ts';

const server = await postgresServer();

testStatements('Postgres', () => server.newDriver({ when: whenFileDone }));
