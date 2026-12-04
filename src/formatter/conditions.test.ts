/**
 * Conditions (proposal 22): each keyword part prints its word before its operand, a bare one its
 * operand alone, after a binder's `:` or an entry's; a shape declaration prints as a struct's does;
 * braces print `struct` only where their site doesn't already make them a struct type; a group
 * keeps its parentheses.
 */

import { describe, expect, it } from 'vitest';
import { lines } from './format.test-kit.ts';
import { formatText } from './format.ts';

describe('the new spellings', () => {
  it('print as written', () => {
    const text = lines(
      'fn a<T: Comparable & Hashable>(t: T): t',
      'fn b<T extends Point, U within T>(t: T): t',
      'fn c<S in Status and Comparable>(s: S): s',
      'fn d<T: None or extends Point>(t: T): t',
      'fn e<T: (None or extends Point) and Named, U: (Int, String), V: (Int | None)?>(t: T):',
      '  t',
      '',
      'type G<T> = match T:',
      '  case Box<infer V: Int> or Array<infer W within Int>: V',
      '  case _: Never',
    );
    expect(formatText(text)).toBe(text);
  });

  it('print braces as a shape, `struct` braces as a struct type', () => {
    const text = lines(
      'fn e<T: { x: Int, [_]: Stringable }, U: struct { x: Int }>(t: T):',
      '  t',
      '',
      'fn f<T: { meta: exactly { id: Int }, tag: within String }>(t: T):',
      '  t',
    );
    expect(formatText(text)).toBe(text);
  });

  it('print a keyword condition at a nested position', () => {
    const text = lines(
      'fn a<T: Box<within Int?>, U: (exactly Int, in Status), V: struct { x: Int, y: _ }>(t: T):',
      '  t',
    );
    expect(formatText(text)).toBe(text);
  });

  it('print `in` and the empty shape', () => {
    const text = lines(
      'fn a<T: Comparable & Hashable, S in Status>(t: T): t',
      'fn b<S: { title: String, [_]: Stringable }>(s: S): s',
      'fn c<S: {}>(s: S): s',
    );
    expect(formatText(text)).toBe(text);
  });
});

describe('a shape declaration', () => {
  it('prints in braces while it fits, as a struct declaration does', () => {
    const text = lines('shape Priced<T> { price: T, [_]: Stringable }');
    expect(formatText(text)).toBe(text);
  });

  it('prints its entries indented under its `:` past the width', () => {
    const text = lines(
      'shape Listing:',
      '  title: String',
      '  price: within Int',
      '  seller: { name: String, rating: extends Comparable }',
      '  [_]: Stringable',
    );
    expect(formatText(text)).toBe(text);
  });
});
