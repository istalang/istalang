/**
 * The new condition spellings by what a program does with them (proposal 22, Rules 1–3, 5, 7),
 * beside the old ones until the migration flips them: each case writes a program and holds the
 * codes the checker reports for it, the spec row it comes from named in its title. Cases of
 * `conditions.test.ts` are not repeated here.
 *
 * `describe('rows later phases build')` holds the spec rows phase 5a leaves to a named later phase
 * (docs/work/type-conditions/phases.md), each as `it.fails`: it passes while the row is unbuilt,
 * and fails the moment it is built, the cue to turn it into an `it`.
 */

import { describe, expect, it } from 'vitest';
import { reportedAt } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const {
  alternativeOfOneType,
  boundToOneType,
  exactlyOnBinder,
  notExtendable,
  openEntryGiven,
  packConstrained,
  severalOtherFields,
  shapeAsType,
  typeMismatch,
  unmetCondition,
} = checkerDiagnostics;

describe('every declaration site takes the new spellings (Rule 2)', () => {
  it.each([
    'struct W<T: Named> { t: T }',
    'struct W<T extends Point> { t: T }',
    'struct W<T within Status> { t: T }',
    'type Al<T: Named> = Array<T>',
    'type Al<T extends Point> = Array<T>',
    'extern struct Ex<T: Named> {}',
    'trait Tr<T extends Point>:\n  fn go(self: Self, t: T) -> Int',
    'shape Sh<T: Named> { v: T }',
    'shape Sh<T extends Point> { v: T }',
    'trait Holds:\n  type Key within Status\n  type Other: Status\n  type Third: Named\n  type Fourth extends Point\n  type Fifth in Status',
  ])('accepts %s', (declaration) => {
    expect(codesOf(declaration)).toEqual([]);
  });

  it('refuses `exactly` on an associated type, as on a parameter', () => {
    expect(codesOf('trait Holds:\n  type Key exactly Int')).toEqual([exactlyOnBinder.code]);
  });

  it.each(['fn f<...A: Named>(a: A) -> Int: 0', 'fn f<...A extends Named>(a: A) -> Int: 0'])(
    'keeps a pack without a condition: %s',
    (line) => {
      expect(codesOf(line)).toEqual([packConstrained.code]);
    },
  );
});

describe('`extends`, `within`, `exactly` and `shape` stay usable as names (Rule 2, Rule 1)', () => {
  it.each([
    'fn f(within: Int, exactly: Int, extends: Int, shape: Int) -> Int: within + exactly + extends + shape',
    'fn main() -> Int:\n  const exactly = 1\n  const within = exactly\n  const extends = within\n  const shape = extends\n  shape',
    'struct S { shape: Int, within: Int, exactly: Int, extends: Int }\nfn f(s: S) -> Int: s.shape + s.within + s.exactly + s.extends',
    'fn shape() -> Int: 1\nfn main() -> Int: shape()',
  ])('reads %s', (program) => {
    expect(codesOf(program)).toEqual([]);
  });
});

describe('a shape declared in another module (Rule 1)', () => {
  const files = { a: 'shape Priced { price: Int }\n' };
  const check = (main: string) => reportedAt('main.ista', { 'main.ista': main, ...files }).codes;
  const using = "import * as a from './a'\nstruct It { price: Int }\n";

  it('is met through its import, and read by its entries', () => {
    expect(
      check(`${using}fn f<S: a.Priced>(s: S) -> Int: s.price\nfn main() -> Int: f(It{price: 1})\n`),
    ).toEqual([]);
  });

  it('is no type through its import either', () => {
    expect(check(`${using}fn f(x: a.Priced) -> Int: 0\n`)).toEqual([shapeAsType.code]);
  });
});

