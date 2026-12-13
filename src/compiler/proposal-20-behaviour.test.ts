/**
 * Proposal 20's behaviour table (docs/proposals/done/20-trailing-lambdas.md), row by row, through the
 * whole compiler: what each form compiles to, refuses, and runs as. The short form, the block and
 * the lambda passed in parentheses run alike, reading what they name when they run (fast-check).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../stdlib/prelude/prelude.test-kit.ts';
import { reported } from './checker/check.test-kit.ts';
import { checkerDiagnostics } from './checker/diagnostics/index.ts';
import { parserDiagnostics } from './parser/diagnostics.ts';

/** Functions the rows call: callbacks last, as Rule 3 asks. */
const declarations = [
  'fn retry(times: Int = 3, attempt: fn() -> Int) -> Int: attempt()',
  'fn save(n: Int) -> Int: n',
  'fn later(f: fn()): f()',
  'fn twice(n: Int) -> Int: n * 2',
  'fn pairUp(f: fn(Int, Int) -> Int) -> Int: f(1, 2)',
  'fn each(xs: Array<Int>, f: fn(Int)): for x in xs: f(x)',
  'fn use(n: Int): _ = n',
  'fn parsed() -> Result<Int, String>: Ok(1)',
  'fn tryTwice(attempt: fn() -> Result<Int, String>) -> Result<Int, String>: attempt()',
];

/** The codes reported for `body`, under a function, after the rows' declarations. */
function codes(...body: readonly string[]): readonly number[] {
  return reported([...declarations, 'fn main():', ...body.map((line) => `  ${line}`)].join('\n'))
    .codes;
}

describe('the behaviour table', () => {
  it.each([
    ['a block', 'retry { save(1) }'],
    ['a block with its own arguments', 'retry(5) { save(1) }'],
    ['the short form', 'retry save(1)'],
    ['the short form given a name', 'retry(times: 2) save(1)'],
    ['a block of `it`', '_ = [1].map { it * 2 }'],
    ['the short form of `it`', '_ = [1].map twice(it)'],
    ['a declared lambda', '_ = [1, 2].reduce(0) fn(acc, x): acc + x'],
    ['a `&` argument', 'let xs = [1]', 'later push(&xs, 2)'],
    ['an `it` of an outer block, the inner binding none', 'each([1]) { later { use(it) } }'],
    ['a block ignoring its parameters', '_ = pairUp { 3 }'],
    ['a trailing lambda in a condition', 'if [1].some { it > 0 }: use(1)'],
    ['a `?` returning from the block', '_ = tryTwice { const n = parsed()?; Ok(n) }'],
  ])('compiles %s', (_name, ...body) => {
    expect(codes(...body)).toEqual([]);
  });

  it.each([
    ['a `return` in a block', ['_ = retry { return 1 }'], checkerDiagnostics.returnInBlock],
    [
      'a last parameter not a function',
      ['f(y: 2) { use(1) }'],
      checkerDiagnostics.takesNoTrailing,
      ['fn f(cb: fn(), y: Int): cb()'],
    ],
    [
      'a block giving no `it` to a callback of two',
      ['_ = [1].reduce(0) { it * 2 }'],
      checkerDiagnostics.itUnbound,
    ],
    [
      '`it` hiding a variable',
      ['const it = 5', '_ = [1].map { it * 2 }'],
      checkerDiagnostics.itHides,
    ],
    [
      "`it` hiding an outer block's",
      ['_ = [[1]].map { it.map { it * 2 } }'],
      checkerDiagnostics.itHides,
    ],
    [
      'a value before the short form',
      ['const a = 1', '_ = [a twice(1)]'],
      checkerDiagnostics.missingComma,
    ],
    [
      'a function taking none before the short form, alike',
      ['_ = [twice twice(1)]'],
      checkerDiagnostics.missingComma,
    ],
    [
      'a `let` sent',
      ['let n = 1', 'spawnLike save(n)'],
      checkerDiagnostics.sharedLetSent,
      ['fn spawnLike(f: sendable fn() -> Int): _ = f()'],
    ],
    [
      'callbacks of different arities',
      ['_ = pick { 1 }'],
      checkerDiagnostics.blockArities,
      ['fn pick(f: fn() -> Int) -> Int: f()', 'fn pick(f: fn(Int) -> Int) -> Int: f(1)'],
    ],
  ])('refuses %s', (_name, body, diagnostic, more = []) => {
    const text = [...declarations, ...more, 'fn main():', ...body.map((line) => `  ${line}`)];
    expect(reported(text.join('\n')).codes).toContain(diagnostic.code);
  });

  it.each([
    ['a call among the arguments', 'retry save(twice(1))'],
    ['a call it is called on', 'retry save(1).x'],
    ['a `?` among the arguments', 'retry save(load()?)'],
    ['an `await` among the arguments', 'retry save(await x)'],
  ])('refuses the short form with %s', (_name, line) => {
    expect(codes(line)).toContain(parserDiagnostics.shortFormOneCall.code);
  });

  it('says a condition ends with `:`', () => {
    expect(codes('if ready {', '    use(1)', '}')).toContain(
      parserDiagnostics.conditionEndsInLambda.code,
    );
  });
});

