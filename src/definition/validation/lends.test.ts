/**
 * The lend verifier (lends.ts) over code written by hand: every path ends each lend once, the
 * innermost first, opens none across a wait or the call's end, reads none once it ended, and lets
 * go of no root a lend holds into.
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../definition.test-kit.ts';
import type { Instruction } from '../instructions/instruction.ts';
import type { CodeFunction } from '../tables/functions.ts';
import type { TypeDefinition } from '../tables/types.ts';
import { lendIssues as lendIssuesOf } from './lends.ts';

/** The type of the cell in register 0, counted, so a let-go of it lets go of what lends hold into. */
const types: readonly TypeDefinition[] = [
  {
    kind: 'extern',
    name: '_Cell<Int>',
    arguments: [{ kind: 'primitive', name: 'Int' }],
    disposable: false,
    heap: true,
    role: 'cell',
  },
];

const lendIssues = (code: CodeFunction) => lendIssuesOf(code, types);

/**
 * An entry of a cell (0), an `Int` key (1), two references (2, 3), a `Bool` (4) and a `Unit` (5),
 * running `instructions`.
 */
function entryRunning(instructions: readonly Instruction[]): CodeFunction {
  const unit = { kind: 'primitive', name: 'Unit' } as const;
  const reference = { kind: 'reference', to: unit } as const;
  return codeEntry(
    [
      { type: { kind: 'named', type: 0 }, borrowed: false },
      { type: { kind: 'primitive', name: 'Int' }, borrowed: false },
      { type: reference, borrowed: true },
      { type: reference, borrowed: true },
      { type: { kind: 'primitive', name: 'Bool' }, borrowed: false },
      { type: unit, borrowed: false },
    ],
    instructions,
  );
}

/** Register `into` lent the element `key` of the cell in register 0. */
function lend(into: number): Instruction {
  return {
    kind: 'lend',
    into,
    place: { root: { kind: 'cell', register: 0 }, path: [{ kind: 'element', key: 1 }] },
  };
}

/** Register `into` lent the element of the place register `outer` refers to. */
function nested(into: number, outer: number): Instruction {
  return {
    kind: 'lend',
    into,
    place: { root: { kind: 'reference', register: outer }, path: [{ kind: 'element', key: 1 }] },
  };
}

const endLend = (reference: number): Instruction => ({ kind: 'endLend', reference });
const returned: Instruction = { kind: 'return', value: 5, releasing: [] };

describe('the lend verifier', () => {
  it('passes lends ended innermost first on every path', () => {
    const code = entryRunning([lend(2), nested(3, 2), endLend(3), endLend(2), returned]);
    expect(lendIssues(code)).toEqual([]);
  });

  it('refuses ending an outer lend before the one inside it', () => {
    const code = entryRunning([lend(2), nested(3, 2), endLend(2), endLend(3), returned]);
    expect(lendIssues(code)).toEqual([
      'at 2 (endLend): ends lend 2, which is no innermost open lend.',
    ]);
  });

  it('refuses a lend open at a wait, and at the end of the call', () => {
    const atWait = entryRunning([
      lend(2),
      { kind: 'park', dst: 5, stop: 3, site: '', keeps: [] },
      endLend(2),
      returned,
    ]);
    expect(lendIssues(atWait)).toContain('at 1 (park): waits or ends the call with lend 2 open.');
    expect(lendIssues(entryRunning([lend(2), returned]))).toEqual([
      'at 1 (return): waits or ends the call with lend 2 open.',
    ]);
  });

  it('refuses paths reaching one instruction with different lends open', () => {
    const code = entryRunning([
      { kind: 'branch', condition: 4, whenTrue: 1, whenFalse: 2 },
      lend(2),
      endLend(2),
      returned,
    ]);
    expect(lendIssues(code)).toContain('at 2: paths reach it with different lends open.');
  });

  it('refuses a read of a lend once it ended, and letting go of the root it holds into', () => {
    const code = entryRunning([
      lend(2),
      { kind: 'letGo', registers: [0] },
      endLend(2),
      endLend(2),
      returned,
    ]);
    expect(lendIssues(code)).toEqual([
      'at 1 (letGo): lets go of or moves out of register 0 while lend 2 holds into it.',
      "at 3 (endLend): reads register 2, whose lend isn't open.",
      'at 3 (endLend): ends lend 2, which is no innermost open lend.',
    ]);
  });
});
