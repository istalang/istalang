/**
 * A body's inferred result (returns.ts): its tail, its `return`s and each `?` exit agree on it
 * (§12), whether a call guides the body or nothing does. A probe reads the type a value was
 * inferred as from the mismatch of assigning it to `Never`.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { diagnosedAt } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const helpers = [
  'fn parse(s: String) -> Result<Int, String>: if s == "": Err("empty") else: Ok(1)',
  'fn find(s: String) -> Int?: if s == "": none else: 1',
  'fn e() -> Result<Never, String>: Err("bad")',
  'fn run<T, E>(work: Fn<(), Result<T, E>>) -> Result<T, E>: work()',
  'fn runOpt<T>(work: Fn<(), T?>) -> T?: work()',
  'fn runAny<T>(work: Fn<(), T>) -> T: work()',
].join('\n');

/**
 * The type `value` is inferred as, in a function beside `helpers` and `declarations` taking
 * `s: String`, and the messages of whatever else checking reports, which a probe expects none of.
 */
function inferred(value: string, declarations = '') {
  const text = [helpers, declarations, `fn probe(s: String):\n  const y: Never = ${value}`].join(
    '\n',
  );
  const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
  const probe = diagnostics.find((each) => checkerDiagnostics.typeMismatch.argumentsOf(each));
  return {
    type: probe && checkerDiagnostics.typeMismatch.argumentsOf(probe)?.[1],
    others: diagnostics.filter((each) => each !== probe).map(({ message }) => message),
  };
}

describe('`?` exits join an inferred result', () => {
  it.each([
    ['an optional exit makes it optional', 'pass(find(s))', 'fn pass(x: Int?): x?', 'Int?'],
    ['an exit that is the whole body', 'nothing()', 'fn nothing(): none?', 'None'],
    ['under a Result guide', 'run { Ok(parse(s)? + 1) }', '', 'Result<Int, String>'],
    ['under an optional guide', 'runOpt { find(s)? + 1 }', '', 'Int?'],
  ])('%s', (_name, value, declarations, type) => {
    expect(inferred(value, declarations)).toEqual({ type, others: [] });
  });
});

describe('an exit an inferred result doesn’t admit', () => {
  it.each([
    ['an Err beside a value', 'fn f(x: Result<Int>, y: String):\n  _ = x?\n  y', 5404],
    [
      'an Err of another type',
      'fn f(x: Result<Int, String>, c: Bool):\n  if c:\n    return Result.Err(1)\n  Ok(x? + 1)',
      5405,
    ],
  ])('is reported at its `?`: %s', (_name, text, code) => {
    expect(reported(text)).toEqual({ codes: [code], spanTexts: ['x?'] });
  });
});
