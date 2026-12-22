/**
 * What a catch over code written by hand lists and where a moved-out register is emptied
 * (registers/unwinding.ts); the corpus sweep holds both to the verifier's states and to a
 * forward walk of what codegen writes over every program (test/sweep/checks/exact-catches.ts).
 */

import { describe, expect, it } from 'vitest';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import { handWrittenEntry } from '../../definition/validation/ownership.test-kit.ts';
import { unwindingOf } from './unwinding.ts';

/** The analysis of `instructions`, its counted registers (1, 2) the ones let go of. */
const unwinding = (instructions: readonly Instruction[]) =>
  unwindingOf(handWrittenEntry(instructions), (register) => register === 1 || register === 2);

const panicking: Instruction = { kind: 'primitive', dst: 3, op: 'stringConcat', operands: [1, 1] };

describe('what a panic unwinding through code reads of its registers', () => {
  it('lists only the registers that may own where an instruction may panic', () => {
    const { unwound } = unwinding([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'tuple', dst: 2, elements: [1] },
      { ...panicking, operands: [0, 0] },
      { kind: 'letGo', registers: [2] },
      { kind: 'return', value: 3, releasing: [1, 2] },
    ]);
    expect(unwound).toEqual([2]);
  });

  it('lists none where nothing may panic', () => {
    const { unwound } = unwinding([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'return', value: 3, releasing: [1] },
    ]);
    expect(unwound).toEqual([]);
  });

  it('empties a moved-out register only where the catch or a let-go reads it after', () => {
    const { readAfter } = unwinding([
      { kind: 'constant', dst: 1, constant: 0 },
      panicking,
      { kind: 'tuple', dst: 2, elements: [1] },
      { ...panicking, operands: [0, 0] },
      { kind: 'tuple', dst: 2, elements: [1] },
      { kind: 'return', value: 3, releasing: [2] },
    ]);
    expect([readAfter(2, 1), readAfter(4, 1)]).toEqual([true, false]);
  });

  it('empties a register let go of where a later let-go may find it owning on another path', () => {
    const { readAfter } = unwinding([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'branch', condition: 0, whenTrue: 2, whenFalse: 3 },
      { kind: 'letGo', registers: [1] },
      { kind: 'letGo', registers: [1] },
      { kind: 'return', value: 3, releasing: [] },
    ]);
    expect([readAfter(2, 1), readAfter(3, 1)]).toEqual([true, false]);
  });

  it('empties every register before a park, which saves them all in its frame', () => {
    const { readAfter } = unwinding([
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'tuple', dst: 2, elements: [1] },
      { kind: 'park', dst: 3, stop: 4, site: '', keeps: [] },
      { kind: 'return', value: 3, releasing: [2] },
      { kind: 'return', value: 3, releasing: [2] },
    ]);
    expect(readAfter(1, 1)).toBe(true);
  });

  it('reads nothing a write replaces before any reader', () => {
    const { readAfter } = unwinding([
      { kind: 'constant', dst: 1, constant: 0 },
      panicking,
      { kind: 'tuple', dst: 2, elements: [1] },
      { kind: 'constant', dst: 1, constant: 0 },
      panicking,
      { kind: 'return', value: 3, releasing: [1, 2] },
    ]);
    expect(readAfter(2, 1)).toBe(false);
  });
});
