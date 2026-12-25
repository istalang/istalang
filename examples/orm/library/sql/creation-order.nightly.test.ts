/** Tables referring to each other created on a real Postgres, every reference held. */

import { expect, it } from 'vitest';
import { testRuntime } from '../../../../src/runtime/runtime.test-kit.ts';
import { databaseExterns } from '../host/database.ts';
import { postgresDriver } from '../host/postgres/driver.ts';
import { postgresServer } from '../host/postgres/server.test-kit.ts';
import { gives } from '../library.test-kit.ts';
import { program } from './creation-order.test-kit.ts';

it('takes the tables as createTables orders their statements, no reference lost', async () => {
  const driver = postgresDriver(await (await postgresServer()).newDatabase());
  const externs = databaseExterns({ main: driver });
  expect(await gives(testRuntime({ externs }), program, 'created')).toMatchObject({ _type: 'Ok' });
  const connection = await driver.connect();
  const { rows } = await connection.execute(
    "select conname::text from pg_constraint where contype = 'f' order by 1",
    [],
  );
  expect(rows.flat()).toEqual(['node_parent_fkey', 'person_boss_fkey', 'team_owner_id_fkey']);
  await driver.close();
});
