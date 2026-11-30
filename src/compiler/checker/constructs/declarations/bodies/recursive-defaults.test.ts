/**
 * A type parameter's default naming its own declaration (§8.1): a default is a body, as an alias's
 * is, so a use leaving the parameter out refers to it, closing to one recursive type where a guard
 * breaks the cycle, reported as a default reaching itself (5112) where none does, irregular (5142)
 * where it passes other arguments, and infinite (5211) where its values would hold themselves.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { mainGives } from '../../../../../stdlib/prelude/prelude.test-kit.ts';
import { lines } from '../../../../parser/parse.test-kit.ts';
import {
  reported,
  reportedAskedBackwards,
  reportedCodes,
  unexplainedErrorTypes,
} from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const tag = 'struct Tag<T = Array<Tag>> { t: T }';

describe('a default naming its own declaration', () => {
  it('closes to the recursive type a use leaving it out stands for', async () => {
    const declarations = lines(tag, 'fn size(x: Tag) -> Int: x.t.length()');
    expect(reported(declarations)).toEqual(reportedNothing);
    expect(
      await mainGives('Int', 'return size(Tag{t: [Tag{t: []}, Tag{t: []}]})', declarations),
    ).toBe(2);
  });

  it('misfits as the recursive type it stands for', () => {
    expect(reportedCodes(lines(tag, 'fn f(x: Tag) -> Int: x'))).toEqual([
      checkerDiagnostics.typeMismatch.code,
    ]);
  });

  it.each([
    ['an alias putting it where it guards', 'type S<T = S> = Array<T>'],
    ['two structs naming each other', 'struct A<T = B> { a: T? }\nstruct B<U = A> { b: U? }'],
    ['an alias between', 'type L = Array<Tag>\nstruct Tag<T = L> { t: T }'],
    ['earlier parameters passed on', 'struct P<A, B = Array<P<A>>> { a: A, b: B }'],
    ['an optional field', 'struct Tag<T = Tag> { t: T? }'],
  ])('checks with %s', (_, text) => {
    expect(reportedCodes(text)).toEqual([]);
  });

  it.each([
    ['an alias putting it bare', 'type S<T = S> = T', checkerDiagnostics.defaultCycle.code],
    [
      'values holding themselves',
      'struct Tag<T = Tag> { t: T }\nfn f(x: Tag) -> Int: 0',
      checkerDiagnostics.recursiveField.code,
    ],
    [
      'an earlier default in its place',
      'struct Node<V = Int, C = Array<Node>> { v: V, c: C }',
      checkerDiagnostics.irregularDefault.code,
    ],
    // Two defaults of one declaration never close one group: each passes the other's parameters.
    [
      'a later default naming an earlier one',
      'struct P<B = Array<P>, C = Map<B, P>> { b: B, c: C }',
      checkerDiagnostics.irregularDefault.code,
    ],
  ])('reports %s', (_, text, code) => {
    expect(reportedCodes(text)).toEqual([code]);
  });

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
