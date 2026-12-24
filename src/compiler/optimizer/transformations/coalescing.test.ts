/**
 * Merging copies (coalescing.ts) in one pass, however many write one register: a pass finds every
 * fact of the entry, so a pass per write costs the entry's size squared.
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../../../definition/definition.test-kit.ts';
import type { Instruction } from '../../../definition/instructions/instruction.ts';
import type { CodeFunction, RegisterEntry } from '../../../definition/tables/functions.ts';
import { entryFacts } from '../entry-facts.ts';
import { withCoalescedRegisters } from './coalescing.ts';

const int: RegisterEntry = { type: { kind: 'primitive', name: 'Int' }, borrowed: false };

/** The instructions of `registers` registers running `instructions` after one pass. */
function coalesced(
  registers: number,
  instructions: readonly Instruction[],
  parameters: CodeFunction['parameters'] = [],
) {
  const declared = Array.from({ length: registers }, () => int);
  const code = { ...codeEntry(declared, instructions), parameters };
  return withCoalescedRegisters(code, entryFacts(code, [])).instructions;
}

describe('withCoalescedRegisters', () => {
  it('merges every value a variable is given, in one pass', () => {
    const values = [1, 2, 3, 4, 5];
    const writes = values.flatMap((value): Instruction[] => [
      { kind: 'constant', dst: value, constant: 0 },
      { kind: 'move', dst: 0, src: value },
    ]);
    const merged = coalesced(6, [...writes, { kind: 'return', value: 0, releasing: [] }]);
    expect(merged.filter(({ kind }) => kind === 'move')).toEqual([]);
  });

  it('merges into the one parameter a group holds, and never two', () => {
    const parameter = { hasDefault: false };
    const merged = coalesced(
      3,
      [
        { kind: 'move', dst: 2, src: 0 },
        { kind: 'move', dst: 2, src: 1 },
        { kind: 'return', value: 2, releasing: [] },
      ],
      [parameter, parameter],
    );
    expect(merged).toEqual([
      { kind: 'move', dst: 0, src: 1 },
      { kind: 'return', value: 0, releasing: [] },
    ]);
  });

  it('keeps apart a register written while one already merged into the other is live', () => {
    // 0 and 1 merge; 2 may not join them, as 1 is read after 2 is written.
    const merged = coalesced(4, [
      { kind: 'constant', dst: 1, constant: 0 },
      { kind: 'move', dst: 0, src: 1 },
      { kind: 'constant', dst: 2, constant: 0 },
      { kind: 'move', dst: 3, src: 0 },
      { kind: 'move', dst: 0, src: 2 },
      { kind: 'return', value: 3, releasing: [0] },
    ]);
    const [first, second] = merged.filter((each) => each.kind === 'constant');
    expect(first?.dst).not.toBe(second?.dst);
  });
});
