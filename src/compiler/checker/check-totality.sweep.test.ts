/**
 * The checker is total: on every spec example, on broken programs, on declarations reading
 * themselves and on the programs that once crashed or hung it, it reports and returns, never
 * throws or runs on, gives the error type only to what it reports, and reports alike in whatever
 * order its entries are asked.
 */

import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { brokenText } from '../../../test/broken.ts';
import { conformanceDirectory, runPrograms } from '../../../test/conformance/harness/tree.ts';
import { specExamples } from '../../../test/spec-examples.ts';
import { subsetSource } from '../../../test/subset.ts';
import { slowTestTimeout } from '../../../test/timeouts.ts';
import {
  reported,
  reportedAskedBackwards,
  reportedCodes,
  unexplainedErrorTypes,
} from './check.test-kit.ts';

const corpusTexts = runPrograms.map((program) => program.text);

const corpusFile = (path: string) => `${conformanceDirectory}${path}`;

const selfReadingPrelude =
  'trait Tr<X> { fn tr(self: Self) -> X }\nstruct Box<T> { value: T }\nstruct Pair<A, B> { a: A, b: B }\n';

/** Where a declaration's own fact may be written so it names what it bounds, as `self` spells it. */
const selfReadingPositions = [
  { name: 'a default', self: 'P', declaration: (f: string) => `struct D<P = ${f}> { p: P? }` },
  {
    name: 'a member union',
    self: 'P',
    declaration: (f: string) => `fn m<P in ${f} | "x">(p: P) -> Int: 0`,
  },
  {
    name: 'a trait bound',
    self: 'P',
    declaration: (f: string) => `fn b<P: Tr<${f}>>(p: P) -> Int: 0`,
  },
  {
    name: 'a struct bound',
    self: 'P',
    declaration: (f: string) => `fn s<P: { a: Int, f: ${f} }>(p: P) -> Int: 0`,
  },
  {
    name: 'an associated bound',
    self: 'Self.P',
    declaration: (f: string) => `trait A { type P: { a: Int, f: ${f} } }`,
  },
  {
    name: 'a case pattern',
    self: 'T',
    declaration: (f: string) =>
      `type C<D> = match D:\n  case Pair<infer T, ${f}>: T\n  case _: Int\nfn c(x: C<Pair<Int, Int>>) -> Int: 0`,
  },
] as const;

/** How a fact may name what it bounds, `P` standing for it. */
const selfReadingForms = ['P', 'keyof(P)', 'P["a"]', 'P | Int', 'any(Tr<P>) | P', 'P.A.A'];

