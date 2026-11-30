/**
 * A tuple pattern takes apart the tuple a value is laid out as (element-parts.ts, §4.5, proposal 21
 * Rule 6): a meet with a tuple among its parts, or a difference over one, selects, destructures and
 * is covered as that tuple, and `Unit` as the empty one, as `t.0` reads them.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { lines } from '../../../../../parser/parse.test-kit.ts';
import { reported } from '../../../../check.test-kit.ts';

describe('a tuple pattern', () => {
  it('takes apart a value laid out as a tuple: a meet with one, a difference over one, Unit', () => {
    const source = lines(
      'fn byCase<T>(x: (Bool, Bool) & T) -> Int:',
      '  match x:',
      '    case (true, _): 1',
      '    case (false, _): 2',
      'fn byMember<T>(x: ((Int, Int) & T)?) -> Int:',
      '  match x:',
      '    case (p, _): p',
      '    case none: 0',
      'fn declared<T>(x: (Int, Int) & T) -> Int:',
      '  const (p, q) = x',
      '  p + q',
      'fn difference(x: (Int, Int) - (0, 0)) -> Int:',
      '  const (p, q) = x',
      '  match x:',
      '    case (a, _): a + p + q',
      'fn unit(x: Int | ()) -> Int:',
      '  const () = ()',
      '  match x:',
      '    case (): 0',
      '    case Int as n: n',
    );
    expect(reported(source)).toEqual(reportedNothing);
  });
});
