/**
 * Postfix propagation (§12) uses the operand's checked type. Substituting an optional's type
 * parameter or boxing a present Result preserves the optional exit chosen in the generic body.
 */

import { expect, it } from 'vitest';
import { codesOf, runMain } from '../written-types.test-kit.ts';

it('evaluates the operand once and returns from the innermost function on absence', async () => {
  expect(
    await runMain(
      'Array<Int>',
      [
        'let count = 0',
        'const twice: fn(Int?) -> Int? = fn(x): tick(&count, x)? * 2',
        'const missing = twice(none)',
        'const present = twice(4)',
        '[missing ?? -1, present ?? -1, count]',
      ].join('\n  '),
      ['fn tick(count: &Int, x: Int?) -> Int?:', '  count += 1', '  x'],
    ),
  ).toEqual([-1, 8, 2]);
});

it('uses the same presence test across generic instantiations and existential boxing', async () => {
  expect(
    await runMain(
      'Array<Bool>',
      [
        'const ok: Result<Int, String> = Ok(1)',
        'const err: Result<Int, String> = Err("absent")',
        '[seen<None>(none) == none, seen<Int?>(7) == true, seen<Int?>(none) == none,',
        ' seen<Result<Int, String>>(err) == true, boxed(err) == true, boxed(none) == none,',
        ' seen<any(Sendable)>(ok) == true, seen<any(Sendable)>(none) == none,',
        ' echo<any(Sendable)>(err) == err, echo<any(Sendable)>(none) == none,',
        ' echo<Int?>(9) == 9, absent<None>(none) == none,',
        ' several(1) == 1, several("x") == "x", several(none) == none]',
      ].join('\n  '),
      [
        'fn seen<T>(x: T?) -> Bool?:',
        '  _ = x?',
        '  true',
        'fn boxed(x: any(Sendable)) -> Bool?:',
        '  _ = x?',
        '  true',
        'fn echo<T>(x: T?) -> T?: x?',
        'fn absent<T>(x: T?) -> None: { _ = x?; none }',
        'fn several(x: Int | String | None) -> Int | String | None: x?',
      ],
    ),
  ).toEqual(Array.from({ length: 15 }, () => true));
});

it('accepts an independently inferred optional result', async () => {
  expect(
    await runMain('Array<Int>', '[first([1, 4]) ?? -1, first([]) ?? -1]', [
      'fn first(xs: Array<Int>):',
      '  const n = xs.at(0)?',
      '  xs.at(n)',
    ]),
  ).toEqual([4, -1]);
});

it('preserves the other exclusions when a boxed difference can still hold none', async () => {
  expect(
    await runMain(
      'Array<Bool>',
      '[pass(none) == none, pass("text") == "text", fallback(none) == false, fallback("text") == "text"]',
      [
        'type Other = any(Sendable) - Int',
        'fn pass(x: Other) -> Other: x?',
        'fn fallback(x: Other) -> Other: x ?? false',
      ],
    ),
  ).toEqual([true, true, true, true]);
  expect(
    codesOf(
      'type Present = any(Sendable) - None',
      'fn pass(x: Present) -> Bool?: { _ = x?; true }',
      'fn fallback(x: Present) -> Present: x ?? false',
    ),
  ).toEqual([5406, 5406]);
});

it('treats a recursive Result alias and its unfolded form as the same propagation operand', async () => {
  const alias = 'type R = Result<Int, Array<R>>';
  for (const member of ['R', 'Result<Int, Array<R>>']) {
    expect(codesOf(alias, `fn f(x: ${member} | String | None) -> Bool?: { _ = x?; true }`)).toEqual(
      [5436],
    );
  }
  expect(
    await runMain(
      'Array<Bool>',
      [
        'const ok: R = Ok(9)',
        'const err: R = Err([ok])',
        '[forward(ok) == ok, forward(err) == err]',
      ].join('\n  '),
      [alias, 'fn forward(x: R) -> R: Ok(x?)'],
    ),
  ).toEqual([true, true]);
});

it.each([
  [
    'top-level function',
    [
      'fn drive(x: Int?):',
      '  let xs = []',
      '  xs.push(1)',
      '  xs.push(none)',
      '  _ = x?',
      '  xs[0]',
    ],
  ],
  [
    'nested function with a capture',
    [
      'fn drive(x: Int?) -> Int?:',
      '  let xs = []',
      '  xs.push(1)',
      '  xs.push(none)',
      '  fn first(z: Int?): { _ = z?; xs[0] }',
      '  first(x)',
    ],
  ],
] as const)('uses the local’s settled optional type in a %s', async (_name, declarations) => {
  expect(await runMain('Array<Int>', '[drive(5) ?? -1, drive(none) ?? -1]', declarations)).toEqual([
    1, -1,
  ]);
});

it('reaches a Never operand and propagates its panic', async () => {
  expect(await runMain('Int', 'panic("stopped")?')).toMatchObject({
    kind: 'panicked',
    message: 'stopped',
  });
});
