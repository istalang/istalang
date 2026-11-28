/** A persisted decoder calls the same declaration-order fields entry as a source constructor. */
import { expect, it } from 'vitest';
import { readDefinition } from '../../../../definition/definition.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';

const lib = `import JsonSkip from '/std/json'
struct NoDefault { n: Int }
struct Data<T>:
  z: T
  copy: T = z
  tries: Int? = 3
  memo: NoDefault = NoDefault{7} @JsonSkip
enum Choice<T>:
  Pick(z: T, copy: T = z, tries: Int? = 3)
  Many(z: T, copy: T = z, ...tail: Array<T>)
struct Guard { a: Int = panic("early default"), z: Int }`;

it.each([
  [
    'missing and skipped initializers',
    'Data<Int>',
    '{"z":9,"memo":false}',
    '== Ok(Data<Int>{z: 9})',
  ],
  [
    'explicit null and overrides',
    'Data<Int>',
    '{"z":1,"copy":2,"tries":null}',
    '== Ok(Data<Int>{z: 1, copy: 2, tries: none})',
  ],
  ['variant defaults', 'Choice<Int>', '{"_type":"Pick","z":9}', '== Ok(Choice.Pick(9))'],
  [
    'variant with a supplied rest array',
    'Choice<Int>',
    '{"_type":"Many","z":1,"tail":[2,3]}',
    '== Ok(Choice.Many(1,1,2,3))',
  ],
  ['variant missing its rest array', 'Choice<Int>', '{"_type":"Many","z":1}', 'is Err(_)'],
  ['input error before a default', 'Guard', '{"z":false}', 'is Err(_)'],
  [
    'concrete layout of a difference argument',
    'Data<Int - 0>',
    '{"z":2}',
    '== Ok(Data<Int - 0>{z: 2})',
  ],
])('reads %s from a persisted Definition', async (_name, type, json, check) => {
  const main = `import * as json from '/std/json'
import Data, Choice, Guard from '/pkg/lib'
live async fn main() -> Bool:
  json.parse<${type}>(${JSON.stringify(json)}) ${check}`;
  const program = readDefinition(compiledEncoded(main, { lib }).bytes);
  expect(await startToEnd(testRuntime(), program)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('reads a missing field through the nullable representation of a difference type', async () => {
  const main = `import * as json from '/std/json'
struct Item { n: (Int | None) - 0 }
live async fn main() -> Bool:
  match json.parse<Item>("{}"):
    case Ok(value): value.n == none
    case Err(_): false`;
  const program = readDefinition(compiledEncoded(main).bytes);
  expect(await startToEnd(testRuntime(), program)).toEqual({ kind: 'finished', outcome: 'true' });
});
