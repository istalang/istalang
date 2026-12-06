/**
 * Primes telling apart the distinct parameters of one name that one message spells together: each
 * keeps the primes it first printed with, whatever prints between.
 */

import { describe, expect, it } from 'vitest';
import { alone, primesOf } from './printing.ts';

describe('primesOf', () => {
  it('primes each later parameter of a name once more, and repeats a parameter as it first read', () => {
    const printing = { ...alone, spelling: { parameters: new Map(), sharedNames: new Map() } };
    const [first, second, third, other] = [{}, {}, {}, {}];
    const read = [first, second, first, other, third, second].map((parameter) =>
      primesOf(printing, parameter === other ? 'U' : 'T', parameter),
    );
    expect(read).toEqual(['', "'", '', '', "''", "'"]);
  });

  it('primes nothing in a type spelled alone', () => {
    expect(primesOf(alone, 'T', {})).toBe('');
  });
});
