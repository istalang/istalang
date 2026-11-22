/**
 * Proposal 21's tests only an instantiation decides (phase 6b, §11.3, §8.1): a type pattern whose
 * meet with a value's type stays unreduced in a generic body tests that meet, which each
 * instantiation decides as it collapses a union, and a literal is compared once it runs.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../src/compiler/checker/diagnostics/index.ts';
import { codesOf, completionNamesAt, joinedCalls, runMain } from '../written-types.test-kit.ts';

describe('a test only an instantiation decides', () => {
  it("tests a type parameter's value per instantiation, as its meet (B157)", async () => {
    const declarations = [
      'fn isText<T>(x: T) -> Bool: x is String',
      'fn hasText<T>(x: T?) -> Bool: x is String',
      'fn textOf<T>(x: T) -> String:',
      '  match x:',
      '    case String as s: s',
      '    case _: "other"',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = [
      'isText("a")',
      'isText(1)',
      'isText<Int | String>("b")',
      'isText<Int | String>(2)',
      'hasText<String>(none)',
      'hasText("c")',
      'textOf("d")',
      'textOf(3)',
      'textOf<any(Stringable)>("e")',
      'textOf<any(Stringable)>(4)',
    ];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe(
      'true|false|true|false|false|true|d|other|e|other',
    );
  });

  it('binds the meet with `as`, read as the type the pattern names, at every instantiation', async () => {
    const declarations = [
      'fn tested<T>(x: T) -> String: if x is String as s: s + "!" else: "no"',
      'fn cased<T>(x: T) -> Int:',
      '  match x:',
      '    case Int as n: n + 1',
      '    case _: 0',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = '`${tested("a")}|${tested(1)}|${cased(1)}|${cased("a")}`';
    expect(await runMain('String', calls, declarations)).toBe('a!|no|2|0');
  });

  it('leaves the cases after a type test only an instantiation decides reachable (§11.4)', () => {
    for (const type of ['T', 'T?']) {
      expect(
        codesOf(`fn f<T>(x: ${type}) -> Int:`, '  match x:', '    case String: 1', '    case _: 2'),
      ).toEqual([]);
    }
  });

  it('compares a literal with a value only an instantiation decides, as it runs', async () => {
    const declarations = ['fn f<T>(x: T?) -> Bool: x is "a"'];
    expect(codesOf(...declarations)).toEqual([]);
    expect(await runMain('String', '`${f("a")}|${f("b")}|${f(1)}`', declarations)).toBe(
      'true|false|false',
    );
  });

  it('compares none with a union only an instantiation decides, as it runs', async () => {
    const declarations = [
      'fn tested<T>(x: T | Int) -> Bool: x is none',
      'fn cased<T>(x: T | Int) -> String:',
      '  match x:',
      '    case none: "none"',
      '    case _: "other"',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls =
      '`${tested<None>(none)}|${tested<String>("a")}|${cased<None>(none)}|${cased<String>(1)}`';
    expect(await runMain('String', calls, declarations)).toBe('true|false|none|other');
  });

  it('refuses taking apart a value an instantiation decides, once (5435)', () => {
    const declarations = ['struct Point { x: Int }', 'fn f<T>(p: T) -> Int:', '  match p:'];
    const cases = ['    case Point{x}: x', '    case _: 0'];
    expect(codesOf(...declarations, ...cases)).toEqual([
      checkerDiagnostics.takenApartUndecided.code,
    ]);
    expect(codesOf(...declarations, ...cases.slice(0, 1))).toEqual([
      checkerDiagnostics.takenApartUndecided.code,
    ]);
  });

  it('reports a variant taking apart a value an instantiation decides once, covering nothing (§11.4)', () => {
    const declarations = ['enum R { Ok(v: Int), Err(e: String) }', 'fn f<T>(x: T) -> Int:'];
    const codes = codesOf(...declarations, '  match x:', '    case R.Ok(v): v', '    case _: 0');
    expect(codes).toHaveLength(1);
    expect(codes).not.toContain(checkerDiagnostics.unreachableCase.code);
  });

  it("reports a tuple of another size than a type parameter's value once, deciding nothing", () => {
    expect(codesOf('fn f<T>(x: T) -> Bool: x is (_, _)')).toEqual([
      checkerDiagnostics.tupleArity.code,
    ]);
  });

  it('never answers false for an instance a bare generic name selects beside a type parameter', async () => {
    // Either reading holds: refused, as `(T | Box<Int>) - Box` is, or tested at the instance.
    const declarations = ['struct Box<V> { v: V }', 'fn f<T>(x: T | Box<Int>) -> Bool: x is Box'];
    const refused = codesOf(...declarations).length > 0;
    const call = 'f<Box<String>>(Box{v: "a"})';
    expect(refused || (await runMain('Bool', call, declarations)) === true).toBe(true);
  });

  it('tests the meet of a member an instantiation decides beside one the body decides', async () => {
    const declarations = ['fn text<T>(x: T | "a") -> Bool: x is String'];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['text<String>("b")', 'text<String>("a")', 'text<Int>(1)', 'text<Int>("a")'];
    expect(await runMain('String', joinedCalls(calls), declarations)).toBe('true|true|false|true');
  });

  it('tests for a type parameter as for the type each instantiation gives it (§11.3)', async () => {
    const declarations = [
      'fn first<T>(x: T | Int) -> Int:',
      '  match x:',
      '    case T: 1',
      '    case Int: 2',
      'fn last<T>(x: T | Int) -> Int:',
      '  match x:',
      '    case Int: 2',
      '    case T: 1',
      'fn met<T>(x: Int) -> Bool: x is T',
      'fn held<T>(x: any(Stringable)) -> Int:',
      '  match x:',
      '    case T: 1',
      '    case _: 2',
    ];
    expect(codesOf(...declarations)).toEqual([]);
    const calls = ['first<Int>(3)', 'first<String>("a")', 'first<String>(3)', 'last<Int>(3)'];
    const met = ['last<String>("a")', 'met<Int>(3)', 'met<String>(3)'];
    const inside = ['held<Int>(3)', 'held<Bool>(3)', 'held<any(Stringable)>(3)'];
    expect(await runMain('String', joinedCalls([...calls, ...met, ...inside]), declarations)).toBe(
      '1|1|2|2|1|true|false|1|2|1',
    );
  });

  it('covers by a type parameter only its own values, taking none apart (§11.3)', () => {
    const { nonExhaustiveMatch, notStructValue } = checkerDiagnostics;
    expect(codesOf('fn f<T>(x: Int) -> Int:', '  match x:', '    case T: 1')).toEqual([
      nonExhaustiveMatch.code,
    ]);
    expect(
      codesOf('fn f<T>(x: T | Int) -> Int:', '  match x:', '    case T{a}: 1', '    case _: 2'),
    ).toEqual([notStructValue.code]);
    expect(completionNamesAt('fn f<T>(x: T | Int) -> Int:', '  match x:', '    case ‸')).toContain(
      'T',
    );
  });
});
