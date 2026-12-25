/** What a column of a SQLite file keeps, and, in both dialects, that no value stands in a statement's text. */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { testRuntime } from '../../../../src/runtime/runtime.test-kit.ts';
import { whenFileDone } from '../../../../test/teardowns.ts';
import { databaseExterns } from '../host/database.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath, gives } from '../library.test-kit.ts';
import { firstTime, plain, program, type Row, rowsSince, testValues } from './values.test-kit.ts';

testValues({
  name: 'SQLite',
  made: () => sqliteDriver(databasePath(whenFileDone)),
  earliest: firstTime,
});

describe.each(['SQLite', 'Postgres'])("a statement's text in %s", (dialect) => {
  // It asks the database nothing but its dialect.
  const test = testRuntime({ externs: databaseExterns({ main: sqliteDriver(databasePath()) }) });
  /** The text for `row`, its marks unnumbered: equal parameters share one. */
  const textOf = async (row: Row) => {
    const given = (await gives(test, program, 'text', {
      arguments: [row, { _type: dialect }],
    })) as { value: string };
    return given.value.replace(/[?$]\d+/gu, '?');
  };

  it('is the same whatever the values', async () => {
    const text = await textOf(plain);
    await fc.assert(
      fc.asyncProperty(rowsSince(firstTime), async (row) => {
        expect(await textOf(row)).toBe(text);
      }),
    );
  });
});
