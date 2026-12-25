/** What a column of a real Postgres keeps, and the times it doesn't. */

import { expect, it } from 'vitest';
import { testRuntime } from '../../../../src/runtime/runtime.test-kit.ts';
import { databaseExterns } from '../host/database.ts';
import { postgresDriver } from '../host/postgres/driver.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { gives } from '../library.test-kit.ts';
import { plain, program, testValues } from './values.test-kit.ts';

const server = await postgresServer();

/** The first midnight of Postgres's calendar, 4714-11-24 BC. */
const firstMidnight = Date.UTC(-4713, 10, 24);

testValues({
  name: 'Postgres',
  made: async () => postgresDriver(await server.newDatabase()),
  earliest: firstMidnight,
});

it('refuses a time before its calendar begins', async () => {
  const driver = postgresDriver(await server.newDatabase());
  const test = testRuntime({ externs: databaseExterns({ main: driver }) });
  await gives(test, program, 'create');
  const row = { ...plain, at: new Date(firstMidnight - 1).toISOString() };
  expect(await gives(test, program, 'kept', { arguments: [row] })).toMatchObject({
    _type: 'Err',
    error: { _type: 'Invalid', message: 'timestamp out of range' },
  });
  await driver.close();
});
