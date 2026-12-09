/**
 * Field loops run at run time (docs/arch/definition.md, "Field loops"): instances whose passes
 * differ only in what a slot holds share one entry, whatever their field counts, and every way out
 * of a pass, a comprehension and a nested loop run as the unrolled loop would.
 */

import { describe, expect, it } from 'vitest';
import { outcomesOf, reportsOf, testModule } from '../../../../runtime/testing/testing.test-kit.ts';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { lines } from '../../../parser/parse.test-kit.ts';
import {
  definitionOf,
  entriesNamed,
  sharedEntries,
} from '../../tables/folding/folding.test-kit.ts';

/** The entries `name`'s instances make in a program, and what its `main` gives. */
async function entriesAndResult(
  name: string,
  { result, body, declarations }: { result: string; body: string; declarations: string },
): Promise<{ readonly entries: readonly string[]; readonly gives: unknown }> {
  return {
    entries: entriesNamed(definitionOf(result, body, declarations), `/pkg/main.${name}<`),
    gives: await mainGives(result, body, declarations),
  };
}

const sums = lines(
  'fn total<S: {[_]: Int}>(self: S) -> Int:',
  '  let n = 0',
  '  for _, v in ...self:',
  '    if v < 0: continue',
  '    if v == 99: break',
  '    n = n + v',
  '  n',
);

describe('field loops run at run time', () => {
  it('shares one entry among instances whose fields differ only in what a slot holds', () => {
    const declarations = lines(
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
      '[a.y.a, a.z.b, b.y.b, c.x.b, c.z.a]',
    );
    const definition = definitionOf('Array<Int>', body, declarations);
    expect(entriesNamed(definition, '/pkg/main.same<')).toEqual(['/pkg/main.same<_>']);
    expect(sharedEntries(definition).get('/pkg/main.same<_>')).toBe(3);
  });

  it('runs every pass, one field or many, through `continue` and `break`', async () => {
    const body = lines(
      '[total(struct{x: 1, y: -5, z: 3}), total(struct{x: 1, y: 99, z: 3}), total(struct{x: 4})]',
    );
    expect(
      await entriesAndResult('total', { result: 'Array<Int>', body, declarations: sums }),
    ).toEqual({
      entries: ['/pkg/main.total<_>'],
      gives: [4, 1, 4],
    });
  });

  it('runs no pass over a struct of no fields', async () => {
    expect(await mainGives('Int', 'total(struct{})', sums)).toBe(0);
  });

  it('returns from a pass, each pass its own field name', async () => {
    const declarations = lines(
      'fn find<S: {[_]: Int}>(self: S, wanted: Int) -> String:',
      '  for k, v in ...self:',
      '    if v == wanted: return k',
      '  "none"',
    );
    const body = '[find(struct{a: 1, b: 2, c: 3}, 2), find(struct{p: 5, q: 6}, 7)]';
    expect(await entriesAndResult('find', { result: 'Array<String>', body, declarations })).toEqual(
      {
        entries: ['/pkg/main.find<_>'],
        gives: ['b', 'none'],
      },
    );
  });

  it('leaves a pass early by `?`', async () => {
    const declarations = lines(
      'struct Bad { at: Int }',
      'fn checked(v: Int) -> Result<Int, Bad>: if v < 0: Err(Bad{at: v}) else: Ok(v)',
      'fn sum<S: {[_]: Int}>(self: S) -> Result<Int, Bad>:',
      '  let n = 0',
      '  for _, v in ...self:',
      '    n = n + checked(v)?',
      '  Ok(n)',
      'fn shown(r: Result<Int, Bad>) -> String:',
      '  match r:',
      '    case Ok(n): `ok ${n}`',
      '    case Err(bad): `bad ${bad.at}`',
    );
    const body = '[shown(sum(struct{a: 1, b: 2})), shown(sum(struct{a: 1, b: -2, c: 3}))]';
    expect(await entriesAndResult('sum', { result: 'Array<String>', body, declarations })).toEqual({
      entries: ['/pkg/main.sum<_>'],
      gives: ['ok 3', 'bad -2'],
    });
  });

  it('runs a loop nested in another', async () => {
    const declarations = lines(
      'fn products<S: {[_]: Int}>(self: S) -> Int:',
      '  let n = 0',
      '  for _, a in ...self:',
      '    for _, b in ...self:',
      '      n = n + a * b',
      '  n',
    );
    const body = '[products(struct{x: 1, y: 2}), products(struct{x: 1, y: 2, z: 3})]';
    expect(
      await entriesAndResult('products', { result: 'Array<Int>', body, declarations }),
    ).toEqual({
      entries: ['/pkg/main.products<_>'],
      gives: [9, 36],
    });
  });

  it('builds a comprehension, each pass storing its field', async () => {
    const declarations = lines(
      'fn bumped<S: {[_]: Int}>(self: S) -> {[F in keyof(S)]: Int}:',
      '  struct{for f, v in ...self: [f]: v + 1}',
    );
    const body = lines(
      'const a = bumped(struct{x: 1, y: 2})',
      'const b = bumped(struct{p: 10, q: 20, r: 30})',
      '[a.x, a.y, b.p, b.q, b.r]',
    );
    expect(await entriesAndResult('bumped', { result: 'Array<Int>', body, declarations })).toEqual({
      entries: ['/pkg/main.bumped<_>'],
      gives: [2, 3, 11, 21, 31],
    });
  });

  it('keeps a loop unrolled in an entry run with no closure, as a suite function', async () => {
    const source = testModule(`
ista async fn passes():
  ()

@Suite{"fields"}
fn fields() -> Array<Test>: [for k, _ in ...struct{a: 1, b: 2}: test(k, passes)]
`);
    expect(outcomesOf(await reportsOf(source))).toEqual([
      'fields › a: passed',
      'fields › b: passed',
    ]);
  });
});
