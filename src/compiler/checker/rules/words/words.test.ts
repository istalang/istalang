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
  unconfinedWitness: checkerDiagnostics.unconfinedWitness.code,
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

  it('is a union that may be a function alike, whatever its other members take', () => {
    const thunk = 'type Thunk<T> = inert fn() -> T\ntype Check<T> = inert fn(T?) -> String?\n';
    const captures = (parameters: string, type: string) =>
      `${thunk}fn later${parameters} -> Check<${type}>:\n  fn v: if n == n: none else: "x"`;
    const shapes: readonly (readonly [string, string])[] = [
      ['(n: Int | Thunk<Int>)', 'Int'],
      ['<T: Inert>(n: T | Thunk<T>)', 'T'],
    ];
    for (const [parameters, type] of shapes) {
      expect(reported(captures(parameters, type)).codes).toEqual([codes.called]);
      expect(reported(captures(parameters.replace('(n', '(esc n'), type))).toEqual(reportedNothing);
    }
  });

  it('reads an async function by the value its future settles with, as a lambda is read', () => {
    const source = (word: string) =>
      `type Thunk<T> = inert fn() -> T\nlive async fn later(${word}n: Int | Thunk<Int>) -> Int | Thunk<Int>: n`;
    expect(reported(source('')).codes).toEqual([codes.called]);
    expect(reported(source('esc '))).toEqual(reportedNothing);
  });

  it('gives a union that may be a function only where what it gives may be one', () => {
    const thunk = 'type Thunk<T> = inert fn() -> T\n';
    const narrowed = (result: string, other: string) =>
      `${thunk}fn read<T: Inert>(n: T | Thunk<T>) -> ${result}:\n  match n:\n    case Thunk<T> as f: ${other}\n    case v: v`;
    expect(reported(narrowed('T', 'f()'))).toEqual(reportedNothing);
    expect(
      reported(narrowed('Thunk<T>', 'f').replace('case v: v', 'case v: fn(): v')).codes,
    ).toEqual([codes.called]);
  });

  it('is a function given wherever the result holds a closure, kept in a handle, or handed to what keeps it', () => {
    const prelude = `type Thunk<T> = inert fn() -> T
shared struct Box { v: Int | Thunk<Int> = 0 }
fn keeps(esc n: Int | Thunk<Int>, b: Box): b->v = n
`;
    const bodies: readonly (readonly [string, string])[] = [
      ['n: Int | Thunk<Int>', ') -> Array<Int | Thunk<Int>>: [n]'],
      ['n: Int | Thunk<Int>', ') -> (Int, Int | Thunk<Int>): (1, n)'],
      ['f: fn() -> Int', ') -> Array<fn() -> Int>: [f]'],
      ['f: fn() -> Int', ') -> (Int, fn() -> Int): (1, f)'],
      ['n: Int | Thunk<Int>, b: Box', '): b->v = n'],
      ['n: Int | Thunk<Int>, b: Box', '): keeps(n, b)'],
    ];
    for (const [parameters, rest] of bodies) {
      const source = (word: string) => `${prelude}fn r(${word}${parameters}${rest}`;
      expect(reported(source('')).codes, source('')).toEqual([codes.called]);
      expect(reported(source('esc ')), source('esc ')).toEqual(reportedNothing);
    }
  });

  it('is no keep where a tuple or array holding a function is returned as given (§6.1)', () => {
    const thunk = 'type Thunk<T> = inert fn() -> T\n';
    expect(reported(`${thunk}fn p(x: (Int, Thunk<Int>)) -> (Int, Thunk<Int>): x`)).toEqual(
      reportedNothing,
    );
    expect(reported(`${thunk}fn p(x: Array<Thunk<Int>>) -> Array<Thunk<Int>>: x`)).toEqual(
      reportedNothing,
    );
  });

  it('is no escape where only a lambda that runs during the call calls it', () => {
    const throughMap =
      'fn each(f: fn(Int) -> Int, xs: Array<Int>) -> Array<Int>: xs.map(fn x: f(x))';
    const throughOwn = `fn run(body: fn(Int) -> Int) -> Int: body(1)
fn outer(f: fn(Int) -> Int) -> Int: run(fn x: f(x))`;
    expect(reported(throughMap)).toEqual(reportedNothing);
    expect(reported(throughOwn)).toEqual(reportedNothing);
    expect(reported('fn kept(f: fn(Int) -> Int) -> fn(Int) -> Int: fn x: f(x)').codes).toEqual([
      codes.called,
    ]);
  });
});

