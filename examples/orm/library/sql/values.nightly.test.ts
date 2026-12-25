/** What a column of a real Postgres keeps, and the times it doesn't. */

import { expect, it } from 'vitest';
import { whenFileDone } from '../../../../test/teardowns.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { gives, runtimeOver } from '../library.test-kit.ts';
import { plain, program, testValues } from './values.test-kit.ts';

const server = await postgresServer();

/** The first midnight of Postgres's calendar, 4714-11-24 BC. */
const firstMidnight = Date.UTC(-4713, 10, 24);

testValues({
  name: 'Postgres',
  made: () => server.newDriver({ when: whenFileDone }),
  earliest: firstMidnight,
});

it('refuses a time before its calendar begins', async () => {
  const test = runtimeOver(await server.newDriver());
  await gives(test, program, 'create');
  const row = { ...plain, at: new Date(firstMidnight - 1).toISOString() };
  expect(await gives(test, program, 'kept', { arguments: [row] })).toMatchObject({
    _type: 'Err',
    error: { _type: 'Invalid', message: 'timestamp out of range' },
  });
});
