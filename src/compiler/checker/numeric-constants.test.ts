/** Source constants acquire a numeric representation at their destination (§3.1, §4.3).
 * Execution through a persisted Definition exercises the same fits as constant evaluation. */

import { expect, it } from 'vitest';
import { stdEnvironment } from '../../stdlib/stdlib-loader.ts';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { idOf, programOf } from '../program/program.test-kit.ts';
import { reported } from './check.test-kit.ts';
import { checkProgram } from './check.ts';
import { decimal, outcome } from './numeric-constants.test-kit.ts';

it('constructs integers and exact fractional aliases at their destination', async () => {
  const lib = 'const ((price)) = 1_2.345678901234567891e-1\nconst two = 2';
  const source =
    decimal +
    `import price, two from '/pkg/lib'
const cost: Decimal = price
fn cash(d: Decimal) -> String: d.toString()
fn float(f: Float) -> Float: f
live async fn main() -> Bool:
  const alias = price
  cash(alias) == "1.2345678901234567891" and cost.toString() == cash(alias) and float(two) == 2.0`;
  expect(await outcome(source, { lib })).toEqual({ kind: 'finished', outcome: 'true' });
});

it('runs an integer-singleton producer exactly once before constructing its value', async () => {
  expect(
    await outcome(`fn two(counter: &Int) -> 2:
  counter += 1
  2
fn float(f: Float) -> Float: f
live async fn main() -> Bool:
  let counter = 0
  const value = float(two(&counter))
  value == 2.0 and counter == 1`),
  ).toEqual({ kind: 'finished', outcome: 'true' });
});

it('joins all fresh producers before constructing an item', async () => {
  expect(
    await outcome(
      decimal +
        `fn f(d: Decimal) -> Bool:
  const a = [1, 2.5, d]
  const b = [d, 2.5, 1]
  const nested = [[1], [2.5]]
  a[1] == b[1] and a[0] == Decimal(1) and nested[0][0] == 1.0
live async fn main() -> Bool: f(Decimal(3))`,
    ),
  ).toEqual({ kind: 'finished', outcome: 'true' });
});

it('compares and matches in the representation of the subject', async () => {
  expect(
    await outcome(
      decimal +
        `fn matches(x: Decimal) -> Bool:
  match x:
    case 1.25: true
    case _: false
fn floatMatch(x: Float) -> Bool: x is 2
live async fn main() -> Bool:
  const d: Decimal = 1.25
  matches(d) and d == 1.25 and 1.5 != d and d < 1.5 and floatMatch(2.0) and not floatMatch(3.0)`,
    ),
  ).toEqual({ kind: 'finished', outcome: 'true' });
});

it('keeps unannotated immutable literal bindings narrow', () => {
  expect(
    reported(`const s = "ok"
fn f() -> "ok":
  const x = s
  x`).codes,
  ).toEqual([]);
});

