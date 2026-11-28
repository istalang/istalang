/**
 * The scope protocol (scope-protocol.ts): a field loop's passes each check the same text again, so
 * what one checks settles before it exits, and each pass reads its own field's types, whatever
 * scope the loop stands in.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { mainGives } from '../../../../../stdlib/prelude/prelude.test-kit.ts';
import { reported } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const declarations = [
  'struct S { a: Int, b: String }',
  'fn id<T>(x: T) -> T: x',
  'fn show(x: Int) -> String: "int"',
  'fn show(x: String) -> String: "str"',
].join('\n');

describe('parentheses', () => {
  it('leave what they hold postponed in the scope, as it stands alone', () => {
    const uses = [
      'fn apply<A, B>(x: A, f: fn(A) -> B) -> B: f(x)',
      'fn take<T>(xs: Array<T>) -> Int: 0',
      'fn lambda() -> Int: apply(1, (fn x: x))',
      'fn value() -> Result<Int, String>: apply(1, (Result.Ok))',
      'fn empty() -> Int: take(id(([])))',
    ];
    expect(
      reported(
        [
          declarations,
          ...uses,
          "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
        ].join('\n'),
      ),
    ).toEqual(reportedNothing);
  });
});

describe("a field loop's passes", () => {
  it('each settle a generic call they make on their own field', () => {
    const uses = [
      'fn literal(s: S) -> String: struct{for k, v in ...s: [k]: id(v)}.b',
      'fn copy<T is struct { a: Int, b: String }>(s: T) -> { [F in keyof(T)]: T[F] }:',
      '  struct{for k, v in ...s: [k]: id(v)}',
      'fn items(s: S) -> Array<Int | String>: [for k, v in ...s: id(v)]',
      'fn loop(s: S):',
      '  for k, v in ...s:',
      '    _ = id(v)',
    ];
    expect(
      reported(
        [
          declarations,
          ...uses,
          "import * as runtime from '/std/runtime'\nlive async fn main(): await runtime.run(runtime.id()) _main()\nista async fn _main(): 0",
        ].join('\n'),
      ),
    ).toEqual(reportedNothing);
  });

  it('each choose the overload their own field takes', async () => {
    const body =
      'const s = S{a: 1, b: "x"}\nconst y = struct{for k, v in ...s: [k]: show(v)}\n`${y.a} ${y.b}`';
    expect(await mainGives('String', body, declarations)).toBe('int str');
  });
});

describe('a call written as another construct', () => {
  it("takes the type expected of it, as a call does, to infer its function's result", () => {
    const text = [
      'struct Box:',
      '  n: Int',
      'fn get empty<T>(self: Box) -> Array<T>: []',
      'fn op_index<T>(self: Box, i: Int) -> Array<T>: []',
      'fn id<T>(x: T) -> T: x',
      'fn main2() -> Unit:',
      '  const b = Box{n: 1}',
      '  const a: Array<Int> = id(empty(b))',
      '  const c: Array<Int> = id(b.empty)',
      '  const d: Array<Int> = id(b[0])',
    ].join('\n');
    expect(reported(text)).toEqual(reportedNothing);
  });

  it("gives an operator's function the type expected of its result, as a call's", () => {
    const text = [
      'struct Box:',
      '  n: Int',
      'fn op_negate<T>(self: Box) -> Array<T>: []',
      'fn op_add<T>(left: Box, right: Box) -> Array<T>: []',
      'fn main2() -> Unit:',
      '  const b = Box{n: 1}',
      '  const e: Array<Int> = -b',
      '  const f: Array<Int> = b + b',
    ].join('\n');
    expect(reported(text)).toEqual(reportedNothing);
  });

  it('does not treat a non-struct type holding open variables as a struct with unknown keys', () => {
    const text = [
      declarations,
      'fn takeArr<T>(xs: Array<T>) -> Int: 0',
      'fn g(s: S) -> Int: takeArr(struct{for k, v in ...s: [k]: v})',
    ].join('\n');
    expect(reported(text).codes).not.toContain(checkerDiagnostics.comprehendedFields.code);
  });
});
