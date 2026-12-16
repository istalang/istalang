/**
 * Folding across optional layouts (docs/work/bundle-shrink/plan.md § P2c): a generic that takes a
 * `T?` apart, widens into it, or nests it, is alike whether `T` is a 2- or 3-member union or is
 * itself optional, so those instances share one entry, and each still gives what its own concrete
 * code would. `union-layouts.test.ts` covers `T` as a union at the top; these cover `T?` as the
 * argument, a `case found` binding, and `T??`.
 */

import { describe, expect, it } from 'vitest';
import { definitionOf, mainGives, programRunning } from '../../../../../test/main-runs.test-kit.ts';
import { longTestTimeout } from '../../../../../test/timeouts.ts';
import { lines } from '../../../parser/parse.test-kit.ts';
import { entriesNamed, sharedEntries } from './folding.test-kit.ts';

/** Generics that match a `T?`, widen into one and nest one, called through typed parameters. */
const declarations = lines(
  'type Two = "a" | "b"',
  'type Three = "x" | "y" | "z"',
  'fn orElse<T>(value: T?, fallback: T) -> T:',
  '  match value:',
  '    case None: fallback',
  '    case found: found',
  'fn widened<T>(value: T, keep: Bool) -> T?: if keep: value else: none',
  'fn rewrap<T>(value: T?, keep: Bool) -> T??: if keep: value else: none',
  'fn twoOf(v: Two?, keep: Bool) -> String: `${orElse<Two>(v, "a")} ${widened(v, keep) is None} ${rewrap(v, keep) is None}`',
  'fn threeOf(v: Three?, keep: Bool) -> String: `${orElse<Three>(v, "x")} ${widened(v, keep) is None} ${rewrap(v, keep) is None}`',
);

const body = [
  '[',
  '  twoOf("b", true), twoOf(none, true), twoOf("a", false),',
  '  threeOf("z", true), threeOf(none, true), threeOf("y", false),',
  ']',
].join('\n');

describe('folding across optional layouts', () => {
  it('shares one entry among instances whose T? or T?? has 2 or 3 members', {
    timeout: longTestTimeout,
  }, () => {
    const definition = definitionOf(programRunning('Array<String>', body, declarations));
    const shared = sharedEntries(definition);
    for (const generic of ['orElse', 'widened', 'rewrap']) {
      const named = entriesNamed(definition, `/pkg/main.${generic}<`);
      expect(named, generic).toHaveLength(1);
      expect(shared.get(named[0] ?? ''), generic).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives what each instance’s own code gives', async () => {
    expect(await mainGives('Array<String>', body, declarations)).toEqual([
      'b false false',
      'a true true',
      'a true true',
      'z false false',
      'x true true',
      'y true true',
    ]);
  });
});
