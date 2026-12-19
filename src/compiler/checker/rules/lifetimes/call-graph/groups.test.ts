/**
 * A recursive group is ordered by where its members are declared, module by module in the one
 * code-unit order of strings, so every host names it by the same first member.
 */

import { describe, expect, it } from 'vitest';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import { groupOf } from './groups.ts';

/** A declaration standing for itself: `groupOf` reads none of it, only `position`'s answer. */
const declared = (): FunctionDeclaration => ({}) as FunctionDeclaration;

describe('a recursive group', () => {
  it('orders its members by module in code-unit order, whatever the host locale', () => {
    const lower = declared();
    const upper = declared();
    const modules = new Map([
      [lower, '/pkg/b'],
      [upper, '/pkg/B'],
    ]);
    const group = groupOf(
      [
        { from: lower, to: upper },
        { from: upper, to: lower },
      ],
      lower,
      (declaration) => [modules.get(declaration) ?? '', 0],
    );
    expect(group.map((declaration) => modules.get(declaration))).toEqual(['/pkg/B', '/pkg/b']);
  });
});
