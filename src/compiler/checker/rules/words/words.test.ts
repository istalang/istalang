import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported, reportedAt } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

// Parameter words checked against what functions do (proposal 25B, rule 4): each word's error and
// warning on its smallest case, the stress lines S14, S23 and S25, and the proposal's example.

const codes = {
  kept: checkerDiagnostics.keptPlainParameter.code,
  lambda: checkerDiagnostics.lambdaKeepsParameter.code,
  called: checkerDiagnostics.functionParameterEscapes.code,
  neverKept: checkerDiagnostics.escNeverKept.code,
  neverChanged: checkerDiagnostics.mutNeverChanged.code,
  onType: checkerDiagnostics.wordOnType.code,
  confined: checkerDiagnostics.confinedWrites.code,
  mock: checkerDiagnostics.mockDoesMore.code,
};

const archive = `
struct Line { n: Int }
struct Order { id: Int, lines: Array<Line> = [] }
shared struct Archive { all: Array<Order> = [], last: Array<Int> = [] }
`;

describe('a parameter its function keeps after the call', () => {
  it('writes esc, else is an error offering esc or a clone', () => {
    expect(reported(`${archive}fn store(o: Order, into: Archive): into->all.push(o)`)).toEqual({
      codes: [codes.kept],
      spanTexts: ['o: Order'],
    });
    expect(reported(`${archive}fn store(esc o: Order, into: Archive): into->all.push(o)`)).toEqual(
      reportedNothing,
    );
  });

  it('is kept through what it calls, so a caller passing its own on keeps it too', () => {
    const source = `${archive}fn store(esc o: Order, into: Archive): into->all.push(o)
fn relay(o: Order, into: Archive): store(o, into)`;
    expect(reported(source).codes).toEqual([codes.kept]);
  });

  it('is no keep where it is returned, or where a clone of it is kept', () => {
    const source = `${archive}fn same(o: Order) -> Order: o
fn copied(o: Order, into: Archive): into->all.push(clone(o))`;
    expect(reported(source)).toEqual(reportedNothing);
  });

  it('is a function value called after the call, kept or returned: it writes esc', () => {
    expect(reported('fn later(f: fn() -> Int) -> fn() -> Int: f')).toEqual({
      codes: [codes.called],
      spanTexts: ['f: fn() -> Int'],
    });
    expect(reported('fn later(esc f: fn() -> Int) -> fn() -> Int: fn(): f() + 1')).toEqual(
      reportedNothing,
    );
    expect(reported('fn now(f: fn() -> Int) -> Int: f()')).toEqual(reportedNothing);
  });
});

describe('a lambda keeping a plain parameter of its function type', () => {
  const each = 'fn each(orders: Array<Order>, f: fn(Order)): for o in orders: f(o)\n';

  it('keeps a clone instead (S25)', () => {
    expect(
      reported(
        `${archive}${each}fn all(orders: Array<Order>, a: Archive): each(orders, fn(o): a->all.push(o))`,
      ),
    ).toEqual({
      codes: [codes.lambda],
      spanTexts: ['o'],
    });
    expect(
      reported(
        `${archive}${each}fn all(orders: Array<Order>, a: Archive): each(orders, fn(o): a->all.push(clone(o)))`,
      ),
    ).toEqual(reportedNothing);
  });

  it("is an error unless the taker's function type says it keeps (S14)", () => {
    const bus = `${archive}shared struct Bus { listeners: Array<fn(Array<Int>)> = [] }
shared struct Kept { all: Array<Array<Int>> = [] }\n`;
    const plain = `${bus}fn listen(bus: Bus, esc f: fn(Array<Int>)): bus->listeners.push(f)
fn subscribe(bus: Bus, kept: Kept): listen(bus, fn(xs): kept->all.push(xs))`;
    expect(reported(plain).codes).toEqual([codes.lambda]);
    const keeping = `shared struct Bus { listeners: Array<fn(esc Array<Int>)> = [] }
shared struct Kept { all: Array<Array<Int>> = [] }
fn listen(bus: Bus, esc f: fn(esc Array<Int>)): bus->listeners.push(f)
fn subscribe(bus: Bus, kept: Kept): listen(bus, fn(xs): kept->all.push(xs))`;
    expect(reported(keeping)).toEqual(reportedNothing);
  });
});

