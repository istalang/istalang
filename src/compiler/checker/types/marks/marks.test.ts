/**
 * Mark parameters as their conditions make them (proposal 23): `K in` a set of kinds stands for one
 * kind of it, as any member parameter does, and `M: Live` for a kind within it, a written subset of
 * the kinds a mark as `Persistence` is.
 */

import { describe, expect, it } from 'vitest';
import { reportedNothing } from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

describe('a mark parameter, as its condition makes it', () => {
  it('takes only an argument its condition allows', () => {
    const codes = (source: string) => reported(source).codes;
    expect(
      codes('K fn onlyLive<K in Live>() -> Int: 1\nista fn main() -> Int: onlyLive<Ista>()'),
    ).toEqual([checkerDiagnostics.notMemberArgument.code]);
    expect(
      codes(
        'M fn run<M: Live>(f: Fn<(), Int, M>) -> Int: f()\nK fn pass<K in Persistence>(f: Fn<(), Int, K>) -> Int: run<K>(f)',
      ),
    ).toEqual([checkerDiagnostics.unmetCondition.code]);
    const misfit = codes('fn f(x: Future<Int, Int>): ()');
    expect(misfit).toContain(checkerDiagnostics.notMemberArgument.code);
    expect(misfit).not.toContain(checkerDiagnostics.oneKindOfEither.code);
  });

  it('takes a written subset of the marks as a mark, a head naming it', () => {
    expect(
      reported(`
M fn run<M: Live>(f: Fn<(), Int, M>) -> Int: f()
type Kinds = Live | Ista
K async fn wait<K in Kinds>(f: Fn<(), Future<Int, K>, K>) -> Int: await f()
live fn one() -> Int: 1
live async fn two() -> Int: 2
live async fn main() -> Int: run(one) + await wait(two)
`),
    ).toEqual(reportedNothing);
  });
});
