/**
 * The hint a call gives where a literal settles on a `within` bound, its base refused (P22 Rule 4,
 * 5881): a bound holding more than literals, since one of literals alone takes the literal (§8.1
 * rule 3). A hint is no conformance marker, so these cases stay here; the rule's other rows are
 * conformance tests (test/conformance/08-generics-and-traits/05-type-conditions/).
 */

import { describe, expect, it } from 'vitest';
import { blockUnder } from '../../../../parser/parse.test-kit.ts';
import { codesOf, reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { literalSettledOnBound, typeMismatch } = checkerDiagnostics;

const declarations = [
  'trait Named { fn name(self: Self) -> String }',
  'struct Point { x: Int, y: Int }',
  'struct Point3 { x: Int, y: Int, z: Int }',
  'struct Pixel { x: Int, y: Int }',
  'struct Label { title: String }',
  'struct Line { a: Point, b: Point }',
  'struct Link { next: Link? }',
  'struct Box<T> { v: T }',
  'struct Gen<A> { a: A, b: A }',
  'shared struct Lease { id: Int }',
  'type Status = "draft" | "sent"',
  'type Pt = Point',
  'fn name(self: Label) -> String: self.title',
  'struct Item { value: Int }',
  'fn first<T: Int?>(xs: Array<T>) -> T: panic("")',
  'fn tag<T: Status>(s: T) -> Box<T>: panic("")',
  'fn pick<T: Status>(a: T, b: T) -> T: panic("")',
  'fn tagMixed<T: Status | Int>(s: T) -> Box<T>: panic("")',
  'fn pickMixed<T: Status | Int>(a: T, b: T) -> T: panic("")',
  'fn upcast<U, T: U>(t: T) -> U: panic("")',
  'fn hold<U, T: U>(t: T, u: Box<U>): panic("")',
  'fn holdAfter<U, T: U>(u: Box<U>, t: T): panic("")',
  'fn single<X>(x: X) -> Array<X>: [x]',
  'fn make<T: Int?>() -> Array<T>: []',
  'fn make2<T: Status = "draft">() -> Array<T>: []',
  'fn get<V, S: { value: V }>(s: S) -> V: panic("")',
  'fn get2<V, S: { value: exactly V }>(s: S) -> V: panic("")',
  'struct Wrap { value: Array<Int> }',
  'fn get3<V, S: { value: Array<V> }>(s: S) -> V: panic("")',
  'fn firstOf<V, S: Array<V>>(s: S) -> V: panic("")',
  'struct Opt { value: Int? }',
  'fn tagIn<S in Status>(s: S) -> Box<S>: panic("")',
  'fn two<T: Int?>(a: T, b: T) -> T: panic("")',
  'fn lo<T, U: T>(a: T, b: U) -> T: panic("")',
  'fn makeTrait<T: Comparable>() -> Array<T>: []',
  'fn makeStruct<T: Box<Int>>() -> Array<T>: []',
  'fn px<T: struct { x: Int, y: Int }>(p: T) -> T: p',
];

/** `body` as the body of a function `g`, after the declarations above. */
const inG = (...body: readonly string[]) =>
  [...declarations, blockUnder('fn g():', body.join('\n')), ''].join('\n');

describe('a `within` bound joins inference (Rule 4)', () => {
  it('settles on the bound where the literal’s base is refused', () => {
    expect(
      codesOf(inG('const b = tagMixed("draft")', 'const c: Box<Status | Int> = b'), 'distinct'),
    ).toEqual([literalSettledOnBound.code]);
    expect(
      codesOf(inG('const b = tagMixed("draft")', 'const c: Box<"draft"> = b'), 'distinct'),
    ).toEqual([typeMismatch.code, literalSettledOnBound.code]);
  });

  it('hints a member parameter where one literal settles on the union bound', () => {
    expect(codesOf(inG('tagMixed("draft")'), 'distinct')).toEqual([literalSettledOnBound.code]);
    expect(reported(inG('tagMixed("draft")')).spanTexts).toEqual(['"draft"']);
    expect(codesOf(inG('pickMixed("draft", "draft")'), 'distinct')).toEqual([
      literalSettledOnBound.code,
    ]);
  });

  it('keeps the literal under a bound of literals alone', () => {
    expect(codesOf(inG('const b = tag("draft")', 'const c: Box<"draft"> = b'), 'distinct')).toEqual(
      [],
    );
    expect(codesOf(inG('const s: "draft" | "sent" = pick("draft", "sent")'), 'distinct')).toEqual(
      [],
    );
  });
});
