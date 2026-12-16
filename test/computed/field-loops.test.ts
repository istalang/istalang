/**
 * Field loops (docs/proposals/4-computed-types.md §5, spec §11.2): `for key, value in ...x:` runs its
 * body once per field of `x`, in name order, as the body written out once per field. Each pass is
 * checked on its own (each field's overloads), constrained type parameters are checked once per
 * named entry and once for the others, the loop is a loop for `break`, `continue`, labels and
 * `await`, and its key is a single key. Its commute law (a generic loop instantiated, the loop over
 * the concrete struct, and the body written out by hand agree) is a combination set
 * (test/conformance/combinations/equivalences/field-loops.ts).
 */

import { describe, expect, it } from 'vitest';
import { hoverCodeAt } from '../written-types.test-kit.ts';

describe('a field loop in an editor', () => {
  it("hovers its key and value as every pass's, joined", () => {
    const loop = (cursor: string) => [
      'struct P { b: String, a: Int }',
      'fn f(p: P):',
      '  for k, v in ...p:',
      `    _ = ${cursor}`,
    ];
    expect(hoverCodeAt(...loop('‸k'))).toEqual(['(variable) k: "a" | "b"']);
    expect(hoverCodeAt(...loop('‸v'))).toEqual(['(variable) v: Int | String']);
  });
});
