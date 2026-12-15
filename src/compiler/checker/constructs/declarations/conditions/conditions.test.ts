/**
 * The new spellings of conditions (proposal 22, Rules 1–3, 5), beside the old ones until the
 * migration flips them: each keyword takes its kind of operand, the bare form reads by what it
 * names, `extends` reads a struct type's shape, a `shape` declaration names one, and what no type
 * with values meets is refused. Each row of the proposal's behaviour table phase 5a builds is a
 * case here, by the diagnostic it gives or the program it accepts; `_` and conditions at nested
 * positions are later phases'.
 */

import { describe, expect, it } from 'vitest';
import { binderDiagnostics } from '../../../../binder/diagnostics.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { codesOf, spansOf } from './conditions.test-kit.ts';

const {
  alternativeOfOneType,
  boundToOneType,
  conditionAsType,
  conditionEntryInStructType,
  conditionInMemberUnion,
  exactlyOnBinder,
  fieldsOfHandle,
  mappedEntryInShape,
  nonExhaustiveMatch,
  notConforming,
  notExtendable,
  shapeAsType,
  shapeCycle,
  uninhabitedCondition,
  unionForMember,
  unmetCondition,
  withinAsValue,
  withinMatched,
} = checkerDiagnostics;

describe('a keyword takes its kind of operand (Rule 3)', () => {
  it.each([
    ['fn f<T extends Status>(t: T) -> Int: 0', notExtendable.code],
    ['fn f<T extends Int>(t: T) -> Int: 0', notExtendable.code],
    ['fn f<T extends Point | None>(t: T) -> Int: 0', notExtendable.code],
    ['fn f<T within Named>(t: T) -> Int: 0', conditionAsType.code],
    ['fn f<T extends Lease>(t: T) -> Int: 0', fieldsOfHandle.code],
    ['fn f<P, T extends P>(t: T) -> Int: 0', notExtendable.code],
  ])('refuses %s', (line, code) => {
    expect(codesOf(line)).toEqual([code]);
  });

  it.each([
    ['extends Missing', binderDiagnostics.undeclared.code],
    ['within Named', conditionAsType.code],
    ['within Missing', binderDiagnostics.undeclared.code],
  ])('reports `%s` where it is written, and nothing more at a call', (condition, code) => {
    expect(codesOf(`fn f<T: ${condition}>(t: T) -> Int: 0`, 'fn g() -> Int: f("x")')).toEqual([
      code,
    ]);
  });

  it('refuses a trait after `exactly`, which a binder takes no more than a type', () => {
    expect(codesOf('fn f<T: exactly Named>(t: T) -> Int: 0')).toEqual([
      conditionAsType.code,
      exactlyOnBinder.code,
    ]);
  });

  it.each([
    'fn f<T extends Named>(t: T) -> String: t.name()',
    'fn f<T extends Point>(t: T) -> Int: t.x',
    'fn f<T extends Point & Named>(t: T) -> Int: t.x',
    'fn f<T within Status>(t: T) -> Int: 0',
    'fn f<T: None or extends Point>(t: T) -> Int: 0',
    'fn f<T: extends Named>(t: T) -> String: t.name()',
  ])('accepts %s', (line) => {
    expect(codesOf(line)).toEqual([]);
  });
});

describe('the bare form reads by what it names (Rule 3)', () => {
  it.each([
    ['a trait, as extends', 'fn f<T: Named>(t: T) -> String: t.name()', 'f(Label{title: "a"})'],
    ['a type, as within', 'fn f<T: Status>(t: T) -> Int: 0', 'f<"draft">("draft")'],
    ['braces, as a shape', 'fn f<T: { x: Int }>(t: T) -> Int: t.x', 'f(Point3{x: 1, y: 2, z: 3})'],
    [
      'a type beside a trait',
      'fn f<T: Label & Named>(t: T) -> String: t.name()',
      'f(Label{title: "a"})',
    ],
    [
      'a trait taking Self by default, beside braces, by the braces',
      'fn f<T: Comparable or { y: Int }>(t: T) -> Int: 0',
      'f(Point{x: 1, y: 2})',
    ],
    [
      'a trait taking Self by default, beside braces, by the trait',
      'fn f<T: Comparable or { y: Int }>(t: T) -> Int: 0',
      'f(1)',
    ],
  ])('reads %s', (_, declaration, call) => {
    expect(codesOf(declaration, `fn main() -> Int:\n  ${call}\n  0`)).toEqual([]);
  });

  it('reads a struct type as within, warning that only it meets it', () => {
    const f = 'fn f<T: Point>(t: T) -> Int: 0';
    expect(codesOf(f, 'fn main() -> Int: f(Point{x: 1, y: 2})')).toEqual([boundToOneType.code]);
  });

  it('refuses a type outside the one it reads `within`', () => {
    expect(codesOf('fn f<T: Status>(t: T) -> Int: 0', 'fn main() -> Int: f<Int>(1)')).toEqual([
      unmetCondition.code,
    ]);
  });

  it("reads `extends` of a struct type as its fields, open: Point3 qualifies for Point's", () => {
    expect(
      codesOf(
        'fn f<T extends Point>(t: T) -> Int: t.x + t.y',
        'fn main() -> Int: f(Point3{x: 1, y: 2, z: 3})',
      ),
    ).toEqual([]);
  });
});

