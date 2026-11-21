/**
 * A difference crosses as JSON as its left side, and reading one refuses a value of its right side
 * (proposal 21, Rule 6): a field `code: Int - 0` read from JSON refuses `0`. Until phase 3b lets a
 * program write `Int - 0`, the checker gives `S.code` that type here: replace `withDifferenceField`
 * by the written field then.
 */

import { describe, expect, it } from 'vitest';
import { encodeDefinition } from '../../../../definition/definition.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import type { Checker } from '../../../checker/check.ts';
import { differenceOf } from '../../../checker/types/algebra/index.ts';
import type { Type } from '../../../checker/types/type/index.ts';
import { intType, literalType } from '../../../checker/types/type/primitives.ts';
import { checkedAfterStd } from '../../../compile.test-kit.ts';
import { diagnose, mainOf } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import { lower } from '../../lower.ts';

/** Reads `text` as an `S`, written back as JSON, or the error reading it gave. */
const parsing = (text: string) =>
  [
    "import * as json from 'json'",
    'struct S { code: Int }',
    'live async fn main() -> String:',
    `  match json.parse<S>(${JSON.stringify(text)}):`,
    '    case Ok(s): json.stringify(s)',
    '    case Err(e): e.message',
  ].join('\n');

/** `checker`, its `S.code` of type `Int - 0`, as a program writing `code: Int - 0` would have. */
function withDifferenceField(checker: Checker): void {
  const fieldsOf = checker.fieldsOf.bind(checker);
  const nonzero = differenceOf(intType, literalType(0n), checker.typeRules);
  Object.assign(checker, {
    fieldsOf: (type: Type) =>
      type.kind === 'nominal' && type.entity.declaration.name.text === 'S'
        ? fieldsOf(type)?.map((field) => ({ ...field, type: nonzero }))
        : fieldsOf(type),
  });
}

/** The outcome of running `main`, `S.code` a difference; throws when it doesn't compile. */
async function outcomeOf(main: string) {
  const program = stdProgramOf({ main });
  const checker = checkedAfterStd(program);
  withDifferenceField(checker);
  const reported = [...diagnose(program).values()].flatMap(({ diagnostics }) => diagnostics);
  const entry = mainOf(program, idOf('main'));
  if (reported.length > 0 || entry === undefined) {
    const messages = reported.map(({ code, message }) => `${code} ${message}`);
    throw new Error(`main doesn't compile: ${messages.join('; ')}`);
  }
  return await startToEnd(testRuntime(), encodeDefinition(lower(checker, entry)));
}

describe('a field of a difference type crossing as JSON', () => {
  it('reads and writes a value of its left side its right side lacks', async () => {
    expect(await outcomeOf(parsing('{"code":5}'))).toEqual({
      kind: 'finished',
      outcome: JSON.stringify('{"code":5}'),
    });
  });

  it('refuses a value its right side holds, naming the difference', async () => {
    expect(await outcomeOf(parsing('{"code":0}'))).toEqual({
      kind: 'finished',
      outcome: JSON.stringify('$.code: expected Int - 0, found 0'),
    });
  });

  it("refuses what its left side's codec refuses", async () => {
    expect(await outcomeOf(parsing('{"code":"x"}'))).toEqual({
      kind: 'finished',
      outcome: JSON.stringify('$.code: expected an integer, found a string'),
    });
  });
});
