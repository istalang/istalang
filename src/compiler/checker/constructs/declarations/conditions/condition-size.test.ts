/**
 * A condition's size (Rule 2, as proposal 21 budgets questions): its groups distributed, a
 * condition with more alternatives than the checker works out is reported once, where it is
 * written, and read as the error type; one only combined from others past it is known less
 * precisely, never wrongly.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';
import { codesOf, spansOf } from './conditions.test-kit.ts';

/** `count` groups of three alternatives each, joined by `and`: 3^count alternatives distributed. */
const groups = (count: number, prefix = 'a') =>
  Array.from(
    { length: count },
    (_, group) =>
      `(extends {${prefix}${group}0: Int} or extends {${prefix}${group}1: Int} or extends {${prefix}${group}2: Int})`,
  ).join(' and ');

describe('a condition too large to distribute', () => {
  it('is checked where its groups distribute to few enough alternatives', () => {
    expect(codesOf(`fn f<T: ${groups(5)}>(t: T) -> Int: 0`)).toEqual([]);
  });

  it.each([6, 12])('is reported, never built, with %i groups', (count) => {
    expect(codesOf(`fn f<T: ${groups(count)}>(t: T) -> Int: 0`)).toEqual([
      checkerDiagnostics.conditionTooLarge.code,
    ]);
  });

  it('is reported where shapes met name one field, each entry small, their meet too large', () => {
    const entry = (prefix: string) => `{ x: ${groups(4, prefix)} }`;
    expect(spansOf(`fn f<S: ${entry('a')} and ${entry('b')}>(s: S) -> Int: 0`)).toEqual([
      `${entry('a')} and ${entry('b')}`,
    ]);
  });

  it.each([
    [
      'a shape declaration’s entry, the shape used',
      'shape A { x: LARGE }\nfn f<S: A>(s: S) -> Int: 0\nfn g<S: A>(s: S) -> Int: 0',
    ],
    ['an entry written in a bound', 'fn f<T: { x: LARGE }>(t: T) -> Int: 0'],
  ])('is reported once, where it is written, not where a condition holds it: %s', (_, program) => {
    expect(spansOf(program.replace('LARGE', groups(6)))).toEqual([groups(6)]);
  });

  it('counts every alternative, a plain `or` of them too', () => {
    const alternatives = (count: number) =>
      Array.from({ length: count }, (_, at) => `extends {f${at}: Int}`).join(' or ');
    expect(codesOf(`fn f<T: ${alternatives(256)}>(t: T) -> Int: 0`)).toEqual([]);
    expect(codesOf(`fn f<T: ${alternatives(257)}>(t: T) -> Int: 0`)).toEqual([
      checkerDiagnostics.conditionTooLarge.code,
    ]);
  });
});

describe('a condition too large to distribute, where it is written', () => {
  const large = groups(6);

  it.each([
    ['a function’s bound', `fn f<T: ${large}>(t: T) -> Int: 0`],
    ['a struct’s bound', `struct Big<T: ${large}> { t: T }`],
    ['a case', `type K<T> = match T:\n  case ${large}: Int\n  case _: String`],
    ['a nested position', `fn f<T: Box<${large}>>(t: T) -> Int: 0`],
  ])('is reported once, at its own text: %s', (_, program) => {
    expect(spansOf(program)).toEqual([large]);
  });

  it('is reported at each declaration writing one', () => {
    const second = groups(6, 'b');
    expect(
      spansOf(`fn f<T: ${large}>(t: T) -> Int: 0`, `fn g<T: ${second}>(t: T) -> Int: 0`),
    ).toEqual([large, second]);
  });

  it('is not the error type’s to fail a call that meets it', () => {
    expect(codesOf(`fn f<T: ${large}>(t: T) -> Int: 0`, 'fn g(p: Point) -> Int: f(p)')).toEqual([
      checkerDiagnostics.conditionTooLarge.code,
    ]);
  });
});

describe('a condition past the size only where conditions are combined, none written past it', () => {
  const ors = (count: number, prefix: string) =>
    Array.from({ length: count }, (_, at) => `extends {${prefix}${at}: Int}`).join(' or ');

  it('keeps what every alternative of a meet’s parts asks, a correct call kept', () => {
    expect(
      codesOf(
        'fn g<T: Named>(t: T) -> Int: 0',
        `fn f<A: Named and ${groups(4)}, B: ${groups(4, 'b')}>(x: A & B) -> Int: g(x)`,
      ),
    ).toEqual([]);
  });

  it('keeps what every alternative of a meet’s parts asks, a wrong call reported', () => {
    expect(
      codesOf(
        'fn g<T: Named>(t: T) -> Int: 0',
        `fn f<A: ${groups(4)}, B: ${groups(4, 'b')}>(x: A & B) -> Int: g(x)`,
      ),
    ).toEqual([checkerDiagnostics.notConforming.code]);
  });

  it('is reported where an `any` type’s shapes meet past it, never taken as what it asks', () => {
    const shapes = `{ x: ${groups(4)} } & { x: ${groups(4, 'b')} }`;
    expect(spansOf(`fn f(x: any(${shapes})) -> Int: 0`)).toEqual([`{ x: ${groups(4)} }`]);
  });

  it('reports a case the earlier cases, together past it, leave unreachable', () => {
    const cases = [ors(150, 'p'), ors(150, 'q'), 'extends {p0: Int}'];
    expect(
      spansOf(
        `type K<T> = match T:\n${cases.map((each) => `  case ${each}: Int\n`).join('')}  case _: String`,
      ),
    ).toEqual(['extends {p0: Int}']);
  });
});
