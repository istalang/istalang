/**
 * A difference crosses as JSON as its left side, and reading one refuses a value of its right side
 * (proposal 21, Rule 6): a field `code: Int - 0` read from JSON refuses `0`. A difference over a
 * type parameter crosses by the codec of the type each instantiation makes it, so a type has one
 * codec however it is reached (§8.2).
 */

import { describe, expect, it } from 'vitest';
import { encodeDefinition } from '../../../../definition/definition.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { checkedAfterStd, heldDeclaration, mainDefinition } from '../../../compile.test-kit.ts';
import { diagnose, mainOf } from '../../../compile.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { Program } from '../../../program/program.ts';
import { lower } from '../../lower.ts';
import { StdLowering } from '../../tables/std-lowering.ts';

/**
 * The outcome of reading `text` as an `S` whose field `code` is of `type`, written back as JSON,
 * or the error reading it gave.
 */
async function parsed(text: string, type = 'Int - 0') {
  const main = [
    "import * as json from 'json'",
    `struct S { code: ${type} }`,
    'live async fn main() -> String:',
    `  match json.parse<S>(${JSON.stringify(text)}):`,
    '    case Ok(s): json.stringify(s)',
    '    case Err(e): e.message',
  ].join('\n');
  return await startToEnd(testRuntime(), encodeDefinition(mainDefinition(main)));
}

/** A reading's error, naming the field and what it expected. */
const refusal = /^\$\.code.*: expected /u;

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

  it.for([
    ['(Int, Int) - (0, 0)', '[0,0]'],
    ['(Int, Int) - (0, Int)', '[0,7]'],
    ['(Bool, Bool) - (true, true)', '[true,true]'],
    ['Array<(Int, Int) - (0, 0)>', '[[1,2],[0,0]]'],
    ['((Int, Int) - (0, 0))?', '[0,0]'],
    ['(Int - 0, Int) - (1, 1)', '[1,1]'],
    ['(Int, Int) - ((0, 0) | (1, Int))', '[1,5]'],
  ])('refuses a value a tuple on its right side holds: %s reading %s', async ([type, json]) => {
    const read = await parsed(`{"code":${json}}`, type);
    expect(read).toMatchObject({ kind: 'finished' });
    expect(JSON.parse((read as { outcome: string }).outcome)).toMatch(refusal);
  });

  it.for([
    ['(Int, Int) - (0, 0)', '[0,1]'],
    ['(Int, Int) - ((0, 0) | (1, Int))', '[2,0]'],
    ['((Int, Int) - (0, 0))?', '[1,0]'],
  ])('reads a value no tuple on its right side holds: %s reading %s', async ([type, json]) => {
    const text = `{"code":${json}}`;
    expect(await parsed(text, type)).toEqual({ kind: 'finished', outcome: JSON.stringify(text) });
  });

  it("refuses what its left side's codec refuses", async () => {
    expect(await parsed('{"code":"x"}')).toEqual({
      kind: 'finished',
      outcome: JSON.stringify('$.code: expected an integer, found a string'),
    });
  });
});

/** The entry of `program`'s `main`; throws when it doesn't compile. */
function entryOf(program: Program) {
  const reported = [...diagnose(program).values()].flatMap(({ diagnostics }) => diagnostics);
  const entry = mainOf(program, idOf('main'));
  if (reported.length > 0 || entry === undefined) {
    const messages = reported.map(({ code, message }) => `${code} ${message}`);
    throw new Error(`main doesn't compile: ${messages.join('; ')}`);
  }
  return entry;
}

/** Writes `Int` as `T - None` at `T = Int` and at `T = Int?`, beside `Int` written as itself. */
const writingGeneric = [
  "import * as json from 'json'",
  "import Encodable from 'json'",
  'fn written<T is Encodable>(x: T?) -> String:',
  '  match x:',
  '    case None: "none"',
  '    case v: json.stringify(v)',
  heldDeclaration,
  'live async fn main() -> String:',
  '  const absent = held<Int?>(none)',
  '  [written(5), written<Int?>(6), written(absent), json.stringify(7)].join(" ")',
].join('\n');

/**
 * Writes an `Int?`, which the json module's codec of `T?` writes as `T - None` at `T = Int`: the
 * only way this program writes an `Int`.
 */
const writingOptional = [
  "import * as json from 'json'",
  heldDeclaration,
  'live async fn main() -> String:',
  '  const present = held<Int?>(8)',
  '  json.stringify(present)',
].join('\n');

/**
 * `main` lowered, after checking it compiles, over a std lowering of its own: no std instance
 * another program lowered first is taken over.
 */
function lowered(main: string) {
  const program = stdProgramOf({ main });
  return lower(checkedAfterStd(program), entryOf(program), { std: new StdLowering() });
}

describe('a difference over a type parameter crossing as JSON', () => {
  it.for([
    { main: writingGeneric, outcome: '5 6 none 7' },
    { main: writingOptional, outcome: '8' },
  ])(
    'crosses by the codec of the type an instantiation reduces it to: $outcome',
    async ({ main, outcome }) => {
      expect(await startToEnd(testRuntime(), encodeDefinition(lowered(main)))).toEqual({
        kind: 'finished',
        outcome: JSON.stringify(outcome),
      });
    },
  );

  it('leaves a type with a codec of its own no derived one', () => {
    const names = lowered(writingOptional).functions.map(({ name }) => name);
    expect(names).not.toContain('json._toJson<Int>');
  });
});