describe('a shape declaration (Rule 1)', () => {
  const priced = 'shape Priced { price: Int }';

  it('is met by a struct storing its fields, read by its entries', () => {
    expect(
      codesOf(
        priced,
        'struct Item { price: Int, sku: String }',
        'fn cost<S: Priced>(s: S) -> Int: s.price',
        'fn main() -> Int: cost(Item{price: 1, sku: "a"})',
      ),
    ).toEqual([]);
  });

  it("refuses a struct without the shape's fields", () => {
    expect(
      codesOf(
        priced,
        'fn cost<S: Priced>(s: S) -> Int: 0',
        'fn main() -> Int: cost(Label{title: "a"})',
      ),
    ).toEqual([unmetCondition.code]);
  });

  it('takes type arguments, as its entries name them', () => {
    expect(
      codesOf(
        'shape Holding<V> { value: V }',
        'struct IntBox { value: Int }',
        'fn get<S: Holding<Int>>(s: S) -> Int: s.value',
        'fn main() -> Int: get(IntBox{value: 1})',
      ),
    ).toEqual([]);
  });

  it('is no type: a value typed by one is refused', () => {
    expect(codesOf(priced, 'fn f(p: Priced) -> Int: 0')).toEqual([shapeAsType.code]);
  });

  it('may not ask for itself', () => {
    expect(codesOf('shape Loop { next: Loop }')).toEqual([shapeCycle.code]);
  });
});

describe('braces by their site (decision 32)', () => {
  it('refuses a mapped entry in a shape', () => {
    expect(codesOf('fn f<S, T: { [F in keyof(S)]: Int }>(t: T) -> Int: 0')).toEqual([
      mappedEntryInShape.code,
    ]);
  });

  it("refuses a shape's entries in a struct type", () => {
    expect(codesOf('fn f(p: { x: Int, [_]: Int }) -> Int: 0')).toEqual([
      conditionEntryInStructType.code,
    ]);
  });

  it('refuses a condition where `in` takes the union to choose a member of, once', () => {
    const lines = [
      'trait Node { fn Self.make(seed: Int) -> Self }',
      'struct Group<S: in { [_]: Node }> { fields: S }',
      'fn make<S in { [_]: Node }>(s: S) -> Int: 0',
      'fn use(g: Group<{}>) -> Int: make(struct{})',
    ];
    expect(codesOf(...lines)).toEqual([conditionInMemberUnion.code]);
    expect(spansOf(...lines)).toEqual(['{ [_]: Node }', '{ [_]: Node }']);
  });

  it('reads a struct type where `struct` is written, and a shape where it is not', () => {
    expect(
      codesOf(
        'fn exact<T: struct { x: Int, y: Int }>(t: T) -> Int: 0',
        'fn open<T: { x: Int }>(t: T) -> Int: 0',
        'fn main() -> Int:\n  open(Point{x: 1, y: 2})\n  exact(struct{x: 1, y: 2})\n  0',
      ),
    ).toEqual([]);
  });
});

describe('what a condition may join (Rule 2)', () => {
  it.each([
    ['fn f<S in Status or in Int>(s: S) -> Int: 0', alternativeOfOneType.code],
    ['fn f<T: struct { x: Int } & struct { y: Int }>(t: T) -> Int: 0', uninhabitedCondition.code],
    ['fn f<T: { x: Int } & { x: String }>(t: T) -> Int: 0', uninhabitedCondition.code],
    ['fn f<T exactly Int>(t: T) -> Int: 0', exactlyOnBinder.code],
    [
      'type K<T> = match T:\n  case infer V exactly Int or exactly String: V\n  case _: Never',
      alternativeOfOneType.code,
    ],
  ])('refuses %s', (line, code) => {
    expect(codesOf(line)).toEqual([code]);
  });

  it('accepts `in` beside a trait', () => {
    expect(codesOf('fn f<S in Status and Named>(s: S) -> Int: 0')).toEqual([]);
  });
});

