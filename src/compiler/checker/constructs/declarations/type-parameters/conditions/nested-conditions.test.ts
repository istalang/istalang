/**
 * Conditions at the nested positions of a condition or a case's pattern (proposal 22, Rules 3, 5
 * and 7): each stands for an unnamed variable, bound by inclusion; a union is met member by member;
 * `infer` binds through a trait's arguments and, named in several `or` alternatives, as one variable
 * (decision 33).
 */

import { describe, expect, it } from 'vitest';
import { binderDiagnostics } from '../../../../../binder/diagnostics.ts';
import { reported } from '../../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const {
  conditionOutsideCondition,
  inferredOnOneSide,
  notConforming,
  typeMismatch,
  unmetCondition,
} = checkerDiagnostics;

/** A type `match` alias `P<C>` with `cases`, then `uses`. */
function matching(cases: readonly string[], ...uses: readonly string[]): readonly number[] {
  return codesOf(['type P<C> = match C:', ...cases.map((each) => `  ${each}`)].join('\n'), ...uses);
}

describe('a condition at a nested position (Rules 3 and 5)', () => {
  it.each([
    'fn f<T: struct { x: Int, y: exactly Int? }>(t: T) -> Int: 0',
    'fn f<T: struct { x: Int, y: _ }>(t: T) -> Int: 0',
    'fn f<T: Box<_>>(t: T) -> Int: 0',
    'fn f<T: (within Int?, String)>(t: T) -> Int: 0',
    'fn f<T: fn(within Int) -> Named>(t: T) -> Int: 0',
  ])('is written in %s', (line) => {
    expect(codesOf(line)).toEqual([]);
  });

  it('reads braces in a type argument as a shape', () => {
    expect(
      codesOf(
        'fn f<T: Box<{ x: Int }>>(t: T) -> Int: 0',
        'fn g() -> Int: f(Box{v: Point{x: 1, y: 2}})',
      ),
    ).toEqual([]);
  });

  it('meets a trait at a type argument by the argument meeting it', () => {
    const f = 'fn f<T: Box<Named>>(t: T) -> Int: 0';
    expect(codesOf(f, 'fn g() -> Int: f(Box{v: Label{title: "a"}})')).toEqual([]);
    expect(codesOf(f, 'fn g() -> Int: f(Box{v: 1})')).toEqual([notConforming.code]);
  });

  it('meets a keyword condition at a type argument by inclusion', () => {
    const f = 'fn f<T: Box<within Int?>>(t: T) -> Int: 0';
    expect(codesOf(f, 'fn g() -> Int: f(Box{v: 1})')).toEqual([]);
    expect(codesOf(f, 'fn g() -> Int: f(Box{v: "a"})')).toEqual([unmetCondition.code]);
  });

  it('reads `_` on a binder as no condition (Rule 2)', () => {
    expect(codesOf('fn f<T: _>(t: T) -> Int: 0', 'fn g() -> Int: f(1)')).toEqual([]);
  });

  it('reads `_` as any type, at a struct type’s entry or a shape’s', () => {
    expect(
      codesOf(
        'fn f<T: struct { x: Int, y: _ }>(t: T) -> Int: 0',
        'fn g(p: struct { x: Int, y: String }) -> Int: f(p)',
      ),
    ).toEqual([]);
    expect(
      codesOf('fn f<T: { x: _ }>(t: T) -> Int: 0', 'fn g() -> Int: f(Point{x: 1, y: 2})'),
    ).toEqual([]);
  });

  it('binds a condition nested in a nested trait or join', () => {
    const g2 = ['struct G2<A> { a: A }', 'fn name(self: G2<Int>) -> String: ""'];
    expect(
      codesOf(
        ...g2,
        'fn f<T: Box<Named & G2<_>>>(t: T) -> Int: 0',
        'fn g() -> Int: f(Box{v: G2{a: 1}})',
      ),
    ).toEqual([]);
    expect(
      matching(
        ['case Box<Named & G2<within Int?>>: Int', 'case _: Bool'],
        ...g2,
        'const a: P<Box<G2<Int>>> = 1',
      ),
    ).toEqual([]);
  });

  it('refuses a struct missing an entry a struct type condition asks for', () => {
    const f = 'fn f<T: struct { x: Int, y: _ }>(t: T) -> Int: 0';
    expect(codesOf(f, 'fn g() -> Int: f(Label{title: "a"})')).toEqual([unmetCondition.code]);
  });

  it('reports a keyword condition where a type is expected', () => {
    expect(codesOf('fn f(x: within Int) -> Int: 0')).toEqual([conditionOutsideCondition.code]);
    expect(codesOf('fn f(x: Box<within Int>) -> Int: 0')).toEqual([conditionOutsideCondition.code]);
  });
});

describe('a union is met member by member (Rule 3)', () => {
  it('meets each member by an alternative', () => {
    expect(
      codesOf(
        'fn f<T: None or extends Point>(t: T) -> Int: 0',
        'fn g(a: Point3 | None) -> Int: f(a)',
      ),
    ).toEqual([]);
  });

  it('lets a shape be met by one member only', () => {
    expect(
      codesOf('fn f<T: None or { x: Int }>(t: T) -> Int: 0', 'fn g(a: Point | Pixel) -> Int: f(a)'),
    ).toEqual([unmetCondition.code]);
  });
});