describe('a plain parameter kept in each kind of holder', () => {
  const stored = 'shared struct Fns { all: Array<fn() -> Array<Line>> = [] }\n';
  it.each([
    ['a handle in a global', 'fn f(o: Order): global->all.push(o)'],
    ['the place of a & parameter', 'fn f(o: Order, into: &Array<Order>): into.push(o)'],
    [
      'a map entry of a handle',
      'shared struct Idx { m: Map<String, Order> = [:] }\nfn f(o: Order, i: Idx): i->m["a"] = o',
    ],
    [
      'a part of it, bound to a struct',
      'struct Wrap { o: Order }\nfn f(o: Order, a: Archive): { const w = Wrap{o: o}; a->all.push(w.o) }',
    ],
    ['a closure a handle keeps', `${stored}fn f(o: Order, s: Fns): s->all.push(fn(): o.lines)`],
    [
      'a part of it that holds an array',
      'shared struct Rows { all: Array<Array<Line>> = [] }\nfn f(o: Order, r: Rows): r->all.push(o.lines)',
    ],
    [
      'an argument of a callee that keeps it',
      'fn keep(esc o: Order, a: Archive): a->all.push(o)\nfn f(o: Order, a: Archive): keep(o, a)',
    ],
    ['a type parameter', 'fn f<T>(x: T, into: Shared<Array<T>>): into->value.push(x)'],
  ])('is an error where it is kept in %s, and not once it writes esc', (_, body) => {
    const source = `${archive}ista const global = new Archive{}\n${body}`;
    expect(reported(source).codes).toContain(codes.kept);
    const escWritten = body
      .replace('fn f(o: ', 'fn f(esc o: ')
      .replace('fn f<T>(x: ', 'fn f<T>(esc x: ');
    expect(
      reported(`${archive}ista const global = new Archive{}\n${escWritten}`).codes,
    ).not.toContain(codes.kept);
  });

  it('is no keep where an element or an item of it is kept, or the closure it is captured by is the result', () => {
    const source = `${archive}fn items(os: Array<Order>, a: Archive): for o in os: a->all.push(o)
fn element(os: Array<Order>, a: Archive): a->all.push(os[0])
fn numbers(o: Order, a: Archive): a->last.push(o.id)
fn closure(o: Order) -> fn() -> Int: fn(): o.id`;
    expect(reported(source)).toEqual(reportedNothing);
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

  it("keeps a clone through the std's own methods, whose callbacks keep nothing", () => {
    const keeping = (body: string) =>
      `${archive}fn g(xs: Array<Order>, a: Archive) -> Bool: xs.some(fn(x): { ${body}; true })`;
    expect(reported(keeping('a->all.push(x)')).codes).toEqual([codes.lambda]);
    expect(reported(keeping('a->all.push(clone(x))'))).toEqual(reportedNothing);
    expect(reported(keeping('a->last.push(x.id)'))).toEqual(reportedNothing);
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

  it('is silent where a mut parameter is changed by a closure that captures it', () => {
    const source = `fn viaLocal(mut xs: Array<Int>) -> Array<Int>: { const add = fn(): xs.push(1); add(); xs }
fn viaResult(mut xs: Array<Int>) -> fn(): fn(): xs.push(1)`;
    expect(reported(source)).toEqual(reportedNothing);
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

describe('a mut parameter of a value no summary follows', () => {
  it('is warned of where the body never changes it, as its flow says', () => {
    const point = 'struct P { x: Int, y: Int }\n';
    expect(reported(`${point}fn f(mut p: P) -> P: p`).codes).toEqual([codes.neverChanged]);
    expect(reported(`${point}fn f(mut p: P) -> P: { p.x = 1; p }`)).toEqual(reportedNothing);
  });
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

describe('a confined requirement', () => {
  const sink = 'trait Sink: confined ista fn put(self: Self, o: Order)\nstruct Mine { n: Int }\n';
  const counter = 'shared struct Count { n: Int }\nista const counter = new Count{n: 0}\n';

  // `confined` is a written claim, fitted as words are: a witness declares it, and its body is then
  // checked as any confined function's.
  const witness = (head: string, body: string) =>
    `${archive}${counter}${sink}${head}ista fn put(self: Mine, o: Order): ${body}\nista fn made() -> any(Sink): Mine{n: 1}`;

  it('binds its witnesses: each is declared confined', () => {
    expect(reported(witness('', '()')).codes).toEqual([codes.unconfinedWitness]);
    expect(reported(witness('confined ', '()'))).toEqual(reportedNothing);
  });

  it('binds its witnesses: one writing an ambient input is an error', () => {
    expect(reported(witness('confined ', 'counter->n = 1')).codes).toEqual([codes.confined]);
  });

  it('is confined through any(Trait), so a confined function may call it', () => {
    const source = `${archive}${sink}confined ista fn use(s: any(Sink), o: Order): s.put(o)`;
    expect(reported(source)).toEqual(reportedNothing);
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

  describe('writing handles', () => {
    const support = `shared struct Box { n: Int }
shared struct Journal { xs: Array<Int> = [] }
ista const journal = new Journal{}
`;
    const mocked = (target: string, replacement: string) =>
      reportedAt('main.test.ista', {
        'main.test.ista': suite(target, replacement).replace(
          'import mock,',
          "import Box, Journal, journal from '/pkg/support.ista'\nimport mock,",
        ),
        'support.ista': support,
      }).codes;
    const peek = 'fn fresh(b: Box) -> Int: b->n';

    it('is an error where the replacement writes one the target does not', () => {
      expect(mocked(peek, 'fn(b: Box): { b->n = 1; 1 }')).toEqual([codes.mock]);
      expect(mocked(peek, 'fn(b: Box): { journal->xs.push(1); 1 }')).toEqual([codes.mock]);
    });

    it('is fine where it writes its own state, what it captured', () => {
      const own = (replacement: string) =>
        reportedAt('main.test.ista', {
          'main.test.ista': suite(peek, replacement)
            .replace('import mock,', "import Box from '/pkg/support.ista'\nimport mock,")
            .replace('const m = mock(', 'const seen = new Box{n: 0}; const m = mock('),
          'support.ista': support,
        }).codes;
      expect(own('fn(b: Box): { seen->n = b->n; 1 }')).toEqual([]);
    });

    it('is fine where the target writes it too', () => {
      expect(
        mocked('fn fresh(b: Box) -> Int: { b->n = 2; 1 }', 'fn(b: Box): { b->n = 1; 1 }'),
      ).toEqual([]);
    });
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

describe('a parameter writing no word of its own', () => {
  const rest = checkerDiagnostics.restParameterKept.code;
  const keeper = 'shared struct Keeper { kept: Array<Array<Int>> = [] }\n';

  it('a rest parameter kept is an error offering a clone, a cloned one none', () => {
    expect(
      reported(`${keeper}fn keepAll(into: Keeper, ...xs: Array<Int>): into->kept.push(xs)`),
    ).toEqual({ codes: [rest], spanTexts: ['...xs: Array<Int>'] });
    expect(
      reported(`${keeper}fn keepAll(into: Keeper, ...xs: Array<Int>): into->kept.push(clone(xs))`),
    ).toEqual(reportedNothing);
  });

  it("a pack kept is an error, one only handed on as a pack none: it carries its items' words", () => {
    const recording = (kept: string) => `fn recorder<...A>(recorded: Shared<Array<A>>) -> Int:
  fn answer(...arguments: A): recorded->value.push(${kept})
  0`;
    expect(reported(recording('arguments'))).toEqual({
      codes: [rest],
      spanTexts: ['...arguments: A'],
    });
    expect(reported(recording('clone(arguments)'))).toEqual(reportedNothing);
    expect(
      reported(`fn logged<...A, R>(esc f: fn(...A) -> R) -> fn(...A) -> R:
  fn(...args: A) -> R: f(...args)`),
    ).toEqual(reportedNothing);
  });

  it("a lambda a struct field's default makes keeps to its function type", () => {
    expect(
      reported(
        `${keeper}struct Opener { into: Keeper, open: fn(Array<Int>) = fn(key: Array<Int>): into->kept.push(key) }`,
      ),
    ).toEqual({ codes: [codes.lambda], spanTexts: ['key: Array<Int>'] });
  });
});
