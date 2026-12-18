/**
 * Folding across union layouts: a generic's code over `T?`, or over a union of literals taken as
 * `String`, is alike however many members an instantiation's `T` has, so those instances share one
 * entry, and each still gives what its own concrete code would.
 */

import { describe, expect, it } from 'vitest';
import { definitionOf, mainGives, programRunning } from '../../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { lines } from '../../../parser/parse.test-kit.ts';
import { entriesNamed, sharedEntries } from './folding.test-kit.ts';

/** Generics over `T?` and over a key union, instantiated at unions differing in member count. */
const optionals = lines(
  'type Two = "a" | "b"',
  'type Three = "x" | "y" | "z"',
  'fn twoOf() -> Two: "b"',
  'fn threeOf() -> Three: "z"',
  'fn present<T>(value: T?) -> Bool: if value is None: false else: true',
  'fn widened<T>(value: T, keep: Bool) -> T?: if keep: value else: none',
  'fn spelled<C: { [_]: Int }>(cases: C, key: (keyof(C))?) -> String:',
  '  const named: String? = key',
  '  named ?? "-"',
);

/** Each generic called at a 2-member and a 3-member union, and `present`, `widened` at `Int`. */
const calls = [
  'const two = twoOf()',
  'const three = threeOf()',
  '[',
  '  `${present(widened(two, true))} ${present(widened(three, false))} ${present(widened(1, true))}`,',
  '  `${spelled(struct{a: 1, b: 2}, "b")} ${spelled(struct{x: 1, y: 2, z: 3}, "z")} ${spelled(struct{x: 1, y: 2, z: 3}, none)}`,',
  ']',
].join('\n');

describe('folding across union layouts', () => {
  it('shares one entry among instances whose T has 2 or 3 members', {
    timeout: longTestTimeout,
  }, () => {
    const definition = definitionOf(programRunning('Array<String>', calls, optionals));
    const shared = sharedEntries(definition);
    for (const generic of ['present', 'widened', 'spelled']) {
      const named = entriesNamed(definition, `/pkg/main.${generic}<`);
      const literals = named.filter((name) => !name.includes('Int'));
      expect(literals, generic).toHaveLength(1);
      expect(shared.get(literals[0] ?? ''), generic).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives what each instance’s own code gives', async () => {
    expect(await mainGives('Array<String>', calls, optionals)).toEqual([
      'true false true',
      'b z -',
    ]);
  });
});
