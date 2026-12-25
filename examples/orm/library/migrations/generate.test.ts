/** What `migrate -- generate` writes: text that compiles, that `ista fmt` leaves alone, and that gives the schema back. */

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { formatText } from '../../../../src/formatter/format.ts';
import { sqliteDriver } from '../host/sqlite/driver.ts';
import { databasePath, gives, programOf, runtimeOver } from '../library.test-kit.ts';
import { testGenerated, written } from './generate.test-kit.ts';
import { tableNumbers } from './random-tables.test-kit.ts';

const cases = 25;

/** The migration a file's `text` declares, as a function of one program that holds many. */
const asFunction = (text: string, name: string) =>
  [
    `fn ${name}() -> Migration:`,
    ...text
      .slice(text.indexOf('const migration'))
      .trimEnd()
      .split('\n')
      .map((line) => `  ${line}`),
    '  migration',
  ].join('\n');

it('writes migrations that compile, laid out, and give the tables of the schema', async () => {
  const driver = sqliteDriver(databasePath());
  const samples = fc.sample(tableNumbers, cases);
  const all = await Promise.all(samples.map((numbers) => written(driver, numbers)));
  const laidOut = all.map(({ sources }) => sources.map((text) => formatText(text) ?? ''));
  expect(laidOut.flat().map(formatText)).toEqual(laidOut.flat());
  const replayed = programOf(
    [
      "from './migrations/differences' import differences",
      "from './migrations/operations' import Migration, Op",
      "from './migrations/plan' import stateAfter",
      "from './migrations/state' import State",
      "from './schema/shapes' import ColumnInfo, ColumnType, IndexInfo, Reference, TableColumn, TableShape",
      ...laidOut.flatMap((sources, at) =>
        sources.map((text, place) => asFunction(text, `_case${at}of${place}`)),
      ),
      'live async fn agrees(wants: Array<State>) -> Result<Array<Bool>, String>:',
      '  Ok([',
      ...laidOut.map(
        (_, at) =>
          `    differences(stateAfter([_case${at}of0(), _case${at}of1()])?, wants[${at}]).length() == 0`,
      ),
      '  ])',
    ].join('\n'),
  );
  const wants = all.map(({ pair }) => pair.wants);
  expect(await gives(runtimeOver(driver), replayed, 'agrees', { arguments: [wants] })).toEqual({
    _type: 'Ok',
    value: wants.map(() => true),
  });
});

testGenerated('SQLite', () => sqliteDriver(databasePath()));
