/**
 * P22 Rule 4 at calls (phase 6d), judged from the proposal's table: a `within` or `exactly` bound
 * joins inference, a parameter's own bound settles it only beside another bound, and inference
 * falls back to a bound where the type itself fails a condition.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../../../stdlib/prelude/prelude.test-kit.ts';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf, spansOf } from './conditions.test-kit.ts';

const { cannotInfer, literalSettledOnBound, notConforming, typeMismatch, unmetCondition } =
  checkerDiagnostics;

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
  return codesOf(...inG(body));
}

/** The text of each span `body`, the body of a function `g`, reports, in order. */
function spansIn(...body: readonly string[]): readonly string[] {
  return spansOf(...inG(body));
}

describe('a `within` bound joins inference (Rule 4)', () => {
  it('settles a parameter on the join below its bound', () => {
    expect(codesIn('const a = first([1, 2])', 'const b: Int = a')).toEqual([]);
  });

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

  it('hints nothing where `in` would keep no literal, or the type was asked for', () => {
    expect(codesIn('pick("draft", "sent")')).toEqual([]);
    expect(codesIn('const s: Status = "draft"', 'tag(s)')).toEqual([]);
    expect(codesIn('tagIn("draft")')).toEqual([]);
    expect(codesIn('const b: Box<Status> = tag("draft")')).toEqual([]);
    expect(codesIn('upcast("draft")')).toEqual([]);
  });

  it('settles on the bound for two literals', () => {
    expect(codesIn('const p = pick("draft", "sent")', 'const q: Status = p')).toEqual([]);
  });

  it('never refuses an argument: a value outside the bound fails the condition', () => {
    expect(codesIn('const a = tag(1)')).toEqual([unmetCondition.code]);
  });

  it('bounds both parameters of `T within U`', () => {
    expect(codesIn('const u = upcast(1)', 'const i: Int = u')).toEqual([]);
    expect(codesIn('const s: Status = upcast("draft")')).toEqual([]);
  });

  it('settles on a struct type a declared struct is given for, converting it (§8.5)', async () => {
    expect(
      codesIn('const p = px(Pixel{x: 1, y: 2})', 'const q: struct { x: Int, y: Int } = p'),
    ).toEqual([]);
    expect(codesIn('const p = px(struct { x: 1, y: 2 })')).toEqual([]);
    expect(
      await mainGives(
        'Int',
        'px(Pixel{x: 1, y: 2}).y',
        'struct Pixel { x: Int, y: Int }\nfn px<T: struct { x: Int, y: Int }>(p: T) -> T: p',
      ),
    ).toEqual(2);
  });

  it('feeds an entry’s variable from its subject', () => {
    expect(codesIn('const v = get(Item{value: 1})', 'const i: Int = v')).toEqual([]);
    expect(codesIn('const v = get2(Item{value: 1})', 'const i: Int = v')).toEqual([]);
  });

  it('matches an entry’s type against its field’s, as a parameter’s against an argument’s (decision 36)', () => {
    expect(codesIn('const v = get3(Wrap{value: [1]})', 'const i: Int = v')).toEqual([]);
    expect(codesIn('const v = get3(Wrap{value: [1]})', 'const s: String = v')).toEqual([
      typeMismatch.code,
    ]);
  });

  it('matches a `within` type holding another parameter against the argument alike', () => {
    expect(codesIn('const v = firstOf([1])', 'const i: Int = v')).toEqual([]);
  });
});

describe('a parameter’s own bound alone', () => {
  it('asks for the type argument', () => {
    expect(codesIn('make()')).toEqual([cannotInfer.code]);
  });

  it('takes the expected type, or the default', () => {
    expect(codesIn('const xs: Array<Int?> = make()')).toEqual([]);
    expect(codesIn('const m = make2()', 'const n: Array<"draft"> = m')).toEqual([]);
  });
});

describe('inference falls back to a bound', () => {
  it('where the type itself fails a condition', () => {
    expect(
      codesOf(
        'fn max<X: Comparable>(xs: Array<X>) -> X?: none',
        'fn top<T: Int>(xs: Array<T>) -> Int?: max(xs)',
      ),
    ).toEqual([]);
  });

  it('never reads a trait into a `within` bound', () => {
    expect(
      codesOf(
        'fn max<X: Comparable>(xs: Array<X>) -> X?: none',
        'fn bad<T: Point>(xs: Array<T>): max(xs)',
      ),
    ).toContain(notConforming.code);
  });
});

describe('what a call’s bounds do and do not decide', () => {
  it('keeps the literal under `in`, as the table’s closing sentence has it', () => {
    expect(codesIn('const b = tagIn("draft")', 'const c: Box<"draft"> = b')).toEqual([]);
  });

  it('joins a literal and a `None` below the bound `Int?`', () => {
    expect(codesIn('const v = two(1, none)', 'const i: Int? = v')).toEqual([]);
    expect(codesIn('const v = two(1, none)', 'const i: Int = v')).toEqual([typeMismatch.code]);
  });

  it('refuses nothing at an argument: the condition judges the settled call', () => {
    expect(codesIn('const a = first(["a"])')).toEqual([unmetCondition.code]);
    expect(codesIn('const b = pick("draft", "zzz")')).toEqual([unmetCondition.code]);
    expect(codesIn('const v = get(Label{title: "a"})')).toEqual([unmetCondition.code]);
    expect(codesIn('const v = get3(Item{value: 1})')).toEqual([unmetCondition.code]);
    expect(codesIn('hold("x", Box{v: 1})')).toEqual([unmetCondition.code]);
    expect(codesIn('holdAfter(Box{v: 1}, "x")')).toEqual([unmetCondition.code]);
    expect(codesIn('hold(single("a"), Box{v: [1]})')).toEqual([unmetCondition.code]);
  });

  it('gives an entry’s variable a lower bound, or both bounds under `exactly`', () => {
    // Both read `Opt.value: Int?`, so the variable is `Int?` either way.
    expect(codesIn('const v = get(Opt{value: 1})', 'const i: Int? = v')).toEqual([]);
    expect(codesIn('const v = get2(Opt{value: 1})', 'const i: Int? = v')).toEqual([]);
    expect(codesIn('const v = get(Opt{value: 1})', 'const i: Int = v')).toEqual([
      typeMismatch.code,
    ]);
    expect(codesIn('const v = get2(Opt{value: 1})', 'const i: Int = v')).toEqual([
      typeMismatch.code,
    ]);
  });

  it('relates two parameters by `within` both ways, whichever the call fills', () => {
    expect(codesIn('const r = lo(1, 2)', 'const i: Int = r')).toEqual([]);
  });

  it('takes the expected type into `U` of `T within U`', () => {
    expect(codesIn('const u: Int? = upcast(1)')).toEqual([]);
    expect(codesIn('const u: String = upcast(1)')).toEqual([typeMismatch.code]);
  });

  it('adds no bound for a trait, and a struct bound is only its own', () => {
    expect(codesIn('makeTrait()')).toEqual([cannotInfer.code]);
    expect(codesIn('makeStruct()')).toEqual([cannotInfer.code]);
  });

  it('keeps the expected type an advice: a clashing one reports at the value', () => {
    expect(codesIn('const b: Box<Status> = tag("draft")')).toEqual([]);
    expect(codesIn('const n: Array<String> = make()')).toEqual([typeMismatch.code]);
  });
});