it('reports a capture its sendability refuses once, though the call it is passed to misfits too', () => {
  const text = [
    ...declarations,
    'fn spawnLike(f: sendable fn() -> Int) -> Int: f()',
    'fn main():',
    '  let n = 1',
    '  const s: String = spawnLike save(n)',
    '  n = 2',
  ];
  expect(reported(text.join('\n')).codes).toEqual([checkerDiagnostics.sharedLetSent.code]);
});

describe('parameter order (§6.1)', () => {
  it.each([
    ['defaults before a callback', 'fn f(a: Int = 1, cb: fn()): cb()'],
    [
      'an array rest before a callback',
      'fn f(level: Int, ...parts: Array<Int>, done: fn()): done()',
    ],
  ])('accepts %s', (_name, declaration) => {
    expect(reported(declaration).codes).toEqual([]);
  });

  it.each([
    [
      'a value after a default',
      'fn f(a: Int = 1, b: Int): _ = b',
      checkerDiagnostics.defaultMissing,
    ],
    [
      'a value after a rest',
      'fn f(...xs: Array<Int>, b: Int): _ = b',
      checkerDiagnostics.restNotLast,
    ],
  ])('refuses %s', (_name, declaration, diagnostic) => {
    expect(reported(declaration).codes).toContain(diagnostic.code);
  });

  it('fills a callback after a rest from the trailing lambda', () => {
    const log = 'fn log(level: Int, ...parts: Array<Int>, done: fn() -> Int) -> Int: done()';
    expect(reported([log, 'fn main() -> Int: log(1, 2, 3) { 4 }'].join('\n')).codes).toEqual([]);
  });

  it('finds two overloads a trailing lambda tells apart from no other', () => {
    const clashing = ['fn f(x: Int = 0, cb: fn()): cb()', 'fn f(cb: fn()): cb()'].join('\n');
    expect(reported(clashing).codes).toContain(checkerDiagnostics.overloadClash.code);
  });
});

describe('a trailing lambda runs as the lambda it is', () => {
  const kept = [
    'fn add(x: Int, y: Int) -> Int: x + y',
    'fn sub(x: Int, y: Int) -> Int: x - y',
    'fn keep(esc f: fn() -> Int) -> fn() -> Int: f',
  ];

  it('runs the short form, a block and a lambda alike, reading variables when called', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -50, max: 50 }),
        fc.integer({ min: -50, max: 50 }),
        fc.constantFrom('add', 'sub'),
        async (a, b, callee) => {
          const call = `${callee}(a, ${b})`;
          const forms = [`keep ${call}`, `keep { ${call} }`, `keep(fn(): ${call})`];
          const outcomes = await Promise.all(
            forms.map((form) =>
              mainGives(
                'Int',
                [`let a = ${a}`, `const f = ${form}`, 'a = a + 1', 'f()'].join('\n'),
                kept.join('\n'),
              ),
            ),
          );
          const expected = callee === 'add' ? a + 1 + b : a + 1 - b;
          expect(outcomes).toEqual([expected, expected, expected]);
        },
      ),
      { numRuns: 6 },
    );
  });
});

