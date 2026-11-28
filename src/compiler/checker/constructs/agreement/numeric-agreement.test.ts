/** Numeric producers choose one representation before their values are built (§4.2). */

import { expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { startToEnd, testRuntime } from '../../../../runtime/runtime.test-kit.ts';
import { compiledEncoded } from '../../../compile.test-kit.ts';
import { reported } from '../../check.test-kit.ts';

const declarations = `import Decimal from '/std/decimal'
fn pick<T>(a: T, b: T, c: T) -> T: b
fn decimalValue(x: Decimal): ()
fn decimals(x: Array<Decimal>): ()
fn floats(x: Array<Array<Float>>): ()
`;

it.each(['1, 2.5, d', '1, d, 2.5', '2.5, 1, d', '2.5, d, 1', 'd, 1, 2.5', 'd, 2.5, 1'])(
  'joins every order of %s across items and arguments',
  (items) => {
    expect(
      reported(
        declarations +
          `fn f(d: Decimal):
  const xs = [${items}]
  decimals(xs)
  const x = pick(${items})
  decimalValue(x)`,
      ).codes,
    ).toEqual([]);
  },
);

it('guides fresh nested items and preserves stored items', () => {
  expect(
    reported(
      declarations +
        `fn f():
  const xs = [([1]), [2.5]]
  floats(xs)`,
    ).codes,
  ).toEqual([]);
  expect(
    reported(
      declarations +
        `fn f():
  const ints = [1]
  const xs = [ints, [2.5]]
  floats(xs)`,
    ).codes.length,
  ).toBeGreaterThan(0);
});

it('keeps materialized Float and Decimal distinct even beside a fractional constant', () => {
  expect(
    reported(
      declarations +
        `fn f(d: Decimal, x: Float):
  const xs = [2.5, x, d]
  decimals(xs)`,
    ).codes.length,
  ).toBeGreaterThan(0);
});

it('joins map values, branch tails and returns of an inferred lambda', () => {
  expect(
    reported(
      declarations +
        `fn f(d: Decimal, b: Bool):
  const m = ["a": 1, "b": 2.5, "c": d]
  decimalValue(m["a"])
  const x = if b: 1.5 else: d
  decimalValue(x)
  const y = match b:
    case true: d
    case false: 2.5
  decimalValue(y)
  const g = fn(): {
    if b: return 1.5
    d
  }
  decimalValue(g())`,
    ).codes,
  ).toEqual([]);
});

it.each([
  ['nested arrays as generic arguments', 'const x = pick([1], [2.5], [d])\n  decimals(x)'],
  ['nested map values', 'const x = ["a": [1], "b": [2.5], "c": [d]]\n  decimals(x["a"])'],
  [
    'across multiple fresh aggregate levels',
    'const x = [[[1]], [[2.5]], [[d]]]\n  decimals(x[0][0])',
  ],
  [
    'stored destination beside a fresh sibling',
    'const ds = [d]\n  const x = [[1.5], ds]\n  decimals(x[0])',
  ],
  ['fresh branch arrays', 'const x = if b: [1] else: [d]\n  decimals(x)'],
  [
    'fresh arrays at an inferred return',
    'const g = fn(): {\n    if b: return [1]\n    [d]\n  }\n  decimals(g())',
  ],
  [
    'fresh tuple parts',
    'const x = [(1, 2.5), (d, d)]\n  decimalValue(x[0].0)\n  decimalValue(x[0].1)',
  ],
  ['a concrete tuple expectation', 'const x: (Decimal, Float) = (2.5, 2)\n  decimalValue(x.0)'],
  [
    'joined branches as a call argument',
    'const x = pick(if b: 2.5 else: 1, d, d)\n  decimalValue(x)',
  ],
])('guides %s', (_case, body) => {
  expect(reported(`${declarations}fn f(d: Decimal, b: Bool):\n  ${body}`)).toEqual(reportedNothing);
});

it('builds each leaf in the selected representation and evaluates calls once', async () => {
  const source =
    declarations +
    `fn two(counter: &Int) -> 2: { counter += 1; 2 }
fn first<T>(a: T, b: T) -> T: a
fn run(d: Decimal, b: Bool) -> Bool:
  let n = 0
  const xs = [(two(&n), 1.234567890123456789), (d, d)]
  const fromBranch = first(if b: 1.234567890123456789 else: 1, d)
  const direct = pick(d, 1.234567890123456789, 1)
  const x = if b: 1.234567890123456789 else: d
  const y = if b: 2 else: d
  xs[0].0.toString() == "2" and xs[0].1.toString() == "1.234567890123456789" and fromBranch.toString() == "1.234567890123456789" and x.toString() == direct.toString() and y.toString() == "2" and n == 1
live async fn main() -> Bool: run(Decimal(3), true)`;
  expect(await startToEnd(testRuntime(), compiledEncoded(source))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});

it('joins fresh return values across statements in an inferred named function', () => {
  expect(
    reported(`${declarations}fn build(d: Decimal, b: Bool):
  if b: return [1]
  [d]
fn f(d: Decimal): decimals(build(d, false))`),
  ).toEqual(reportedNothing);
});

it.each(['[d, 1e999999999]', '[1e999999999, d]', '[9007199254740993, 0.5]'])(
  'reports the unrepresentable producer of %s',
  (items) => {
    const source = `${declarations}fn f(d: Decimal): _ = ${items}`;
    expect(reported(source)).toEqual({
      codes: [5032],
      spanTexts: [items.includes('d') ? '1e999999999' : '9007199254740993'],
    });
  },
);

it.each([false, true])(
  'keeps a rejected aggregate destination local to its candidate (reverse %s)',
  async (reverse) => {
    const choices = [
      'fn choose(xs: Array<Array<Float>>, tag: String) -> String: "wrong"',
      'fn choose(xs: Array<Array<Decimal>>, tag: Bool) -> String: xs[0][0].toString()',
    ];
    const overloads = (reverse ? choices.toReversed() : choices).join('\n');
    const code = `${declarations}${overloads}
live async fn main() -> String: choose([[1.234567890123456789], [2]], true)`;
    expect(await startToEnd(testRuntime(), compiledEncoded(code))).toEqual({
      kind: 'finished',
      outcome: '"1.234567890123456789"',
    });
  },
);

it('widens a repeated singleton at inferred joins and preserves a requested singleton', () => {
  const code = `fn one(x: 1): ()
fn build(b: Bool, n: 1):
  const xs = [n]
  const value = if b: n else: n
  one(xs[0])
  one(value)
fn narrow(b: Bool, n: 1) -> 1: if b: n else: n`;
  expect(reported(code)).toEqual({ codes: [5001, 5001], spanTexts: ['xs[0]', 'value'] });
});

it('resolves locals at their use inside an inferred function with several returns', () => {
  const source = `${declarations}fn build(b: Bool, d: Decimal):
  if b: return [1]
  let xs = []
  xs.push(d)
  [xs[0]]
fn f(d: Decimal): decimals(build(false, d))`;
  expect(reported(source)).toEqual(reportedNothing);
});

it('constructs fresh generic struct fields in their joint representation', async () => {
  const source = `${declarations}struct Box<T> { value: T }
fn f(d: Decimal) -> String:
  const xs = [Box{value: 1}, Box{value: 1.234567890123456789}, Box{value: d}]
  xs[1].value.toString()
live async fn main() -> String: f(Decimal(3))`;
  expect(await startToEnd(testRuntime(), compiledEncoded(source))).toEqual({
    kind: 'finished',
    outcome: '"1.234567890123456789"',
  });
});

it.each([
  ['Array<Float>', 'Array<Decimal>', '[1.5]'],
  ['(Int, Float)', '(Float, Decimal)', '(1, 1.5)'],
  ['Array<Array<Float>>', 'Array<Array<Decimal>>', '[[1.5], [2]]'],
  ['Map<String, Float>', 'Map<String, Decimal>', '["v": 1.5]'],
])('prefers default numeric leaves for %s', async (base, converted, argument) => {
  const source = `import Decimal from '/std/decimal'
fn pick(xs: ${base}) -> Int: 1
fn pick(xs: ${converted}) -> Int: 2
live async fn main() -> Int: pick(${argument})`;
  expect(await startToEnd(testRuntime(), compiledEncoded(source))).toEqual({
    kind: 'finished',
    outcome: '1',
  });
});

it.each(['[[1], [d], []]', '[[], [1], [d]]', '[[d], [], [1]]'])(
  'infers the empty array from all siblings in %s',
  (items) => {
    expect(
      reported(`${declarations}fn f(d: Decimal):
  const xs = ${items}
  decimals(xs[0])`),
    ).toEqual(reportedNothing);
  },
);

it('keeps incomparable numeric leaf preferences ambiguous', () => {
  const source = `import Decimal from '/std/decimal'
fn pick(xs: (Float, Float)) -> Int: 1
fn pick(xs: (Int, Decimal)) -> Int: 2
fn f() -> Int: pick((1, 1.5))`;
  expect(reported(source).codes).toContain(5003);
});

it.each([
  ['xs: Array<Float>', 'xs: Array<Decimal>', '[1]'],
  ['n: Float, xs: Array<Float>', 'n: Int, xs: Array<Decimal>', '1, [1.5]'],
  ['x: (Int, Decimal)', 'x: (Float, Float)', '(1, 1.5)'],
])('reports tied numeric constructions for %s and %s', (a, b, args) => {
  const source = `import Decimal from '/std/decimal'
fn pick(${a}) -> Int: 1
fn pick(${b}) -> Int: 2
fn f() -> Int: pick(${args})`;
  expect(reported(source).codes).toEqual([5003]);
});

it('widens singleton tuple parts at all three inferred destinations', () => {
  const source = `fn id<T>(v: T) -> T: v
fn narrow(v: (1, Int)): ()
fn f(t: (1, Int), b: Bool):
  const x = if b: t else: t
  const xs = [t, t]
  const y = id(t)
  narrow(x)
  narrow(xs[0])
  narrow(y)
  const guidedValue: (1, Int) = id(t)
  const guidedItems: Array<(1, Int)> = [t, t]
  narrow(guidedValue)
  narrow(guidedItems[0])
fn guided(t: (1, Int), b: Bool) -> (1, Int): if b: t else: t`;
  expect(reported(source)).toEqual({ codes: [5001, 5001, 5001], spanTexts: ['x', 'xs[0]', 'y'] });
});

it('keeps singleton parts in an invariant stored map key', () => {
  const source = `fn id<T>(v: T) -> T: v
fn take(m: Map<(1, Int), String>): ()
fn f(m: Map<(1, Int), String>, b: Bool):
  const a = if b: m else: m
  const x = id(m)
  take(a)
  take(x)`;
  expect(reported(source)).toEqual(reportedNothing);
});

it('constructs a numeric optional payload only on its present branch', async () => {
  const source = `fn f(x: 2?) -> Float: x ?? 0.5
live async fn main() -> Bool: f(2) == 2.0 and f(none) == 0.5`;
  expect(await startToEnd(testRuntime(), compiledEncoded(source))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
  expect(reported('fn f(x: Array<Int>?) -> Array<Float>: x ?? [0.5]').codes.length).toBeGreaterThan(
    0,
  );
});

it('preserves the declared part beside a pending fractional tuple element', () => {
  const source = `fn id<T>(v: T) -> T: v
fn f(k: "a") -> "a":
  const tuple = id((1.5, k))
  tuple.1`;
  expect(reported(source)).toEqual(reportedNothing);
});

it('uses the expected numeric representation for both nullish paths', async () => {
  const source = `import Decimal from '/std/decimal'
fn f(x: 2?) -> Decimal: x ?? 1.234567890123456789
live async fn main() -> Bool: f(2).toString() == "2" and f(none).toString() == "1.234567890123456789"`;
  expect(await startToEnd(testRuntime(), compiledEncoded(source))).toEqual({
    kind: 'finished',
    outcome: 'true',
  });
});