describe('a shape entry is a condition on its field, and a shape names one rest (Rule 5)', () => {
  // P22 Rule 5: "`s.x = 0` needs `x: exactly Int`, and the error under `x: Int` suggests it".
  it('writes through `exactly`, and suggests it under a bare entry', () => {
    expect(codesOf('fn f<S: { x: exactly Int }>(s: &S): s.x = 0')).toEqual([]);
    expect(codesOf('fn f<S: { x: Int }>(s: &S): s.x = 0')).toEqual([openEntryGiven.code]);
    expect(codesOf('fn f<S: { x: Int }>(s: &S): s.x += 1')).toEqual([openEntryGiven.code]);
    expect(codesOf('fn f<S: { i: { n: Int } }>(s: &S): s.i.n = 0')).toEqual([openEntryGiven.code]);
  });

  it('suggests no `exactly` the value would not meet', () => {
    expect(codesOf('fn f<S: { x: Int }>(s: &S): s.x = "a"')).toEqual([typeMismatch.code]);
  });

  it('takes every relation after its colon', () => {
    expect(
      codesOf(
        'fn f<S: { x: within Int, y: exactly String, z: extends Point, w: in Status, v: Named }>(s: S) -> Int: 0',
      ),
    ).toEqual([]);
  });

  it('meets `[_]` by every field the others do not name', () => {
    const rest = 'fn f<S: { x: Int, [_]: Int }>(s: S) -> Int: 0';
    expect(codesOf(rest, 'fn main() -> Int: f(Point{x: 1, y: 2})')).toEqual([]);
    expect(codesOf(rest, 'fn main() -> Int: f(Label{title: "a"})')).toEqual([unmetCondition.code]);
  });

  it('refuses a second `[_]`', () => {
    expect(codesOf('fn f<S: { [_]: Int, [_]: Int }>(s: S) -> Int: 0')).toEqual([
      severalOtherFields.code,
    ]);
  });

  it('accepts a struct whose field is narrower than the entry', () => {
    expect(
      codesOf(
        'struct Narrow { x: 1 }',
        'fn f<S: { x: Int }>(s: S) -> Int: 0',
        'fn main() -> Int: f(Narrow{x: 1})',
      ),
    ).toEqual([]);
  });

  it('is open in width, and met by an anonymous struct too', () => {
    expect(
      codesOf(
        'fn f<S: { x: Int }>(s: S) -> Int: s.x',
        'fn main() -> Int:\n  f(Point3{x: 1, y: 2, z: 3})\n  f(struct{x: 1, y: 2})',
      ),
    ).toEqual([]);
  });
});

describe('a struct type as a shape: its own fields, one level (Rule 1, decision 28)', () => {
  it('reads an alias as what it names', () => {
    expect(codesOf('fn f<T extends Pt>(t: T) -> Int: t.x')).toEqual([]);
  });

  it('substitutes the struct type’s arguments', () => {
    const f = 'fn f<T extends Gen<Int>>(t: T) -> Int: 0';
    expect(codesOf(f, 'fn main() -> Int: f(Gen{a: 1, b: 2})')).toEqual([]);
    expect(codesOf(f, 'fn main() -> Int: f(Gen{a: "x", b: "y"})')).toEqual([unmetCondition.code]);
  });

  it('keeps a field’s type a type: `extends Line` asks for `Point` fields, not their fields', () => {
    expect(
      codesOf(
        'fn f<T extends Line>(t: T) -> Int: 0',
        'struct Wide { a: Point3, b: Point3 }',
        'fn main() -> Int: f(Wide{a: Point3{x: 1, y: 2, z: 3}, b: Point3{x: 1, y: 2, z: 3}})',
      ),
    ).toEqual([unmetCondition.code]);
  });

  it('opens a field by naming it a shape: `{ a: extends Point }`', () => {
    expect(
      codesOf(
        'fn f<T: { a: extends Point }>(t: T) -> Int: t.a.x',
        'struct Wide { a: Point3 }',
        'fn main() -> Int: f(Wide{a: Point3{x: 1, y: 2, z: 3}})',
      ),
    ).toEqual([]);
  });

  it('refuses a union, whatever its members, and a non-struct, for a shape', () => {
    const f = 'fn f<S: { x: Int }>(s: S) -> Int: 0';
    expect(codesOf(f, 'fn g(a: Point3 | Pixel) -> Int: f(a)')).toEqual([unmetCondition.code]);
    expect(codesOf(f, 'fn g(a: Int) -> Int: f(a)')).toEqual([unmetCondition.code]);
    expect(codesOf(f, 'fn g(a: Array<Int>) -> Int: f(a)')).toEqual([unmetCondition.code]);
  });

  it('refuses a struct type given for a struct type’s `within`, as `f<Pixel>` is (decision 31)', () => {
    expect(
      codesOf(
        'fn f<T: struct { x: Int, y: Int }>(p: T) -> Int: 0',
        'fn g(p: Pixel) -> Int: f<Pixel>(p)',
      ),
    ).toEqual([unmetCondition.code]);
  });

  it('refuses `extends` of a union holding a type, naming the alternative', () => {
    expect(codesOf('fn f<T extends Point | None>(t: T) -> Int: 0')).toEqual([notExtendable.code]);
  });
});

