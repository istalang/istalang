/**
 * The hint a call gives where a literal settles on a `within` bound, its base refused (P22 Rule 4,
 * 5881). A hint is no conformance marker, so these cases stay here; the rule's other rows are
 * conformance tests (test/conformance/08-generics-and-traits/05-type-conditions/).
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { codesBeside, spansOf } from './conditions.test-kit.ts';

const { literalSettledOnBound, typeMismatch } = checkerDiagnostics;

const declarations = [
  'struct Item { value: Int }',
  'fn first<T: Int?>(xs: Array<T>) -> T: panic("")',
  'fn tag<T: Status>(s: T) -> Box<T>: panic("")',
  'fn pick<T: Status>(a: T, b: T) -> T: panic("")',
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

/** `body` as the body of a function `g`, beside the declarations above. */
const inG = (body: readonly string[]) => [
  ...declarations,
  'fn g():',
  ...body.map((line) => `  ${line}`),
];

/** The codes `body`, the body of a function `g`, reports beside the declarations above. */
function codesIn(...body: readonly string[]): readonly number[] {
  return codesBeside(...inG(body));
}

/** The text of each span `body`, the body of a function `g`, reports, in order. */
function spansIn(...body: readonly string[]): readonly string[] {
  return spansOf(...inG(body));
}

describe('a `within` bound joins inference (Rule 4)', () => {
  it('settles on the bound where the literal’s base is refused', () => {
    expect(codesIn('const b = tag("draft")', 'const c: Box<Status> = b')).toEqual([
      literalSettledOnBound.code,
    ]);
    expect(codesIn('const b = tag("draft")', 'const c: Box<"draft"> = b')).toEqual([
      typeMismatch.code,
      literalSettledOnBound.code,
    ]);
  });

  it('hints a member parameter where one literal settles on the union bound', () => {
    expect(codesIn('tag("draft")')).toEqual([literalSettledOnBound.code]);
    expect(spansIn('tag("draft")')).toEqual(['"draft"']);
    expect(codesIn('pick("draft", "draft")')).toEqual([literalSettledOnBound.code]);
  });
});
