/**
 * What a type is known to meet (known.ts), as checking a program reads it: a known struct's field
 * named by a key not known yet meets what every field it may name gives in common.
 */

import { describe, expect, it } from 'vitest';
import { reported } from '../../../check.test-kit.ts';

const wrapped = [
  'trait Node { type Scope, fn scope(self: Self) -> Self.Scope }',
  'struct Field { value: String?, type Scope = String? }',
  'fn scope(self: Field) -> String?: self.value',
  'trait Wrapper:',
  '  type Inner: Node',
  '  fn inner(self: Self) -> Self.Inner',
  'struct Wrap { field: Field, type Inner = Field }',
  'fn inner(self: Wrap) -> Field: self.field',
  'struct Pair { a: Wrap, b: Wrap }',
].join('\n');

describe("a known struct's field by a key not known yet", () => {
  it.each([
    [
      'an associated type of an associated type',
      'fn f<K in keyof(Pair)>(h: Pair, k: K) -> Pair[K].Inner.Scope: h[k].inner().scope()',
    ],
    ['its keys', 'fn f<K in keyof(Pair)>(h: Pair, k: K) -> keyof(Pair[K]): "field"'],
  ])('meets the type every field it may name has: %s', (_case, use) => {
    expect(reported(`${wrapped}\n${use}`).codes).toEqual([]);
  });
});
