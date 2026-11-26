/**
 * Proposal 21's `any(X)` pattern (phase 6b, §11.3): `x is any(X)` and `case any(X)` match a value
 * whose type meets `X`, binding it as its own type met with `any(X)`. On a union it selects the
 * members meeting `X`, on an `any` value it tests the type inside when the program runs, on a type
 * parameter's value each instantiation decides it, and on any other value its type decides it. A
 * bare `any` is still a name, which binds.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { decidedValuesOf } from '../../src/compiler/checker/check.test-kit.ts';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';
import { codesOf, joinedCalls, runMain } from '../written-types.test-kit.ts';

const { nonExhaustiveMatch } = checkerDiagnostics;

/** Two traits, and a struct meeting both (`A`), only `Shows` (`B`) and only `Sized` (`C`). */
const shapes = [
  'trait Shows:',
  '  fn show(self: Self) -> String',
  'trait Sized:',
  '  fn size(self: Self) -> Int',
  'struct A { n: Int }',
  'fn show(self: A) -> String: "A"',
  'fn size(self: A) -> Int: 1',
  'struct B { n: Int }',
  'fn show(self: B) -> String: "B"',
  'struct C { n: Int }',
  'fn size(self: C) -> Int: 3',
];

describe('an any(X) pattern (§11.3)', () => {
  it('selects the members of a union whose type meets its traits, and runs', async () => {
    const declarations = [
      ...shapes,
      'fn sizeOf(x: A | B | C) -> String:',
      '  match x:',
      '    case any(Sized) as s: `sized ${s.size()}`',
      '    case rest: rest.show()',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['sizeOf(A{n: 1})', 'sizeOf(B{n: 2})', 'sizeOf(C{n: 3})'];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('sized 1|B|sized 3');
  });

  it("tests an any value's type inside when it runs, binding both traits", async () => {
    const declarations = [
      ...shapes,
      'fn both(x: any(Shows)) -> String:',
      '  match x:',
      '    case any(Sized) as s: `${s.show()}${s.size()}`',
      '    case _: "other"',
      'fn sized(x: any(Shows)) -> Bool: x is any(Sized)',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['both(A{n: 1})', 'both(B{n: 2})', 'sized(A{n: 1})', 'sized(B{n: 2})'];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('A1|other|true|false');
  });

  it("tests a type parameter's value per instantiation", async () => {
    const declarations = [...shapes, 'fn sized<T>(x: T) -> Bool: x is any(Sized)'];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['sized(A{n: 1})', 'sized(B{n: 2})', 'sized<any(Shows)>(A{n: 3})'];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('true|false|true');
  });

  it('binds a union member meeting its traits in part as their meet, which reads through both', async () => {
    const declarations = [
      ...shapes,
      'fn sizeOf(x: any(Shows) | C) -> Int:',
      '  match x:',
      '    case any(Sized) as s: s.size()',
      '    case _: 0',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['sizeOf(A{n: 1})', 'sizeOf(B{n: 2})', 'sizeOf(C{n: 3})'];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('1|0|3');
  });

  it("tests a type parameter's member beside one the body decides, per instantiation", async () => {
    const declarations = [...shapes, 'fn sized<T>(x: T | C) -> Bool: x is any(Sized)'];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['sized<A>(A{n: 1})', 'sized<B>(B{n: 2})', 'sized<B>(C{n: 3})'];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('true|false|true');
  });

  it("is decided by any other value's type, as always true or always false", () => {
    const decided = (type: string, traits: string) =>
      decidedValuesOf(
        diagnosedAt(
          stdProgramOf({
            'main.ista': [...shapes, `fn f(x: ${type}) -> Bool: x is any(${traits})`].join('\n'),
          }),
          'main.ista',
        ).diagnostics,
      );
    expect(decided('A', 'Shows & Sized')).toEqual([true]);
    expect(decided('B', 'Sized')).toEqual([false]);
  });

  it("covers the members it selects, and an any value's only where its traits imply them", () => {
    const matching = (type: string) => [
      ...shapes,
      `fn f(x: ${type}) -> Int:`,
      '  match x:',
      '    case any(Sized): 1',
    ];
    expect(codesOf(...matching('A | C'))).toEqual([]);
    expect(codesOf(...matching('A | B'))).toEqual([nonExhaustiveMatch.code]);
    expect(codesOf(...matching('any(Sized & Shows)'))).toEqual([]);
    expect(codesOf(...matching('any(Shows)'))).toEqual([nonExhaustiveMatch.code]);
  });

  it('leaves a bare any a name, which binds', async () => {
    const declarations = ['fn kept(n: Int) -> Int:', '  match n:', '    case any: any + 1'];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('Int', 'kept(1)', declarations)).toBe(2);
  });

  it('passes over a downcast no type inside the any value meets, and runs', async () => {
    // Only `B`, which doesn't meet `Sized`, is ever put into an `any(Shows)` here.
    const declarations = [
      ...shapes,
      'fn sizeOf(x: any(Shows)) -> Int:',
      '  match x:',
      '    case any(Sized) as s: s.size()',
      '    case _: 0',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('Int', 'sizeOf(B{n: 2})', declarations)).toBe(0);
  });

  it('reports traits that do not resolve once, refusing the pattern and nothing after it', () => {
    expect(codesOf(...shapes, 'fn f(x: A) -> Bool: x is any(Int)')).toEqual([5102]);
    const matching = [
      ...shapes,
      'fn f(x: A | C) -> Int:',
      '  match x:',
      '    case any(Nope) as v: 1',
      '    case _: 2',
    ];
    expect(codesOf(...matching)).toEqual([4000]);
    expect(codesOf(...matching.slice(0, -1))).toEqual([4000]);
  });
});