describe('a type `match` case in the new spellings reduces as the old ones do (Rule 7)', () => {
  const reduces = (cases: string, uses: string) =>
    codesOf(`type M<T> = match T:\n${cases}\n  case _: 0`, `fn main() -> Int:\n${uses}\n  0`);

  it('reads `extends`, `within`, `exactly` and `in` by their relation', () => {
    expect(
      reduces(
        '  case extends Point: 1\n  case in Status: 4\n  case within Int: 2\n  case exactly String: 3',
        '  const a: M<Point3> = 1\n  const b: M<Int> = 2\n  const c: M<String> = 3\n  const d: M<"draft"> = 4\n  const e: M<Bool> = 0',
      ),
    ).toEqual([]);
  });

  it.each([
    [
      'extends opens the fields: not Point3 as 0',
      '  case extends Point: 1',
      'const a: M<Point3> = 0',
    ],
    ['within refuses what is not inside', '  case within Int: 1', 'const a: M<String> = 1'],
    ['exactly refuses a literal for its base', '  case exactly String: 1', 'const a: M<"a"> = 1'],
  ])('%s', (_, cases, use) => {
    expect(reduces(cases, `  ${use}`)).toEqual([typeMismatch.code]);
  });

  it('reads `or` and `and` between relations', () => {
    expect(
      reduces(
        '  case extends Named or extends Point: 1',
        '  const a: M<Label> = 1\n  const b: M<Point3> = 1\n  const c: M<Int> = 0',
      ),
    ).toEqual([]);
  });

  it('refuses an operand of the wrong kind in a case, as in a binder', () => {
    expect(reduces('  case extends Status: 1', '')).toEqual([notExtendable.code]);
  });
});

describe('a pack and a case subject (Rules 2, 3)', () => {
  // P22 Rule 2: "a pack (`...A`) takes no condition".
  it.each(['within Status', 'in Status'])('refuses `...A %s`', (condition) => {
    expect(codesOf(`fn f<...A ${condition}>(a: A) -> Int: 0`)).toEqual([packConstrained.code]);
  });

  // P22 Rule 3 (spellings): "`case _ extends C:` ... accepted".
  it('accepts `case _ extends C:`', () => {
    expect(codesOf('type M<T> = match T:\n  case _ extends Point: 1\n  case _: 2')).toEqual([]);
  });
});

describe('parentheses group conditions (Rule 2)', () => {
  // P22 Rule 2: "`and` binds tighter than `or` ... and parentheses group".
  it('accepts a group `and` joins', () => {
    expect(
      codesOf('fn f<T: (extends Named or extends Point) and within Status>(t: T) -> Int: 0'),
    ).toEqual([]);
  });

  it('distributes `and` over a group’s `or`', () => {
    const f = 'fn f<T: (within Int or within String) and within Int?>(t: T) -> Int: 0';
    expect(codesOf(f, 'fn g() -> Int: f(1)')).toEqual([]);
    expect(codesOf(f, 'fn g() -> Int: f("a")')).toEqual([unmetCondition.code]);
  });

  // P22 Rule 2: an alternative without its `in` is an error, wherever the `or` is written.
  it('refuses `in` inside a grouped `or`', () => {
    expect(
      codesOf('fn f<T: extends Named and (in Status or within String)>(t: T) -> Int: 0'),
    ).toEqual([alternativeOfOneType.code]);
  });

  it.each(['(Int | None)?', '(Int, String)', '(Status)'])(
    'reads parentheses around a type as the type’s: %s',
    (type) => {
      expect(codesOf(`fn f<T: ${type}>(t: T) -> Int: 0`)).toEqual([]);
    },
  );
});

// P22 Rule 3: "A `within` bound with no narrower type than its operand but `Never`, as `T: Point` for
// a non-generic declared `Point`, gets a hint suggesting the plain parameter type `p: Point`, or
// `T extends Point`".
describe('a `within` bound only its own type meets (Rule 3)', () => {
  it.each(['T: Point', 'T within Point', 'T: Pt'])('warns of %s', (parameter) => {
    expect(codesOf(`fn f<${parameter}>(t: T) -> Int: 0`)).toEqual([boundToOneType.code]);
  });

  it.each([
    'T extends Point',
    'T: Point?',
    'T: Box<Int>',
    'T: Status',
    'T: Point and Named',
    'T: Lease',
  ])('leaves %s', (parameter) => {
    expect(codesOf(`fn f<${parameter}>(t: T) -> Int: 0`)).toEqual([]);
  });
});

