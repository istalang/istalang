/**
 * A difference crosses as JSON as its left side, and reading one refuses a value of its right side
 * (proposal 21, Rule 6): a field `code: Int - 0` read from JSON refuses `0`.
 */

import { describe, expect, it } from 'vitest';
import { encodeDefinition } from '../../../../definition/definition.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { mainDefinition } from '../../../compile.test-kit.ts';

/** The outcome of reading `text` as an `S`, written back as JSON, or the error reading it gave. */
async function parsed(text: string) {
  const main = [
    "import * as json from 'json'",
    'struct S { code: Int - 0 }',
    'live async fn main() -> String:',
    `  match json.parse<S>(${JSON.stringify(text)}):`,
    '    case Ok(s): json.stringify(s)',
    '    case Err(e): e.message',
  ].join('\n');
  return await startToEnd(testRuntime(), encodeDefinition(mainDefinition(main)));
}

describe('a field of a difference type crossing as JSON', () => {
  it('reads and writes a value of its left side its right side lacks', async () => {
    expect(await parsed('{"code":5}')).toEqual({
      kind: 'finished',
      outcome: JSON.stringify('{"code":5}'),
    });
  });

  it('refuses a value its right side holds, naming the difference', async () => {
    expect(await parsed('{"code":0}')).toEqual({
      kind: 'finished',
      outcome: JSON.stringify('$.code: expected Int - 0, found 0'),
    });
  });

  it("refuses what its left side's codec refuses", async () => {
    expect(await parsed('{"code":"x"}')).toEqual({
      kind: 'finished',
      outcome: JSON.stringify('$.code: expected an integer, found a string'),
    });
  });
});