it('preserves the default base for overloads and unions', async () => {
  const source =
    decimal +
    `fn pick(x: Int) -> String: "int"
fn pick(x: Float) -> String: "float"
fn pick(x: Decimal) -> String: "decimal"
fn matches(x: Float | Decimal) -> Bool:
  match x:
    case 1.5: true
    case _: false
fn equal(x: Float | Decimal) -> Bool: 1.5 == x
live async fn main() -> Bool:
  const x: Float | Decimal = 1.5
  const d: Decimal = 1.5
  const one = 1
  pick(one) == "int" and pick(1.0) == "float" and pick(d) == "decimal" and matches(x) and equal(x) and not matches(d) and not equal(d)`;
  expect(await outcome(source)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('compares distinct exact decimals that round to a single Float', async () => {
  const source =
    decimal +
    `fn which(x: Decimal) -> Int:
  match x:
    case 1.00000000000000001: 1
    case 1.00000000000000002: 2
    case _: 0
live async fn main() -> Bool:
  const a = 1.00000000000000001
  const b = 1.00000000000000002
  const first: Decimal = a
  const second: Decimal = b
  which(a) == 1 and which(b) == 2 and first != second and a == b`;
  expect(await outcome(source)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('preserves signed Float zero and normalizes Decimal zero across aliases', async () => {
  const source =
    decimal +
    `const neg = -0.0
const zero = 0.0
const x: Float = neg
const d: Decimal = neg
live async fn main() -> Bool:
  1.0 / x < 0.0 and 1.0 / zero > 0.0 and d.toString() == "0"`;
  expect(await outcome(source)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('requires explicit conversions for stored values and ambiguous unions', () => {
  expect(reported(`${decimal}fn bad(n: Int) -> Float: n`).codes).toEqual([5001]);
  expect(reported(`${decimal}fn bad(n: Float) -> Decimal: n`).codes).toEqual([5001]);
  expect(reported(`${decimal}const a: Float | Decimal = 1`).codes).toEqual([5222]);
  expect(reported(`${decimal}fn bad(x: Float | Decimal) -> Bool: x is 1`).codes).toEqual([5222]);
  expect(reported('fn bad(x: 0.1): x').codes).toContain(2001);
});

it('preflights exact integer-to-Float and Decimal construction at use', async () => {
  expect(reported('const a: Float = 9007199254740993').codes).toEqual([5032]);
  expect(reported('fn f(x: Float): x\nfn g(): f(9007199254740993)').codes).toEqual([5032]);
  expect(reported('fn f(x: Float) -> Bool: x == 9007199254740993').codes).toEqual([5032]);
  expect(reported(`${decimal}const a: Decimal = 1e999999999`).codes).toEqual([5032]);
  expect(reported(`${decimal}const a: Float = 1e999999999`).codes).toEqual([]);
  expect(
    await outcome(
      'const a: Float = 9007199254740994\nlive async fn main() -> Bool: a == 9007199254740994.0',
    ),
  ).toEqual({ kind: 'finished', outcome: 'true' });
});

it('keeps omitted and explicit widening distinct in decided branches', () => {
  const test = (mode: string) =>
    reported(`const mode = "${mode}"
fn sendCount(n: Int) -> Int: n
fn f() -> Int:
  if mode == "prod": sendCount("bad") else: 0`).codes;
  expect(test('dev')).toEqual([5421]);
  expect(test('prod')).toContain(5001);
});

it('keeps a failed trial independent and fits a literal receiver to a visible method', async () => {
  const code =
    decimal +
    `fn currency(self: Decimal) -> String: self.toString()
fn pick(a: Decimal, b: Float) -> String: "wrong"
fn pick(a: Float, b: Int) -> String: "right"
live async fn main() -> Bool:
  const p = 1.234567890123456789
  p.currency() == "1.234567890123456789" and pick(1.5, 1) == "right"`;
  expect(await outcome(code)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('preserves panic before constructing a proven singleton', async () => {
  expect(
    await outcome(`fn failed() -> 2: panic("before conversion")
fn asFloat(x: Float) -> Float: x
live async fn main() -> Float: asFloat(failed())`),
  ).toMatchObject({ kind: 'panicked', message: 'before conversion' });
});

it('has no source precision after a Float annotation, mutable binding, call or stored array', () => {
  for (const declaration of [
    'fn read() -> Decimal: { const p: Float = 1.25; p }',
    'fn read() -> Decimal: { let p = 1.25; p = 1.5; p }',
    'fn p(): 1.25\nfn read() -> Decimal: p()',
    'fn read() -> Array<Float>: { const p = [1, 2]; p }',
  ]) {
    expect(reported(decimal + declaration).codes).toContain(5001);
  }
});

it('reads the destination program’s service on a reused numeric constant', () => {
  const files = { main: `${decimal}const price: Decimal = 1.25` };
  const original = stdProgramOf(files);
  const module = idOf('main');
  expect(checkProgram(original).diagnosticsOf(module)).toEqual([]);
  const options = stdEnvironment();
  const service = {
    ...options.stdLiterals,
    decimalConstant: () => ({ kind: 'outOfRange' as const }),
  };
  const edited = programOf(files, { ...options, previous: original, stdLiterals: service });
  expect(edited.modules.get(module)?.tree).toBe(original.modules.get(module)?.tree);
  expect(
    checkProgram(edited, { previous: original })
      .diagnosticsOf(module)
      .map((d) => d.code),
  ).toEqual([5032]);
  expect(reported('extern struct Decimal\nfn f() -> Decimal: 1.25').codes).toContain(5001);
});

it('compares a refined default numeric member identically in a pattern and either equality direction', async () => {
  const main = `${decimal}type Subject = (Int - 0) | Decimal
fn compare(x: Subject) -> (Bool, Bool, Bool): (x == 1, 1 == x, x is 1)
live async fn main() -> Bool:
  compare(1) == (true, true, true) and compare(Decimal(1)) == (false, false, false)`;
  expect(await outcome(main)).toEqual({ kind: 'finished', outcome: 'true' });
  const scope = `import * as lib from '/pkg/lib'\n${decimal}`;
  expect(
    reported(`${scope}fn f(x: Float | Decimal) -> Bool: x is lib.one`, { lib: 'const one = 1' })
      .codes,
  ).toEqual([5222]);
});

it('constructs the exact receiver for a getter like its function call', async () => {
  const main = `${decimal}fn get amount(self: Decimal) -> String: self.toString()
const p = 1.234567890123456789
live async fn main() -> Bool: p.amount == amount(p) and p.amount == "1.234567890123456789"`;
  expect(await outcome(main)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('reads the same fixed integer through an open meet or a singleton member bound', async () => {
  const code = `fn meet<T>(v: T & 2) -> Float: v
fn bounded<T in 2>(v: T) -> Float: v
live async fn main() -> Bool: meet<Int>(2) == 2.0 and bounded<2>(2) == 2.0`;
  expect(await outcome(code)).toEqual({ kind: 'finished', outcome: 'true' });
  expect(reported('fn wider<T in 1 | 2>(v: T) -> Float: v').codes).toEqual([5001]);
});

it('updates reused indirect Decimal consumers when the Float value stayed equal', () => {
  const source = `${decimal}import alias from '/pkg/middle'\nconst amount: Decimal = alias`;
  const files = {
    main: source,
    middle: "import n from '/pkg/lib'\nconst alias = n",
    lib: 'const n = 1.00000000000000001',
  };
  const original = stdProgramOf(files);
  const module = idOf('main');
  const tree = original.modules.get(module)?.tree;
  const amount = tree?.root.items.find((item) => item.kind === 'VariableDeclaration');
  expect(amount).toBeDefined();
  if (amount === undefined) {
    throw new Error('Missing amount');
  }
  const first = checkProgram(original);
  expect(first.constantOf(amount)?.form).toMatchObject({
    kind: 'decimal',
    units: 100000000000000001n,
    scale: 17n,
  });
  const edited = stdProgramOf({ ...files, lib: 'const n = 1.00000000000000002' }, original);
  expect(edited.modules.get(module)?.tree).toBe(tree);
  expect(checkProgram(edited, { previous: original }).constantOf(amount)?.form).toMatchObject({
    kind: 'decimal',
    units: 100000000000000002n,
    scale: 17n,
  });
});

it('keeps pattern and equality agreement after an earlier arm narrows the subject', async () => {
  const code = `${decimal}fn compare(x: Int | Decimal) -> Bool:
  match x:
    case 0: false
    case y: (y is 1) == (y == 1) and (1 == y) == (y is 1)
live async fn main() -> Bool: compare(1) and compare(Decimal(1))`;
  expect(await outcome(code)).toEqual({ kind: 'finished', outcome: 'true' });
});
