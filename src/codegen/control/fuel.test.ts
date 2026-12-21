/**
 * Where compiled code spends fuel (fuel.ts): every cycle of an entry's control flow passes an
 * instruction that spends, so no loop runs without paying per turn, whichever form prints it; and
 * every entry spends as it starts.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import { successorsOf } from '../../definition/instructions/instruction.ts';
import type { CodeFunction } from '../../definition/tables/functions.ts';
import { emitEntry } from '../entry.ts';
import { entries } from './control.test-kit.ts';
import { jumpedBackTo, spendingFuel } from './fuel.ts';

/** Whether `entry`'s control flow, without the instructions in `cut`, has a cycle. */
function cycles(entry: CodeFunction, cut: ReadonlySet<number>): boolean {
  const state = new Map<number, 'open' | 'done'>();
  const visit = (at: number): boolean => {
    if (cut.has(at) || at >= entry.instructions.length || state.get(at) === 'done') {
      return false;
    }
    if (state.get(at) === 'open') {
      return true;
    }
    state.set(at, 'open');
    const instruction = entry.instructions[at];
    const found =
      instruction !== undefined && successorsOf(instruction, at).some((next) => visit(next));
    state.set(at, 'done');
    return found;
  };
  return entry.instructions.some((_, at) => visit(at));
}

describe('fuel in compiled code', () => {
  it('leaves no cycle of control flow that passes no instruction spending', () => {
    fc.assert(
      fc.property(entries, (entry) => {
        expect(cycles(entry, jumpedBackTo(entry))).toBe(false);
      }),
      { numRuns: 500 },
    );
  });

  it('spends as an entry starts, and where a loop turns', () => {
    const entry = codeEntry(
      [],
      [
        { kind: 'letGo', registers: [] },
        { kind: 'branch', condition: 0, whenTrue: 0, whenFalse: 2 },
        { kind: 'return', value: 0, releasing: [] },
      ],
    );
    expect(jumpedBackTo(entry)).toEqual(new Set([0]));
    const { lines, instructions } = emitEntry({
      naming: 'indexed',
      index: 0,
      entry,
      functions: [entry],
      types: [],
      constants: [],
      dictionaries: [],
      onFrames: false,
      typesCells: false,
    });
    expect(lines[1]?.trim()).toBe(spendingFuel);
    const spending = lines.flatMap((line, at) => (line.includes(spendingFuel) ? [at] : []));
    expect(spending.map((at) => instructions[at])).toEqual([-1, 0]);
  });
});
