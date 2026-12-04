/**
 * Where the compiler still departs from what §8.5 and §4.2 say (found checking phase 7a's spec
 * text against the checker). Each case states the spec's behaviour and is marked `fails`: it passes
 * while the departure stands and fails the day it is fixed, which is the cue to drop the mark
 * (tracker B250, B251).
 */

import { describe, expect, it } from 'vitest';
import { checkerDiagnostics } from '../../../../diagnostics/index.ts';
import { codesOf } from './conditions.test-kit.ts';

const { readOnlyPart } = checkerDiagnostics;

describe('a struct type bound is settled on, never a declared struct meeting its fields (§8.5 "Below is set inclusion")', () => {
  const bound = 'fn f<T: struct { x: Int, y: Int }>(p: T) -> Int: p.x';

  it('settles on the struct type for a written struct literal', () => {
    expect(codesOf(bound, 'fn main() -> Int: f(struct { x: 1, y: 2 })')).toEqual([]);
  });

  // §8.5: "`f(pixel)` settles `T` on the struct type and converts the argument".
  it.fails('settles on the struct type for a declared struct, converting the argument', () => {
    expect(codesOf(bound, 'fn main(p: Pixel) -> Int: f(p)')).toEqual([]);
  });
});

describe('a field every member of a union of shared structs names is read-only through `->` (§4.2 "Using one")', () => {
  const handles = 'shared struct Account { id: Int }\nshared struct Device { id: Int }';

  // Members that differ in another field are refused (shared-fields.spec.test.ts); members of one
  // layout are not.
  it.fails('refuses a write when the members store the field alike', () => {
    expect(codesOf(handles, 'fn f(x: Account | Device):\n  x->id = 3')).toEqual([
      readOnlyPart.code,
    ]);
  });
});