describe('only a struct type meets a shape (option b)', () => {
  const holdingX = 'fn f<S: { x: Int }>(s: Array<S>) -> Int: 0';

  it.each([
    ['Never', holdingX, 'f<Never>([])'],
    ['a union of structs', holdingX, 'f<Point3 | Pixel>([])'],
    [
      'a union of structs beside None',
      'fn f<S: { x: Int } | None>(s: Array<S>) -> Int: 0',
      'f<Point3 | Pixel | None>([])',
    ],
  ])('refuses %s', (_, declaration, call) => {
    expect(codesOf(declaration, `fn main() -> Int: ${call}`)).toEqual([unmetCondition.code]);
  });

  it('accepts an anonymous struct holding the fields', () => {
    expect(
      codesOf('fn f<S: { x: Int }>(s: S) -> Int: s.x', 'fn main() -> Int: f(struct { x: 1 })'),
    ).toEqual([]);
  });
});

describe("a shape's entries (Rule 5)", () => {
  it.each([
    ['a trait', 'fn f<S: { title: Stringable }>(s: S) -> Int: 0', 'Label'],
    ['the subject itself', 'fn f<S: { next: S? }>(s: S) -> Int: 0', 'Link'],
  ])('reads an entry naming %s', (_, declaration, argument) => {
    expect(codesOf(declaration, `fn g(a: ${argument}) -> Int: f(a)`)).toEqual([]);
  });
});

describe('a struct type is one type (Rule 3)', () => {
  it.each([
    [
      'a struct with more fields',
      'fn f<T: struct { x: Int }>(t: T) -> Int: 0',
      'f(Point3{x: 1, y: 2, z: 3})',
    ],
    [
      'a nominal struct',
      'fn f<T: struct { x: Int, y: Int }>(t: T) -> Int: 0',
      'f<Pixel>(Pixel{x: 1, y: 2})',
    ],
  ])('refuses %s', (_, declaration, call) => {
    expect(codesOf(declaration, `fn main() -> Int: ${call}`)).toEqual([unmetCondition.code]);
  });
});

describe("a case's alternatives find their own variables (Q186, decision 33)", () => {
  it('decides an alternative that binds none of another’s variables', () => {
    expect(
      codesOf(
        'type Kind<T> = match T:\n  case Box<_> or Int: Int\n  case _: String',
        'fn main() -> Int:\n  const n: Kind<Int> = 1\n  const s: Kind<Bool> = "a"\n  n',
      ),
    ).toEqual([]);
  });

  it('matches by whichever alternative binds its own variables', () => {
    expect(
      codesOf(
        'type Held<T> = match T:\n  case Box<infer V> or Array<infer V>: Int\n  case _: String',
        'fn main() -> Int:',
        '  const a: Held<Box<Bool>> = 1',
        '  const b: Held<Array<Bool>> = 2',
        '  const c: Held<Bool> = "c"',
        '  a + b',
      ),
    ).toEqual([]);
  });
});