describe('a case pattern binds its nested positions (Rule 7)', () => {
  it('takes a keyword condition at a nested position', () => {
    expect(
      matching(['case Box<within Int?>: 1', 'case (within Int, exactly String): 2', 'case _: 3']),
    ).toEqual([]);
  });

  it('matches a nested position by inclusion', () => {
    const cases = ['case Box<within Int?>: Int', 'case _: Bool'];
    expect(matching(cases, 'const a: P<Box<Int>> = 1')).toEqual([]);
    expect(matching(cases, 'const a: P<Box<String>> = true')).toEqual([]);
  });

  it('joins what the members of a union bind apart', () => {
    const cases = ['case struct { a: Gen<infer V> or Box<infer V> }: V', 'case _: Bool'];
    const on = (field: string, value: string) =>
      matching(cases, `const a: P<struct { a: ${field} }> = ${value}`);
    expect(on('Gen<Int> | Box<Int>', '1')).toEqual([]);
    expect(on('Gen<Int> | Box<Int>', 'true')).toEqual([typeMismatch.code]);
    expect(on('Gen<Int> | Box<None>', 'none')).toEqual([]);
    expect(on('Gen<Int> | Box<String>', 'true')).toEqual([]);
  });

  it('matches `exactly` at a nested position by equality', () => {
    const cases = ['case Box<exactly Int?>: Int', 'case _: Bool'];
    expect(matching(cases, 'const a: P<Box<Int?>> = 1')).toEqual([]);
    expect(matching(cases, 'const a: P<Box<Int>> = true')).toEqual([]);
    expect(matching(cases, 'const a: P<Box<Int>> = 1')).toEqual([typeMismatch.code]);
  });

  it('matches a union whole as a one-element tuple, as 5892 suggests', () => {
    const whole = (subject: string, value: string) =>
      codesOf(
        'type Q<T, U> = match (T,):\n  case (exactly U,): Int\n  case _: Bool',
        `const a: Q<${subject}, Int | String> = ${value}`,
      );
    expect(whole('Int | String', '1')).toEqual([]);
    expect(whole('Int', 'true')).toEqual([]);
    expect(whole('Int', '1')).toEqual([typeMismatch.code]);
  });

  it('matches a shape at a nested position, binding the `infer` in its entries', () => {
    expect(
      matching(['case Box<{ x: _ }>: Int', 'case _: Bool'], 'const a: P<Box<Point>> = 1'),
    ).toEqual([]);
    expect(
      matching(['case Box<{ x: infer X }>: X', 'case _: Bool'], 'const a: P<Box<Point>> = 1'),
    ).toEqual([]);
    expect(
      codesOf(
        'fn f<T: Box<{ x: _ }>>(t: T) -> Int: 0',
        'fn g() -> Int: f(Box{v: Point{x: 1, y: 2}})',
      ),
    ).toEqual([]);
  });

  it('matches a trait at a nested position', () => {
    expect(
      matching(['case Box<Comparable>: Int', 'case _: Bool'], 'const a: P<Box<Int>> = 1'),
    ).toEqual([]);
  });

  it('joins what a repeated variable binds at its positions', () => {
    expect(
      codesOf(
        'struct Pair<gives A, gives B> { a: A, b: B }',
        'type P<C> = match C:\n  case Pair<infer T, T>: T\n  case _: String',
        'const a: P<Pair<Int?, Int>> = none',
      ),
    ).toEqual([]);
  });

  it('binds `infer` through what the subject meets of a trait', () => {
    const cases = ['case Iterable<infer T>: T', 'case _: String'];
    expect(matching(cases, 'const a: P<Array<Int>> = 1')).toEqual([]);
    expect(matching(cases, 'const a: P<Array<Int>> = "s"')).toEqual([typeMismatch.code]);
    expect(matching(cases, 'const a: P<Int> = "s"')).toEqual([]);
  });
});

describe('`infer` in several alternatives of `or` (decision 33)', () => {
  const either = ['case Box<infer V> or Array<infer V>: V', 'case _: Bool'];

  it('binds one variable, whichever alternative matched', () => {
    expect(matching(either, 'const a: P<Array<Int>> = 1', 'const b: P<Box<String>> = "s"')).toEqual(
      [],
    );
    expect(matching(either, 'const a: P<Array<Int>> = "s"')).toEqual([typeMismatch.code]);
  });

  it('reports each name only one alternative infers', () => {
    const { codes, spanTexts } = reported(
      'struct Box<T> { v: T }\ntype P<C> = match C:\n  case Box<infer V> or Array<infer W>: V\n  case _: Bool',
    );
    expect(codes).toEqual([inferredOnOneSide.code, inferredOnOneSide.code]);
    expect(spanTexts).toEqual(['V', 'W']);
  });

  it('keeps a name repeated in one alternative a repeat', () => {
    expect(matching(['case Box<infer V> | Array<infer V>: V', 'case _: Bool'])).toContain(
      binderDiagnostics.duplicateDeclaration.code,
    );
  });
});
