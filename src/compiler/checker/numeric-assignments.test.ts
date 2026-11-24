/** A fresh assignment is checked through its destination before writes evaluate their keys (§4.5,
 * §10.2). Stored fields and tuples retain the representation their producer selected. */
import { expect, it } from 'vitest';
import { reported } from './check.test-kit.ts';
import { decimal, outcome } from './numeric-constants.test-kit.ts';

it('constructs the assigned value for locals, fields and indexes', async () => {
  const main = `${decimal}struct Row { price: Decimal }
fn update(xs: &Array<Decimal>) -> Decimal:
  const digits = 1.00000000000000001
  let r = Row{price: Decimal(0)}
  r.price = digits
  xs[0] = 2.5
  let f: Float = 0.0
  f = 2
  let d: Decimal = 0
  d = r.price
  if f == 2.0: d else: xs[0]
live async fn main() -> Bool:
  let xs: Array<Decimal> = [0]
  let table: Map<String, Float> = [:]
  table["x"] = 3
  table["x"] == 3.0 and update(&xs).toString() == "1.00000000000000001" and xs[0] == 2.5`;
  expect(await outcome(main)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('builds a dynamic keyed assignment for the selected field while preserving the original digits', async () => {
  const code = `${decimal}struct Prices { exact: Decimal, binary: Float }
fn write(row: &Prices, key: keyof(Prices)):
  row[key] = 1.00000000000000001
live async fn main() -> Bool:
  let row = Prices{exact: Decimal(0), binary: 0.0}
  write(&row, "binary")
  write(&row, "exact")
  row.binary == 1.0 and row.exact.toString() == "1.00000000000000001"`;
  expect(await outcome(code)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('constructs fresh tuple items independently of discarded siblings and the field selected at run time', async () => {
  const code = `${decimal}struct Prices { cash: Decimal, approx: Float }
fn assign(r: &Prices, k: keyof(Prices), c: Bool, counter: &Int) -> Decimal:
  let d: Decimal = 0
  (d, _), _ = ((if c: 1.00000000000000001 else: 2.5, tick(&counter)), tick(&counter))
  let n = 0
  r[k], n = (1.00000000000000002, tick(&counter))
  d + Decimal(n)
fn tick(counter: &Int) -> Int: { counter += 1; counter }
live async fn main() -> Bool:
  let row = Prices{cash: Decimal(0), approx: 0.0}
  let n = 0
  const a = assign(&row, "cash", true, &n)
  const b = assign(&row, "approx", false, &n)
  a.toString() == "4.00000000000000001" and b == 8.5 and row.cash.toString() == "1.00000000000000002" and row.approx == 1.0 and n == 6`;
  expect(await outcome(code)).toEqual({ kind: 'finished', outcome: 'true' });
  expect(
    reported(
      `${decimal}fn f() -> Decimal: { let d: Decimal = 0; const t = (1.25, 2); d, _ = t; d }`,
    ).codes,
  ).toContain(5001);
});

it('constructs extracted anonymous fields, while named fields retain their representation', async () => {
  const source = `${decimal}fn f(c: Bool) -> Decimal:
  let d: Decimal = 0
  struct{value: d} = struct{value: 1.234567890123456789, sibling: 2}
  let e: Decimal = 0
  e, _ = if c: (2.00000000000000001, false) else: (3.5, true)
  d + e
live async fn main() -> Bool: f(true).toString() == "3.234567890123456799"`;
  expect(await outcome(source)).toEqual({ kind: 'finished', outcome: 'true' });
  expect(
    reported(
      `${decimal}struct R { value: Float }\nfn f() -> Decimal: { let d: Decimal = 0; struct{value: d} = R{value: 1.25}; d }`,
    ).codes,
  ).toContain(5001);
});

it('guides conditional and aggregate expressions by their corresponding fresh field destinations', async () => {
  const source = `${decimal}fn read(c: Bool) -> String:
  let d: Decimal = 0
  let xs: Array<Decimal> = []
  struct{price: d, items: xs} = struct{price: if c: 1.234567890123456789 else: 2.25, items: [2.00000000000000001], other: false}
  d.toString() + "," + xs[0].toString()
live async fn main() -> Bool: read(true) == "1.234567890123456789,2.00000000000000001"`;
  expect(await outcome(source)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('guides anonymous branch results and indented fields through the same destination', async () => {
  const code = `${decimal}fn f(c: Bool) -> String:
  let d: Decimal = 0
  struct{value: d} = if c: struct{value: 1.00000000000000001, extra: true} else: struct{value: 2.5, extra: false}
  let e: Decimal = 0
  struct{value: e} =
    value: if c: 1.234567890123456789 else: 0.5
    other: 2
  d.toString() + "," + e.toString()
live async fn main() -> Bool: f(true) == "1.00000000000000001,1.234567890123456789"`;
  expect(await outcome(code)).toEqual({ kind: 'finished', outcome: 'true' });
});

it('evaluates the proven RHS before the key, once each, and rejects a stored Float', async () => {
  const declarations = `${decimal}struct Row { cash: Decimal, binary: Float }
fn selectKey(log: &String) -> keyof(Row): { log += "k"; "cash" }
fn two(log: &String) -> 2: { log += "v"; 2 }`;
  const code = `${declarations}
live async fn main() -> Bool:
  let row = Row{cash: Decimal(0), binary: 0.0}
  let log = ""
  row[selectKey(&log)] = two(&log)
  log == "vk" and row.cash == 2`;
  expect(await outcome(code)).toEqual({ kind: 'finished', outcome: 'true' });
  for (const given of ['const x: Float = 1.25', 'const x = if c: 1.25 else: 2.5']) {
    expect(
      reported(`${declarations}\nfn f(row: &Row, k:keyof(Row),c:Bool): { ${given}; row[k] = x }`)
        .codes,
    ).toContain(5001);
  }
});

it('carries partial fields through generic calls without refitting stored arguments', async () => {
  const lib = `${decimal}fn id<T>(x: T) -> T: x
fn choose<T>(left: T, right: T, first: Bool) -> T: if first: left else: right`;
  const main = `${lib}
fn read(first: Bool) -> String:
  let d: Decimal = 0
  let xs: Array<Decimal> = []
  struct{value: d, extra: struct{items: xs}} = id(id(struct{extra: struct{items: [2.00000000000000001]}, value: 1.234567890123456789}))
  let e: Decimal = 0
  struct{value: e} = choose(struct{value: 3.00000000000000001, size: 1}, struct{value: 4.00000000000000001, size: 2}, first)
  d.toString() + "," + xs[0].toString() + "," + e.toString()
live async fn main() -> Bool:
  read(true) == "1.234567890123456789,2.00000000000000001,3.00000000000000001" and read(false) == "1.234567890123456789,2.00000000000000001,4.00000000000000001"`;
  expect(await outcome(main)).toEqual({ kind: 'finished', outcome: 'true' });
  for (const rhs of ['id(saved)', 'id<{ value: Float }>(struct{value:1.25})']) {
    expect(
      reported(
        `${lib}\nfn bad() -> Decimal: { let d:Decimal=0; const saved=struct{value:1.25}; struct{value:d} = ${rhs}; d }`,
      ).codes,
    ).toContain(5001);
  }
});
