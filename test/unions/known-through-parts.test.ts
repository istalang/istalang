/**
 * A value of a parameter's difference keeps what the parameter's constraints say it holds (proposal
 * 21, Rule 6), so an editor offers their fields as completions. The reads themselves are conformance
 * tests (test/conformance/04-types/02-unions/).
 */

import { describe, expect, it } from 'vitest';
import { completionNamesAt } from '../written-types.test-kit.ts';

describe("a value of a parameter's difference, as the parameter's constraints know it", () => {
  it('offers the fields its constraints name as completions', () => {
    expect(
      completionNamesAt(
        'fn titleOf<T: { title: String }>(x: T?) -> String:',
        '  match x:',
        '    case none: "none"',
        '    case v: v.‸',
      ),
    ).toContain('title');
  });
});
