/**
 * The condition passes on hand-picked sources: each old spelling respelled for its site, and new
 * spellings left as they are, so neither pass rewrites its own output.
 */

import { describe, expect, it } from 'vitest';
import { applyEdits } from '../../../../src/foundation/text/edits.ts';
import { type Pass, readIsta } from '../../pass.ts';
import { conditions, conditionsExact } from './index.ts';

function rewritten(pass: Pass, text: string): string {
  return applyEdits(
    text,
    pass(readIsta('conditions.ista', text)).flatMap(({ edits }) => edits),
  );
}

describe('conditions-exact', () => {
  it.each([
    ['type T<X> = match X:\n  case { id: Int }: 1\n  case _: 2', 'case exactly { id: Int }: 1'],
    [
      'struct S<V> { view: any(View<{ inner: V }>) }',
      'struct S<V> { view: any(View<struct { inner: V }>) }',
    ],
    ['fn f<T: Box<{ x: Int }>>(t: T) -> Int: 0', 'fn f<T: Box<{ x: Int }>>(t: T) -> Int: 0'],
    ['shape Priced { price: Int }', 'shape Priced { price: Int }'],
  ])('%s', (text, expected) => {
    expect(rewritten(conditionsExact, text)).toContain(expected);
  });
});

describe('conditions', () => {
  it.each([
    ['fn f<T is Named>(t: T): ()', 'fn f<T: Named>(t: T): ()'],
    ['fn f<T is A & B>(t: T): ()', 'fn f<T: A & B>(t: T): ()'],
    ['fn f<S in Status is Named>(s: S): ()', 'fn f<S in Status and Named>(s: S): ()'],
    ['fn f<S is struct { x: Int }>(s: S): ()', 'fn f<S: { x: Int }>(s: S): ()'],
    ['fn f<S is struct>(s: S): ()', 'fn f<S: {}>(s: S): ()'],
    [
      'fn f<S is struct { a is struct { x: Int } }>(s: S): ()',
      'fn f<S: { a: { x: Int } }>(s: S): ()',
    ],
    ['fn f<S is struct { [_] is Named }>(s: S): ()', 'fn f<S: { [_]: Named }>(s: S): ()'],
    ['trait K { type Key is Named }', 'trait K { type Key: Named }'],
    [
      'type T<X> = match X:\n  case Box<infer V is Named>: V\n  case _: 1',
      'case Box<infer V extends Named>: V',
    ],
    [
      'type T<X> = match X:\n  case struct { id: infer K }: K\n  case _: 1',
      'case { id: infer K }: K',
    ],
    ['type T<X> = match X:\n  case struct: 1\n  case _: 2', 'case {}: 1'],
    ['fn f<T: Named>(t: T): ()', 'fn f<T: Named>(t: T): ()'],
  ])('%s', (text, expected) => {
    expect(rewritten(conditions, text)).toContain(expected);
  });
});
