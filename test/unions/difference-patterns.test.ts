/**
 * Proposal 21's differences matched and taken apart (phase 6b, Rule 6, B158): a pattern takes a
 * difference apart as its left side, and exhaustiveness covers what its right side takes out
 * before any case, wherever the difference stands, so no case is asked for it and a case or an
 * `is` only it would reach is ruled out.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../src/compiler/binder/bind.test-kit.ts';
import { decidedValuesOf } from '../../src/compiler/checker/check.test-kit.ts';
import { diagnosedAt } from '../../src/compiler/compile.test-kit.ts';

describe('a difference matched and taken apart (Rule 6)', () => {
  it('decides `is` a pattern only the values it takes out would match always false (§11.1)', () => {
    for (const [subject, taken] of [
      ['(Bool, Bool) - (true, true)', '(true, true)'],
      ['(Int, Int) - (0, 0)', '(0, 0)'],
      ['((Bool, Bool) - (true, true), Int)', '((true, true), _)'],
    ]) {
      const text = `fn f(d: ${subject}) -> Bool: d is ${taken}`;
      const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista');
      const decided = decidedValuesOf(diagnostics);
      expect([subject, decided]).toEqual([subject, [false]]);
    }
  });
});
