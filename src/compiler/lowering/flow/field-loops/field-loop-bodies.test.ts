import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';

/**
 * What a run-time field loop's pass may hold (docs/arch/definition.md, "Field loops"): heap
 * values released per pass, a closure over the pass's variable, a suspension inside a pass, two
 * loops over different structs, a `return` out of a nested pass, and the values of the instances
 * that share one entry.
 */
describe('field loop bodies at run time', () => {
  it('releases and reuses heap values each pass makes', async () => {
    const d = lines(
      'fn joined<S: {[_]: String}>(self: S) -> String:',
      '  let s = ""',
      '  for k, v in ...self:',
      '    let t = `${k}=${v};`',
      '    s = s + t',
      '  s',
    );
    expect(
      await mainGives(
        'Array<String>',
        '[joined(struct{a: "x", b: "y"}), joined(struct{q: "z"})]',
        d,
      ),
    ).toEqual(['a=x;b=y;', 'q=z;']);
  });
  it("closes over a pass's variable", async () => {
    const d = lines(
      'fn fs<S: {[_]: Int}>(self: S) -> Int:',
      '  let n = 0',
      '  for _, v in ...self:',
      '    const g = fn(): v * 2',
      '    n = n + g()',
      '  n',
    );
    expect(
      await mainGives('Array<Int>', '[fs(struct{a: 1, b: 2}), fs(struct{q: 5, r: 1, s: 1})]', d),
    ).toEqual([6, 14]);
  });
  it('awaits inside a pass', async () => {
    const d = lines(
      'ista async fn id(v: Int) -> Int: v',
      'ista async fn aw<S: {[_]: Int}>(self: S) -> Int:',
      '  let n = 0',
      '  for _, v in ...self:',
      '    n = n + await id(v)',
      '  n',
    );
    expect(
      await mainGives('Array<Int>', '[await aw(struct{a: 1, b: 2}), await aw(struct{q: 5})]', d),
    ).toEqual([3, 5]);
  });
  it("gives each instance sharing an entry its own fields' values", async () => {
    const d = lines(
      'struct Foo { a: Int }',
      'struct Bar { b: Int }',
      'struct W<T> { value: T }',
      'fn wrap<T>(v: T) -> W<T>: W{value: v}',
      'fn same<S: {[_]: Foo|Bar}>(self: S) -> S: struct{for f, node in ...self: [f]: wrap(node).value}',
    );
    const body = lines(
      'const a = same(struct{x: Foo{a: 1}, y: Foo{a: 2}, z: Bar{b: 3}})',
      'const b = same(struct{x: Foo{a: 4}, y: Bar{b: 5}, z: Bar{b: 6}})',
      'const c = same(struct{x: Bar{b: 7}, y: Foo{a: 8}, z: Foo{a: 9}})',
      '[a.x.a, a.y.a, a.z.b, b.x.a, b.y.b, b.z.b, c.x.b, c.y.a, c.z.a]',
    );
    expect(await mainGives('Array<Int>', body, d)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it('nests loops over two structs of different field counts', async () => {
    const d = lines(
      'fn cross<A: {[_]: Int}, B: {[_]: Int}>(a: A, b: B) -> Int:',
      '  let n = 0',
      '  for _, x in ...a:',
      '    for _, y in ...b:',
      '      if y == 3: continue',
      '      n = n + x * y',
      '  n',
    );
    expect(
      await mainGives(
        'Array<Int>',
        '[cross(struct{a: 1, b: 2}, struct{c: 3, d: 4, e: 5}), cross(struct{a: 2}, struct{c: 1}), cross(struct{}, struct{a: 1})]',
        d,
      ),
    ).toEqual([27, 2, 0]);
  });
  it('returns from a nested pass', async () => {
    const d = lines(
      'fn first<S: {[_]: Int}>(self: S) -> Int:',
      '  for _, a in ...self:',
      '    for _, b in ...self:',
      '      if a + b == 5: return a * 10 + b',
      '  -1',
    );
    expect(
      await mainGives(
        'Array<Int>',
        '[first(struct{a: 1, b: 4}), first(struct{a: 1, b: 1, c: 1})]',
        d,
      ),
    ).toEqual([14, -1]);
  });
});
