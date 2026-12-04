/**
 * `any` over a struct type or a shape (proposal 22, Rule 1): the traits of its fields' getters,
 * one per entry giving one type, joined with any trait it names; a shared or extern struct, an
 * entry asking more than one type, `[_]` and a type that is no struct refused.
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const {
  entryNotConverted,
  fieldsOfHandle,
  noFieldConverted,
  notExtendable,
  othersNotConverted,
  typeMismatch,
  notConforming,
} = checkerDiagnostics;

describe('any over a struct type or a shape', () => {
  it.each([
    [
      'a struct type holding a wider struct',
      'fn f(p: any(Point)) -> Int: p.x\nfn g() -> Int: f(Point3{x: 1, y: 2, z: 3})',
    ],
    ['a shape', 'fn f(p: any({ x: Int })) -> Int: p.x\nfn g() -> Int: f(Point{x: 1, y: 2})'],
    ['a struct type written in braces', 'fn f(p: any(struct { x: Int })) -> Int: p.x'],
    ['a generic struct type', 'fn f(p: any(Box<Int>)) -> Int: p.v\nfn g() -> Int: f(Box{v: 1})'],
    [
      'a trait beside a shape',
      'fn f(p: any(Named & { title: String })) -> String: p.name() + p.title\nfn g() -> String: f(Label{title: "a"})',
    ],
    [
      'an entry within, in or exactly a type',
      'fn f(p: any({ x: in 1 | 2, y: exactly Int, z: Int? })) -> Int: p.y',
    ],
    [
      'a field read by its getter',
      'fn get title(self: Point) -> String: "p"\nfn f(p: any({ title: String })) -> String: p.title\nfn g() -> String: f(Point{x: 1, y: 2})',
    ],
    [
      'a field given within the entry',
      'fn f(p: any({ x: Int? })) -> Int?: p.x\nfn g() -> Int?: f(Point{x: 1, y: 2})',
    ],
    [
      'a type parameter storing the field',
      'fn f(p: any({ x: Int })) -> Int: p.x\nfn g<T: { x: Int }>(t: T) -> Int: f(t)',
    ],
    ['another any type whose fields give within', 'fn f(p: any(Point)) -> any({ x: Int? }): p'],
  ])('holds %s', (_, text) => {
    expect(codesOf(text)).toEqual([]);
  });

  it('is one type whichever way its fields are joined', () => {
    const same = [
      'fn f(p: any({ x: Int, y: Int })) -> any(Point): p',
      'fn g(p: any({ x: Int } & { y: Int })) -> any({ y: Int, x: Int }): p',
      'fn h(p: any(Pixel)) -> any({ x: Int }) & any({ y: Int }): p',
    ];
    expect(codesOf(...same)).toEqual([]);
  });

  it('holds no type lacking a field, and meets the trait it converts to, never the shape', () => {
    expect(
      codesOf('fn f(p: any({ x: Int })) -> Int: 1\nfn g() -> Int: f(Label{title: "a"})'),
    ).toEqual([typeMismatch.code]);
    expect(
      codesOf('fn f<T: Named>(t: T) -> Int: 1\nfn g(p: any({ x: Int })) -> Int: f(p)'),
    ).toEqual([notConforming.code]);
  });

  it.each([
    ['a shared struct', 'any(Lease)', fieldsOfHandle.code],
    ['a type that is no struct', 'any(Int)', notExtendable.code],
    ['an extends entry', 'any({ at: extends Point })', entryNotConverted.code],
    ['a trait entry', 'any({ who: Named })', entryNotConverted.code],
    ['an entry of alternatives', 'any({ x: Int or String })', entryNotConverted.code],
    ['[_]', 'any({ x: Int, [_]: Int })', othersNotConverted.code],
    ['a shape of no fields', 'any({})', noFieldConverted.code],
  ])('refuses %s', (_, written, code) => {
    expect(codesOf(`fn f(p: ${written}) -> Int: 1`)).toEqual([code]);
  });
  // P22 Rule 1: a shape entry built from `Self` makes `any(X)` naming it refused (object safety).
  it('refuses a shape whose entry names its `Self`, and takes its other shapes', () => {
    const chain = 'shape Chain { next: Self?, n: Int }';
    expect(codesOf(chain, 'fn f(c: any(Chain)) -> Int: 1')).toEqual([entryNotConverted.code]);
    expect(codesOf('shape Counted { n: Int }', 'fn f(c: any(Counted)) -> Int: c.n')).toEqual([]);
  });
});
