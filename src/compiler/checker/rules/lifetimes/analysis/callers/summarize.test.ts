/**
 * A summary relates no two members of one union value: the value given is one member, so a body
 * reading each on its own branch gives its callers nothing to apply between them. Named, the
 * effect made a caller's parameter a function it keeps (a false 5182).
 */

import { describe, expect, it } from 'vitest';
import { copiesOf } from '../../copies.test-kit.ts';

const main = `type Thunk<T> = inert fn() using{g: Int} -> T
type Expr<T> = T | Thunk<T>
fn valueOf<T>(e: Expr<T>) using{g: Int} -> T:
  match e:
    case Thunk<T> as f: f()
    case T as v: v
fn handsOn<T>(n: Expr<T>) using{g: Int} -> T: valueOf(n)
fn provides<T>(n: Expr<T>) -> T: Using{g: 1} { valueOf(n) }
`;

describe('a union read by member, one a function called', () => {
  it.each(['valueOf', 'handsOn', 'provides'])(
    'keeps neither member in the other, in %s',
    (name) => {
      expect(copiesOf(main, name).filter((line) => line.startsWith('keeps'))).toEqual([]);
    },
  );
});
