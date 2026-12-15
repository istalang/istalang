/**
 * A type parameter's default naming its own declaration (§8.1): a default is a body, as an alias's
 * is, so a use leaving the parameter out refers to it, closing to one recursive type where a guard
 * breaks the cycle, reported as a default reaching itself (5112) where none does, irregular (5142)
 * where it passes other arguments, and infinite (5211) where its values would hold themselves.
 */

import { describe, expect, it } from 'vitest';
import { lines } from '../../../../parser/parse.test-kit.ts';
import {
  reported,
  reportedAskedBackwards,
  unexplainedErrorTypes,
} from '../../../check.test-kit.ts';

const tag = 'struct Tag<T = Array<Tag>> { t: T }';

describe('a default naming its own declaration', () => {
  it('reports alike in whatever order its types are asked', () => {
    const text = lines(tag, 'fn size(x: Tag) -> Int: x.t.length()');
    expect(reportedAskedBackwards(text)).toEqual(reported(text));
  });

  it.each(['type List< = { head: Int, tail: List? }', 'struct Tag<T = Tag'])(
    'explains what a broken one reads as the error type: %s',
    (text) => {
      expect(unexplainedErrorTypes(text)).toEqual([]);
    },
  );
});