describe('a word its function never needs', () => {
  it('warns of an esc parameter never kept', () => {
    expect(reported('fn size(esc xs: Array<Int>) -> Int: xs.length()')).toEqual({
      codes: [codes.neverKept],
      spanTexts: ['esc xs: Array<Int>'],
    });
  });

  it('warns of a mut parameter never changed nor handed to what changes it (S23)', () => {
    const fold =
      'fn fold<T, A>(xs: Array<T>, mut acc: A, f: fn(A, T)) -> A: { const first = acc; f(acc, xs[0]); first }';
    expect(reported(fold)).toEqual({
      codes: [codes.neverChanged],
      spanTexts: ['mut acc: A'],
    });
  });

  it('is silent where a mut parameter is changed, directly or through what it is handed to', () => {
    const source = `fn sorted(mut xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
fn grown(mut xs: Array<Int>) -> Array<Int>: { let ys = xs; ys.push(1); ys }
fn relayed(mut xs: Array<Int>) -> Array<Int>: sorted(xs)
struct Point { x: Int }
fn moved(mut p: Point) -> Point: { p.x = 1; p }`;
    expect(reported(source)).toEqual(reportedNothing);
  });
});

describe('a word on a type that takes none', () => {
  it('is an error on a primitive, a handle and a future, and mut on a function value', () => {
    const source = `shared struct Box { n: Int }
fn f(mut n: Int, esc b: Box, mut g: fn() -> Int) -> Int: n`;
    expect(reported(source).codes).toEqual([codes.onType, codes.onType, codes.onType]);
  });

  it.each([['fn f(g: fn(mut Int)): g(1)'], ['fn f(g: Fn<(esc Int,), Unit>): g(1)']])(
    "is an error on a function type's item, in either spelling: %s",
    (source) => {
      expect(reported(source).codes).toEqual([codes.onType]);
    },
  );
});

describe('a confined function', () => {
  it('writes only its parameters and their parts', () => {
    const source = `shared struct Box { n: Int }
ista const log = new Box{n: 0}
confined ista fn mine(b: Box): b->n = 1
confined ista fn ambient(n: Int): log->n = n`;
    expect(reported(source)).toEqual({ codes: [codes.confined], spanTexts: ['ambient'] });
  });
});

describe("a mock's replacement", () => {
  const suite = (
    target: string,
    replacement: string,
  ) => `import mock, Suite, test, Test from '/std/testing'
${target}
@Suite{"s"}
fn suite() -> Array<Test>: [test("t", async fn(): { const m = mock(fresh, ${replacement}); drop m })]
`;
  const fresh = 'fn fresh(xs: Array<Int>) -> Array<Int>: [xs.length()]';
  const checked = (replacement: string) =>
    reportedAt('main.test.ista', { 'main.test.ista': suite(fresh, replacement) });

  it('may give back no more of the arguments than the target does', () => {
    expect(checked('fn(xs: Array<Int>): xs').codes).toEqual([codes.mock]);
    expect(checked('fn(xs: Array<Int>): [xs.length() * 2]')).toEqual(reportedNothing);
  });

  it("changes an argument only by a word the target's type doesn't write: no fit", () => {
    const changing = 'fn(mut xs: Array<Int>): { xs.push(1); xs }';
    expect(checked(changing).codes).toContain(checkerDiagnostics.typeMismatch.code);
  });
});

describe("the proposal's example", () => {
  it('checks with no word diagnostic', () => {
    const source = `${archive}
fn total(lines: Array<Line>) -> Int: lines.length()
shared struct Owner { name: String }
struct Account { owner: Owner }
fn rename(a: Account): a.owner->name = "x"
fn store(esc o: Order, into: Archive): into->all.push(o)
fn sorted(mut xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))`;
    expect(reported(source)).toEqual(reportedNothing);
  });
});
