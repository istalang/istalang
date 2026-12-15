/**
 * An alias named in a struct constraint's entry keeps its own spelling where a type is printed
 * (docs/proposals/4-computed-types.md §2). Associated types and struct constraints themselves are
 * conformance tests (test/conformance/08-generics-and-traits/02-traits/,
 * test/conformance/08-generics-and-traits/05-type-conditions/).
 */

import { describe, expect, it } from 'vitest';
import { spelledTypeOf } from '../written-types.test-kit.ts';

describe('an alias in a struct constraint entry', () => {
  it('keeps its own spelling', () => {
    const decls = [
      'type Label = String',
      'fn readLabel<S: { name: Label }>(s: S) -> String: s.name',
    ];
    expect(spelledTypeOf('Label', decls)).toBe('Label');
  });
});