describe('`within` and `in` mistaken for each other (Rule 6)', () => {
  it('refuses a union given for `in`, suggesting `within`', () => {
    expect(codesOf('struct E<K in Status> { k: K }', 'fn f(e: E<Status>) -> Int: 0')).toEqual([
      unionForMember.code,
    ]);
  });

  it('refuses a `within` parameter read as a value, suggesting `in`', () => {
    expect(codesOf('fn d<S: Status>() -> String: S')).toEqual([withinAsValue.code]);
    expect(codesOf('fn d<S in Status>() -> String: S')).toEqual([]);
  });

  it('refuses a `within` parameter in an exhaustive literal `match`, suggesting `in`', () => {
    const cases = ['  match s:', '    case "draft": 1', '    case "sent": 2'];
    expect(codesOf('fn d<S: Status>(s: S) -> Int:', ...cases)).toEqual([withinMatched.code]);
    expect(codesOf('fn d<S in Status>(s: S) -> Int:', ...cases)).toEqual([]);
  });

  it.each([
    ['an optional union', 'fn d<S: Status?>(s: S) -> Int:', ['"draft"', '"sent"', 'none']],
    ['`Bool`', 'fn d<S: Bool>(s: S) -> Int:', ['true', 'false']],
    ['an entry', 'fn d<T: { s: Status }>(t: T) -> Int:', ['"draft"', '"sent"'], 't.s'],
    [
      'an associated type',
      'trait HasK:\n  type K: Status\n  fn k(self: Self) -> Self.K\nfn d<T: HasK>(t: T) -> Int:',
      ['"draft"', '"sent"'],
      't.k()',
    ],
  ])('suggests `in` for %s whose bound the cases cover', (_kind, head, values, subject = 's') => {
    const cases = values.map((value, index) => `    case ${value}: ${index}`);
    expect(codesOf(head, `  match ${subject}:`, ...cases)).toEqual([withinMatched.code]);
  });

  it('takes an entry declared `in` as one member, its literal cases exhaustive', () => {
    const cases = ['  match t.s:', '    case "draft": 1', '    case "sent": 2'];
    expect(codesOf('fn d<T: { s: in Status }>(t: T) -> Int:', ...cases)).toEqual([]);
  });

  it('suggests nothing for type cases covering the bound', () => {
    const cases = ['  match s:', '    case Int: 1', '    case None: 0'];
    expect(codesOf('fn d<S: Int?>(s: S) -> Int:', ...cases)).not.toContain(withinMatched.code);
  });

  it('takes type cases covering the bound as exhaustive (B245)', () => {
    const cases = ['  match s:', '    case Int: 1', '    case None: 0'];
    expect(codesOf('fn d<S: Int?>(s: S) -> Int:', ...cases)).toEqual([]);
    const points = ['  match p:', '    case Point: 1', '    case None: 0'];
    expect(codesOf('fn e<P: Point?>(p: P) -> Int:', ...points)).toEqual([]);
    expect(codesOf('fn e<P: Point?>(p: P) -> Int:', '  match p:', '    case Point: 1')).toEqual([
      nonExhaustiveMatch.code,
    ]);
  });

  it.each([
    ['literal and type cases', ['"draft"', '"sent"', 'None'], []],
    ['type cases', ['String', 'None'], []],
    [
      'a literal after its base',
      ['String', '"draft"', 'None'],
      [checkerDiagnostics.unreachableCase.code],
    ],
  ])('reads %s over the bound they cover', (_kind, patterns, codes) => {
    const cases = patterns.map((pattern, index) => `    case ${pattern}: ${index}`);
    expect(codesOf('fn d<S: Status?>(s: S) -> Int:', '  match s:', ...cases)).toEqual(codes);
  });

  it('leaves a `within` parameter’s literal `match` ending with `case _`, or missing a member, as it was', () => {
    const head = ['fn d<S: Status>(s: S) -> Int:', '  match s:', '    case "draft": 1'];
    expect(codesOf(...head, '    case _: 2')).toEqual([]);
    expect(codesOf(...head)).toEqual([nonExhaustiveMatch.code]);
  });
});

describe('trait and shape arguments follow variance (decision 24)', () => {
  it('meets `Source<Int?>` by a type meeting `Source<Int>`, `Source` giving its argument', () => {
    const source = [
      'trait Source<T> { fn next(self: Self) -> T }',
      'struct S',
      'fn next(self: S) -> Int: 1',
    ];
    expect(
      codesOf(...source, 'fn f<T: Source<Int?>>(t: T) -> Int: 1', 'fn g() -> Int: f(S)'),
    ).toEqual([]);
    expect(
      codesOf(...source, 'fn f<T: Source<String>>(t: T) -> Int: 1', 'fn g() -> Int: f(S)'),
    ).toEqual([notConforming.code]);
  });

  it("varies a shape's parameter as its entries use it", () => {
    const keeps = 'shape Keeps<T> { v: T }';
    const wide = 'fn f<S: Keeps<Int?>>(s: S) -> Int: 1';
    expect(codesOf(keeps, wide, 'fn g<S: Keeps<Int>>(s: S) -> Int: f(s)')).toEqual([]);
    expect(
      codesOf(
        keeps,
        'fn f<S: Keeps<Int>>(s: S) -> Int: 1',
        'fn g<S: Keeps<Int?>>(s: S) -> Int: f(s)',
      ),
    ).toEqual([unmetCondition.code]);
  });
});
