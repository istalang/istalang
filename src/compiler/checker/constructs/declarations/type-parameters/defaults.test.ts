/**
 * A default meets its own conditions (proposal 22, Rule 2): where it is declared when neither it nor
 * its condition names another parameter, else where an instantiation fills it.
 */

import { describe, expect, it } from 'vitest';
import { reportedCodes } from '../../../check.test-kit.ts';
import { checkerDiagnostics } from '../../../diagnostics/index.ts';

const { notConforming, notMemberArgument, unmetCondition } = checkerDiagnostics;

const socket = 'struct Socket { fd: Int }';

describe('a default meets its own conditions', () => {
  it.each([
    ['struct V<T: Stringable = Socket> { n: Int }', notConforming.code],
    ['fn h<T: Int? = String>(t: Array<T>) -> Int: 1', unmetCondition.code],
    ['struct X<K in Persistence = Int> { n: Int }', notMemberArgument.code],
  ])('where it is declared, standing alone: %s', (line, code) => {
    expect(reportedCodes(`${socket}\n${line}\n`)).toEqual([code]);
  });

  it('accepts one meeting them', () => {
    expect(
      reportedCodes(
        `${socket}\nstruct V<T: Stringable = Int, K: Persistence = Never> { n: Int }\n`,
      ),
    ).toEqual([]);
  });

  it('where an instantiation fills it, naming another parameter', () => {
    const declared = 'struct W<A, T: Stringable = A> { a: A }';
    expect(reportedCodes(`${socket}\n${declared}\n`)).toEqual([]);
    expect(reportedCodes(`${socket}\n${declared}\nfn use(w: W<Socket>) -> Int: 1\n`)).toEqual([
      notConforming.code,
    ]);
    expect(reportedCodes('trait Tr<T: Stringable = Self> { fn f(self: Self) -> Int }\n')).toEqual(
      [],
    );
  });
});
