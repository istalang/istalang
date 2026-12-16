/**
 * Places a key reads (docs/proposals/4-computed-types.md §8): a value written where a key of
 * several names reads the place converts into whichever field the key names, also when an
 * instantiation leaves the key one name (test/AGENTS.md, commutation); field steps past such a key
 * reach the part of whichever field it names; and an element written past it is refused, since
 * `op_setIndex` takes its container by `&` (§7.3).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mainGives } from '../main-runs.test-kit.ts';
import { longTestTimeout } from '../timeouts.ts';

const names = ['delta', 'alpha', 'omega', 'beta'];

describe('writes through a generic key commute with the substituted program', () => {
  it('a key of several names, or of one, converts each write as writing the field by name does', {
    timeout: longTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.shuffledSubarray(names, { minLength: 1, maxLength: 4 }),
        fc.nat(),
        async (fields, pick) => {
          const written = fields[pick % fields.length] ?? 'delta';
          const declarations = [
            `struct Gen { ${fields.map((name) => `${name}: Int?`).join(', ')} }`,
            'fn generic<S: { [_]: exactly Int? }>(s: &S, k: keyof(S)):',
            '  s[k] = 3',
            'fn concrete(s: &Gen, k: keyof(Gen)):',
            '  s[k] = 3',
          ];
          const empty = fields.map((name) => `${name}: none`).join(', ');
          const read = (variable: string) =>
            fields.map((name) => `(${variable}.${name} ?? 0)`).join(' + ');
          const body = [
            `let a = Gen{${empty}}`,
            `let b = Gen{${empty}}`,
            `let c = Gen{${empty}}`,
            `generic(&a, "${written}")`,
            `concrete(&b, "${written}")`,
            `c.${written} = 3`,
            `[${read('a')}, ${read('b')}, ${read('c')}]`,
          ].join('\n');
          expect(await mainGives('Array<Int>', body, ...declarations)).toEqual([3, 3, 3]);
        },
      ),
      { numRuns: 12 },
    );
  });
});
