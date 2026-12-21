/**
 * Every park of an entry on its frame record leaves through one line saving its registers
 * (jumping.ts), so its code grows with its parks plus its registers: a save at each park made a
 * function awaiting 600 calls too large for V8's arm64 baseline compiler, which aborted the process.
 */

import { describe, expect, it } from 'vitest';
import { codeEntry } from '../../definition/definition.test-kit.ts';
import type { Instruction } from '../../definition/instructions/instruction.ts';
import { emitEntry } from '../entry.ts';

const int = { kind: 'primitive', name: 'Int' } as const;

/** The lines of an entry on its frame record of `registers` registers, parking `parks` times. */
function parkingLines(registers: number, parks: number): readonly string[] {
  const instructions: Instruction[] = [
    ...Array.from(
      { length: parks },
      (_, at): Instruction => ({
        kind: 'park',
        dst: 0,
        stop: parks,
        site: `@${String(at)}`,
        keeps: [],
      }),
    ),
    { kind: 'return', value: 0, releasing: [] },
  ];
  const entry = codeEntry(
    Array.from({ length: registers }, () => ({ type: int, borrowed: false })),
    instructions,
  );
  return emitEntry({
    naming: 'indexed',
    index: 0,
    entry,
    functions: [entry],
    types: [],
    constants: [],
    dictionaries: [],
    onFrames: true,
    typesCells: false,
  }).lines;
}

describe('parking', () => {
  it('saves the registers in one line, whatever the parks', () => {
    const lines = parkingLines(40, 30);
    expect(lines.filter((line) => line.includes('frame.registers = ['))).toHaveLength(1);
    expect(lines.filter((line) => line.includes('frame.parkedAt = '))).toHaveLength(30);
  });

  it('grows with parks plus registers, not their product', () => {
    const size = (registers: number, parks: number) =>
      parkingLines(registers, parks).join('\n').length;
    const both = size(400, 400) - size(1, 0);
    const apart = size(400, 0) - size(1, 0) + (size(1, 400) - size(1, 0));
    expect(both).toBeLessThan(apart * 1.5);
  });
});