describe('the behaviour table, run with the std', () => {
  it('refuses a `let` sent through `spawn`, asking for a `const`', () => {
    const text = [
      'ista async fn work(n: Int) -> Int: n',
      'ista async fn main():',
      '  let n = 1',
      '  n = 2',
      '  _ = spawn work(n)',
    ];
    expect(reported(text.join('\n')).codes).toEqual([checkerDiagnostics.sharedLetSent.code]);
  });

  it("retries on the `Err` a block's `?` gives, `times` attempts, reading a `let` at each", async () => {
    const body = [
      'const tries = new Shared{value: 0}',
      'const shipped = match await futures.retry { failTwice(tries)?; ship(tries) }:',
      '  case Ok(value): value',
      '  case Err(_): 0',
      'const attempts = new Shared{value: 0}',
      '_ = await futures.retry(5) { fail(attempts) }',
      'const seen = new Shared<Array<Int>>{value: []}',
      'let id = 0',
      '_ = await futures.retry fetch(seen, &id)',
      '[tries->value, shipped, attempts->value, ...seen->value]',
    ];
    const defined = [
      "import * as futures from '/std/futures'",
      'fn failTwice(tries: Shared<Int>) -> Result<Int, String>:',
      '  tries->value += 1',
      '  if tries->value < 3: Err("not yet") else: Ok(tries->value)',
      'fn ship(tries: Shared<Int>) -> Result<Int, String>: Ok(tries->value * 10)',
      'fn fail(attempts: Shared<Int>) -> Result<Int, String>:',
      '  attempts->value += 1',
      '  Err("no")',
      'fn fetch(seen: Shared<Array<Int>>, id: &Int) -> Result<Int, String>:',
      '  seen->value = [...seen->value, id]',
      '  id += 10',
      '  Err("no")',
    ];
    const outcome = await mainGives('Array<Int>', body.join('\n'), defined.join('\n'));
    expect(outcome).toEqual([3, 30, 5, 0, 10, 20]);
  });

  it("reads `onExit`'s variables at release; `start` runs alongside, cancelled at release", async () => {
    const body = [
      'const log = new Shared<Array<String>>{value: []}',
      'shipping(log, true)',
      'shipping(log, false)',
      'await started(log, false)',
      'await time.delay(10s)',
      'await started(log, true)',
      'log->value',
    ];
    const defined = [
      "import * as time from '/std/time'",
      'fn note(log: Shared<Array<String>>, text: String): log->value = [...log->value, text]',
      'fn shipping(log: Shared<Array<String>>, ships: Bool):',
      '  const hold = holder()',
      '  let shipped = not ships',
      '  hold onExit { if not shipped: note(log, "released") }',
      '  shipped = ships',
      '  note(log, "shipping")',
      'ista async fn started(log: Shared<Array<String>>, waits: Bool):',
      '  const hold = holder()',
      '  hold start {',
      '    await step(log, "a")',
      '    await step(log, "b")',
      '  }',
      '  note(log, "body")',
      '  if waits: await time.delay(10s)',
      'ista async fn step(log: Shared<Array<String>>, text: String):',
      '  await time.delay(1s)',
      '  note(log, text)',
    ];
    const outcome = await mainGives('Array<String>', body.join('\n'), defined.join('\n'));
    expect(outcome).toEqual(['shipping', 'shipping', 'released', 'body', 'body', 'a', 'b']);
  });

  it('maps through `it` and the short form, sums by a declared lambda, tests in a condition', async () => {
    const body = [
      'let positive = 0',
      'if [0, 2].any { it > 0 }: positive += 1',
      'if [0, -2].any { it > 0 }: positive += 10',
      'const doubled = [1, 2, 3].map { it * 2 }',
      'const through = [1, 2, 3].map double(it)',
      '[...doubled, ...through, [1, 2, 3].reduce(0) fn(acc, x): acc + x, positive]',
    ];
    const outcome = await mainGives(
      'Array<Int>',
      body.join('\n'),
      'fn double(n: Int) -> Int: n * 2',
    );
    expect(outcome).toEqual([2, 4, 6, 2, 4, 6, 6, 1]);
  });
});
