import { describe, expect, it } from 'vitest';
import { codes, demandsOf } from './copies.test-kit.ts';

// What a caller does with the parts of a result its callee made apart (proposal 25B, S1): a part
// made by `clone` is a holder of its own, so it asks nothing; but a part read out of the result is
// held by the result still, as every part of a result the callee did not make apart is.

const declarations = `struct P { l: Array<Int>, r: Array<Int> }
fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))
fn made(xs: Array<Int>) -> P: P{l: clone(xs), r: xs}
`;

/** The demands of `body` as `fn f()`'s, after `declarations`. */
function demandsIn(body: string) {
  return demandsOf(`${declarations}fn f():\n  ${body.replaceAll('\n', '\n  ')}`).codes;
}

describe('a part of a result read out and written while the result holds it', () => {
  it.each([
    ['a tuple part, the result read again', 'let r = pair([1])\nlet b = r.1\nb.push(2)\n_ = r.1'],
    ['a tuple part, by a pattern', 'let r = pair([1])\nlet (_, b) = r\nb.push(2)\n_ = r.1'],
    ['a struct field', 'let p = made([1])\nlet l = p.l\nl.push(2)\n_ = p.l'],
    ['the result written in place', 'let r = pair([1])\nlet b = r.1\nr.1.push(2)\n_ = b'],
    [
      'an element of an array made of it',
      'let r = pair([1])\nlet rows = [r.1]\nrows[0].push(2)\n_ = r.1',
    ],
    ['a loop pass', 'let r = pair([1])\nfor i in 0..2:\n  let b = r.1\n  b.push(i)\n  _ = r.1'],
  ])('is a demand, as it is of a value made here: %s', (_case, body) => {
    expect(
      demandsIn(body).filter((code) => code === codes.extra || code === codes.uncaused),
    ).not.toEqual([]);
  });

  it('asks nothing once the result holds no more of it', () => {
    expect(demandsIn('let r = pair([1])\nlet b = r.1\nb.push(2)\n_ = b')).toEqual([]);
    expect(demandsIn('let r = pair([1])\nlet b = r.0\nb.push(2)\n_ = b')).toEqual([]);
  });
});
