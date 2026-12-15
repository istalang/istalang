/**
 * Proposal 25B, Rule 4 (§6.1, §6.4): a function value shows its parameters' words on hover. What
 * the words mean through checking and running is a conformance test
 * (test/conformance/06-functions/01-function-declarations/).
 */

import { describe, expect, it } from 'vitest';
import { hoverCodeAt } from '../../test/written-types.test-kit.ts';

describe('function values', () => {
  it('show their words on hover', () => {
    const functions = [
      'fn reads(xs: Array<Int>): ()',
      'fn keeps(esc xs: Array<Int>): ()',
      'fn changes(mut xs: Array<Int>): ()',
    ];
    expect(hoverCodeAt(...functions, 'fn main(): _ = ke‸eps')).toContain(
      'fn keeps(esc xs: Array<Int>) -> Unit',
    );
  });
});
