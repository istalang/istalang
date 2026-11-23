/**
 * Postfix propagation diagnostics identify incompatible operands and enclosing function results
 * separately. A generic result must admit the exit for every type argument (§12).
 */

import { expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';

it.each([
  ['redundant on Int', 'fn f(x: Int) -> Int?: x?', 5406],
  ['optional in a Result function', 'fn f(x: Int?) -> Result<Int>: Ok(x?)', 5437],
  ['no optional result inferred', 'fn f(x: Int?): x?', 5437],
  ['an inferred tail that never yields', 'fn f(): none?', 5437],
  ['a result parameter can exclude none', 'fn f<T>(x: T?) -> T: x?', 5437],
  ['a tuple conversion cannot stand for absence', 'fn f(x: Int?) -> (Int?,): (x?,)', 5437],
  ['an explicit Result/None union', 'fn f(x: Result<Int>?) -> Int?: x?', 5436],
  ['among several alternatives', 'fn f(x: Result<Int> | Int | None) -> Int?: x?', 5436],
  ['a Result in an optional function', 'fn f(x: Result<Int>) -> Int?: x?', 5404],
  ['outside a function', 'fn f(x: Int = none?) -> Int: x', 5408],
] as const)('diagnoses %s', (_name, source, code) => {
  expect(reported(source).codes).toEqual([code]);
});

it('checks a forwarding lambda’s early exit against the future its body actually returns', () => {
  const text = [
    'live async fn later() -> Result<Int, String>: Ok(4)',
    'live fn make(r: Result<Int, String>) -> live fn() -> Future<Result<Int, String>, "live">:',
    '  live fn(): { _ = r?; later() }',
  ].join('\n');
  expect(reported(text).codes).toEqual([5404]);
});