describe('checking is total', () => {
  const modules = specExamples.filter((example) => example.form === 'module').map((e) => e.code);

  it('never throws on any spec example, and checks as the error type only what it reports', () => {
    for (const text of modules) {
      expect(unexplainedErrorTypes(text)).toEqual([]);
    }
  });

  it('never throws on a declaration the parser found no name for, whose fields make no value', () => {
    const nameless = [
      'enum<T>:\n  Some(value: T)\n  Empty\nfn f() -> Int: 1',
      'struct<T>:\n  b: Int = 1\nfn f() -> Int: 1',
    ];
    for (const text of nameless) {
      expect(() => reported(text)).not.toThrow();
    }
  });

  const named = 'trait Named:\n  fn name(self: Self) -> String\n';
  const fanout = [
    "import * as futures from '/std/futures'",
    '',
    'ista async fn later(slot: Slot<Int>, value: Int):',
    '  const first = await firstOfTwo()',
    '  const (a, b) = (Slot.create<Int>(), Slot.create<Int>())',
    '  const raced = futures.first([a.read(), b.read()])',
    '  await later(b, 2)',
    '  const (_, value) = await raced',
    '',
    'ista async fn firstOfTwo() -> Int:',
  ].join('\n');

  it.each([
    [`${named}fn f(e: any(Named)) -> any(Named): (1, e)`, [5101]],
    [`${named}fn f(e: any(Named.Tagged)) -> Int: 1`, [5019]],
    ["import * as json from '/std/json'\nfn f(e: any(json.Nope)) -> Int: 1", [4009]],
    ["import * as json from '/std/json'\nfn f(e: any(json.Nope.Deeper)) -> Int: 1", [4009]],
    ["import * as json from '/std/json'\nfn f(e: json.Nope) -> Int: 1", [4009]],
    [`${named}fn f(e: any(Named)) -> any(Named): ([], e)`, [5101, 5300]],
    [`${named}fn f(e: any(Named)) -> Array<any(Named)>: [({number: "1"}, e)]`, [5101, 2012, 2130]],
    ['const one: (Int,) = "s"\nconst back: Int = one', [5001]],
    ['const (a, b): ((Int,), Int) = ("s", 1)\nconst c: Int = a', [5001]],
    ['struct P { x: Int }\nconst p: P = 5\nconst q: { x: Int } = p', [5001]],
    [
      'struct Pixel { x: Int, y: Int }\nconst ps: Array<Pixel> = Pixel{x: 1, y: 2}\nconst qs: Array<{ x: Int, y: Int }> = ps',
      [5001],
    ],
    ['fn mixed() -> Int:\n  let xs = []\n  xs.push(xs)\n  1', [5300, 5230]],
    ['fn mixed() -> Int:\n  let xs = []\n  xs.push(xs)\n  xs.push(1)\n  1', [5300, 5230]],
    ['fn mixed() -> Int:\n  let xs = []\n  xs.push(1)\n  xs.push(xs)\n  1', [5310, 5230]],
    ['fn opt() -> Int?: Int?.run(3)', [5011]],
    [fanout, [5007, 2010, 5001]],
    [
      'struct Box<T { value: T }\nfn f(x: Box<String>) -> Bool: x == Box{value: "s"}',
      [2002, 2001, 5206],
    ],
    [
      // Each member of the cycle is told: the struct's default and the constant.
      'struct Order { id: String, retries: Int = o.retries }\nconst o = Order{id: "o1"}',
      [5112, 5027],
    ],
    ['struct Order { id: String, retries: Int = o }\nconst o = Order{id: "o1"}', [5112, 5027]],
    [
      'struct Counter:\n  next =(c: Counter) -> Int: 1\nimport fn m() -> Int:\n  const c = Counter{}\n  1',
      [5112, 5220, 2001, 2001, 2001, 2008, 5027, 2008, 2013],
    ],
    [
      // A member union holding a shape: its judge waited on a variable nothing binds.
      'trait Node { fn Self.make(seed: Int) -> Self }\nstruct Group<S: in { [_]: Node }> { fields: S }\nfn g(x: Group<{}>) -> Int: 0',
      [5148],
    ],
  ])('reports what it once crashed or hung on: %s', (text, codes) => {
    expect(reported(text).codes).toEqual(codes);
  });

  it('reports only the parser on a constant whose value is left out, read or not', () => {
    expect(reported('const one: (Int,) =\n').codes).toEqual([2010]);
    expect(reported('const one: (Int,) =\nconst back: Int = one').codes).toEqual([2010]);
  });

  it.each([
    'type A = B\ntype B = A\n',
    'trait Show { fn show(self: Self) -> String }\nfn f<T: Show>(t: T, s: any(Show)) -> String: t.show()\n',
  ])('reports alike in whatever order its types are asked: %#', (text) => {
    expect(reportedAskedBackwards(text)).toEqual(reported(text));
  });

  it.each([
    {
      name: 'a trait-object case inferring one trait among two',
      text: 'trait Source<T> { fn read(self: Self) -> T }\ntrait Flag { fn flag(self: Self) -> Bool }\ntype Element<D> = match D:\n  case any(Source<infer T> & Flag): T\n  case _: String\nfn f(x: Element<any(Source<Int> & Flag)>) -> Int: x\n',
      codes: [],
    },
    {
      name: "an associated type's bound naming it through Self",
      text: 'trait Link { type Child: Link & { next: Self.Child } }\n',
      codes: [],
    },
    {
      name: 'a struct constraint entry naming its associated type through Self',
      text: 'trait Link { type Child: { inner: { next: Self.Child } } }\n',
      codes: [],
    },
    {
      name: "two associated types' bounds naming each other through Self",
      text: 'trait Pair:\n  type X: { y: Self.Y }\n  type Y: { x: Self.X }\n',
      codes: [],
    },
    {
      // Here and below, one diagnostic per cycle: the read that needs the bound says nothing more.
      name: "an associated type's bound reading its own bound",
      text: 'trait Link { type Child: Link & { next: Self.Child.Child } }\n',
      codes: [5137],
    },
    {
      name: "a struct bound reading its own parameter's field",
      text: 'fn g<S: { a: Int, b: S["a"] }>(s: S) -> Int: 0\n',
      codes: [5137],
    },
    {
      name: "a struct bound reading its own parameter's keys",
      text: 'fn g<T: { a: keyof(T) }>(t: T) -> Int: 0\n',
      codes: [5137],
    },
    {
      // A bound written with a mistake reads alike: its fields are the error type.
      name: 'a field read through a struct bound whose other fields are a mistake',
      text: 'fn g<S: { [_]: Undeclared }>(s: S) -> S["a"]: s.a\n',
      codes: [4000],
    },
    {
      name: 'a field read through two keys of a struct bound whose other fields are a mistake',
      text: 'fn g<S: { [_]: Undeclared }>(s: S) -> S["a"]["b"]: s.a.b\n',
      codes: [4000],
    },
    {
      // Q163: what is read through a bound reported as a cycle says nothing more, keys included.
      name: "keys of an associated type whose bound is a cycle's mistake",
      text: 'trait Link { type Child: Link & { next: Self.Child.Child } }\nfn f<L: Link>(l: L) -> L.Child["x"]: l\n',
      codes: [5137],
    },
    {
      name: "keys of an associated type whose bound reads its own bound's keys",
      text: 'trait T { type A: { x: Self.A.A } }\nfn f<L: T>(l: L) -> L.A["x"]: l\n',
      codes: [5137],
    },
    {
      name: "keyof an associated type whose bound is a cycle's mistake",
      text: 'trait Link:\n  type Child: Link & { next: Self.Child.Child }\n  type K: { k: keyof(Self.Child) }\n',
      codes: [5137],
    },
    {
      name: "a key given where keyof reads an associated type whose bound is a cycle's mistake",
      text: 'trait Link { type Child: Link & { next: Self.Child.Child } }\nfn f<X: Link>(l: X) -> keyof(X.Child): "next"\n',
      codes: [5137],
    },
    {
      name: "a key read where keyof reads an associated type whose bound is a cycle's mistake",
      text: 'trait Link { type Child: Link & { next: Self.Child.Child } }\nfn f<X: Link>(k: keyof(X.Child)) -> Int: k\n',
      codes: [5137],
    },
    {
      // Pre-existing (5001 at 5e90c7a2c): an index expression on a mistaken bound falls to the `[]` operator.
      name: 'an index expression on a value of a struct bound whose other fields are a mistake',
      text: 'fn f<S: { [_]: Undeclared }>(s: S) -> Int: s["a"]\n',
      codes: [4000],
    },
    {
      // Pre-existing (5001 at 5e90c7a2c): `l["a"]` is silent here, `l[1]` is not.
      name: "an index of a number through an associated type whose bound is a cycle's mistake",
      text: 'trait Link { type Child: Link & { next: Self.Child.Child } }\nfn f<X: Link>(l: X.Child) -> Int: l[1]\n',
      codes: [5137],
    },
    ...['{ [_]: Int } & { [_]: Undeclared }', '{ [_]: Undeclared } & { [_]: Int }'].map(
      (bound) => ({
        name: `a field read through a mistaken bound beside another, in either order: ${bound}`,
        text: `fn g<S: ${bound}>(s: S) -> S["a"]: s.a\n`,
        codes: [4000],
      }),
    ),
    {
      // Control: silence is only for what a reported mistake explains.
      name: 'a key no field of an ordinary struct bound has',
      text: 'fn g<S: { x: Int }>(s: S) -> S["nope"]: s.x\n',
      codes: [5161],
    },
    {
      name: 'an associated type no trait of an ordinary bound requires',
      text: 'trait Show { fn show(self: Self) -> String }\nfn f<T: Show>(t: T) -> T.Missing: t\n',
      codes: [5132],
    },
    {
      // A cycle's report is one diagnostic among its members' own, which stay.
      name: 'an alias cycle beside a wrong argument count',
      text: 'type Id<T> = T\ntype A = Id<A, Int>\n',
      codes: [5020, 5106],
    },
    {
      name: 'a struct bound cycle beside a wrong argument count',
      text: 'fn g<S: { a: Int, b: Array<S["a"], Int> }>(s: S) -> Int: 0\n',
      codes: [5020, 5137],
    },
    {
      name: 'a struct bound naming its own parameter whole',
      text: 'fn g<T: { next: T? }>(t: T) -> Int: 0\n',
      codes: [],
    },
    {
      name: "a trait bound needing its own parameter's bound",
      text: 'trait Into<X> { fn into(self: Self) -> X }\nfn g<T: Into<any(Into<T>) | T>>(t: T) -> Int: 0\n',
      codes: [5137],
    },
  ])('checks a declaration reading itself: $name', ({ text, codes }) => {
    expect(reportedCodes(text)).toEqual(codes);
  });

  describe('a type match inferring one trait among two of an `any` type (B188)', () => {
    const matching = (pattern: string) =>
      `trait Source<T> { fn read(self: Self) -> T }\ntrait Flag { fn flag(self: Self) -> Bool }\ntype Element<D> = match D:\n  case any(${pattern}): T\n  case _: String\nfn f(x: Element<any(Source<Int> & Flag)>) -> Int: x\n`;

    it.each(['Source<infer T> & Flag', 'Flag & Source<infer T>'])(
      'is total in whichever order the traits are written: %s',
      (pattern) => {
        expect(unexplainedErrorTypes(matching(pattern))).toEqual([]);
      },
    );

    // §8.3: an `any` type's traits are a set, so the pattern matches in either order.
    it('matches the same in either order', () => {
      expect(reportedCodes(matching('Flag & Source<infer T>'))).toEqual(
        reportedCodes(matching('Source<infer T> & Flag')),
      );
    });
  });

  it.each([
    'struct Box<T> { value: T }\nstruct Tree { value: Box<Int> }\ntype TreeData<D> = match D:\n  case Box<infer T[: T\n  case {}: { [F in keyof(D)]: TreeData<D[F]> }\nfn sum(t: TreeData<Tree>) -> Int: 1\n',
    // A comment cuts the line, so the rest of the function joins `S`'s own bound.
    readFileSync(
      corpusFile('11-control-flow-and-patterns/02-field-loops/loops-comprehensions-rest.ista'),
      'utf8',
    ).replace('fn collect<S: {', 'fn collect<S: { # c'),
  ])('explains a broken declaration reading itself: %#', (text) => {
    expect(unexplainedErrorTypes(text)).toEqual([]);
  });

  it.each(
    selfReadingPositions.flatMap((position) =>
      selfReadingForms.map((form) => ({ name: `${position.name}: ${form}`, position, form })),
    ),
  )('explains a declaration reading itself at $name', ({ position, form }) => {
    const text = `${selfReadingPrelude}${position.declaration(form.replaceAll('P', position.self))}\n`;
    expect(unexplainedErrorTypes(text)).toEqual([]);
  });

  it('closes no requirement on a type in error, which an analysis summing a call up still reaches', () => {
    // A field loop calling `S[K].make` where a shape names a type no declaration gives (the error
    // type), and a call instantiating it: the requirement stays open, as nothing runs it.
    const text = [
      'trait Node { fn Self.make(seed: Int) -> Self }',
      'fn tagged<S: { id: exactly Tag, [_]: Node }>(seed: Int) -> S:',
      '  struct{for K in keyof(S): [K]: S[K].make(seed)}',
      '  const company: Company = tagged(7)',
    ].join('\n');
    expect(unexplainedErrorTypes(text)).toEqual([]);
  });

  it('never throws on broken programs', { timeout: slowTestTimeout }, () => {
    fc.assert(
      fc.property(brokenText([subsetSource, ...corpusTexts, ...modules]), (text) => {
        expect(unexplainedErrorTypes(text)).toEqual([]);
      }),
      { numRuns: 300 },
    );
    // Each run checks a program whole, static lifetimes' summaries included.
  });
});