// P22 Rule 1: a shape "may name `Self`, the type meeting it (`next: Self?`)"; Rule 5: `shape List { next: Self? }`.
describe('a shape names `Self`, the struct type meeting it (Rule 1)', () => {
  const chain = ['shape Chain { next: Self? }', 'struct Stray { next: Link? }'];

  it('accepts `Self` in a shape', () => {
    expect(codesOf('shape Chain { next: Self? }')).toEqual([]);
  });

  it('is met by a struct whose field is its own type, and no other', () => {
    const f = 'fn f<T extends Chain>(t: T) -> Int: 0';
    expect(codesOf(...chain, f, 'fn g() -> Int: f(Link{next: none})')).toEqual([]);
    expect(codesOf(...chain, f, 'fn g() -> Int: f(Stray{next: none})')).toEqual([
      unmetCondition.code,
    ]);
  });

  it('stands for the type parameter meeting it', () => {
    const exact = 'shape Exact { next: exactly Self? }';
    expect(
      codesOf(exact, 'fn f<T extends Exact>(t: &T) -> T?:\n  t.next = none\n  t.next'),
    ).toEqual([]);
    expect(codesOf(exact, 'fn f<T extends Exact>(t: T) -> Int: t.next')).toEqual([
      typeMismatch.code,
    ]);
  });

  it('is its field’s type in another shape’s entry', () => {
    const f = 'fn f<T extends { link: extends Chain }>(t: T) -> Int: 0';
    const holds = (field: string) => `fn g() -> Int: f(struct{link: ${field}{next: none}})`;
    expect(codesOf(...chain, f, holds('Link'))).toEqual([]);
    expect(codesOf(...chain, f, holds('Stray'))).toEqual([unmetCondition.code]);
  });

  it('is unknown outside a trait or a shape', () => {
    expect(codesOf('struct Loose { next: Self? }')).not.toEqual([]);
  });
});

describe('rows later phases build', () => {
  // Phase 6 (Q205). P22 Rule 5: "`S: { next: S? }` is a list, `s.next` an `S?`; `shape List { next: Self? }` names it".
  it.fails('reads a field through an entry naming its subject', () => {
    expect(codesOf('fn h<S: { next: S? }>(s: S) -> S?: s.next')).toEqual([]);
    expect(codesOf('shape List { next: Self? }', 'fn h<S: List>(s: S) -> S?: s.next')).toEqual([]);
  });

  // Phase 6. P22 Rule 3: "`Point3 | None` meets `None or extends Point`": a union is met member by member.
  it.fails('meets a union condition member by member', () => {
    expect(
      codesOf(
        'fn f<T: None or extends Point>(t: T) -> Int: 0',
        'fn g(a: Point3 | None) -> Int: f(a)',
      ),
    ).toEqual([]);
  });

  // Phase 6. P22 Rule 5: "in a condition's operand ... a struct type's field also takes a condition":
  // `T: struct { x: Int, y: exactly Int? }`.
  it.fails('takes a condition at a struct type’s field inside a condition', () => {
    expect(codesOf('fn f<T: struct { x: Int, y: exactly Int? }>(t: T) -> Int: 0')).toEqual([]);
  });

  // Phase 6. P22 Rule 1 / decision 32: nested braces, type arguments included, take the condition site's
  // kind: `T: Box<{ x: Int }>` is a `Box` of some struct with `x`.
  it.fails('reads braces in a type argument of a condition as a shape', () => {
    expect(
      codesOf(
        'fn f<T: Box<{ x: Int }>>(t: T) -> Int: 0',
        'fn g() -> Int: f(Box{v: Point{x: 1, y: 2}})',
      ),
    ).toEqual([]);
  });

  // Phase 6. P22 Rule 7: "every type position in a pattern takes a condition: `case Box<within Int?>:`,
  // `case (within Int, exactly String):`".
  it.fails('takes a keyword condition at a nested pattern position', () => {
    expect(
      codesOf(
        'type M<T> = match T:\n  case Box<within Int?>: 1\n  case (within Int, exactly String): 2\n  case _: 3',
      ),
    ).toEqual([]);
  });

  // Phase 6. P22 Rule 2: "`_` is an unnamed type the checker finds": `T: struct { x: Int, y: _ }`.
  it.fails('takes `_` as an unnamed type in a condition', () => {
    expect(codesOf('fn f<T: struct { x: Int, y: _ }>(t: T) -> Int: 0')).toEqual([]);
  });
});
