/**
 * What a backward walk over code written by hand finds live (liveness.ts): a read reaches back past
 * the instructions before it, around a loop too, until a write.
 */

import { describe, expect, it } from 'vitest';
import type { Instruction } from '../instructions/instruction.ts';
import { handWrittenEntry } from '../validation/ownership.test-kit.ts';
import { liveBefore } from './liveness.ts';

/** What each instruction finds live, by position, as sorted lists, reads and writes given by position. */
function liveIn(
  instructions: readonly Instruction[],
  reads: Readonly<Record<number, readonly number[]>>,
  writes: Readonly<Record<number, readonly number[]>>,
): readonly (readonly number[])[] {
  const live = liveBefore(handWrittenEntry(instructions), {
    reads: (at) => reads[at] ?? [],
    writes: (at) => writes[at] ?? [],
  });
  return live.map((found) => [...found].toSorted((first, second) => first - second));
}

describe('what a backward walk finds live', () => {
  it('reaches a read back to the write before it', () => {
    const jump = (target: number): Instruction => ({ kind: 'jump', target });
    expect(liveIn([jump(1), jump(2), jump(3), jump(4)], { 3: [1] }, { 1: [1] })).toEqual([
      [],
      [],
      [1],
      [1],
    ]);
  });

  it('carries a read at a loop head round its back edge', () => {
    const loop: Instruction[] = [
      { kind: 'branch', condition: 0, whenTrue: 1, whenFalse: 3 },
      { kind: 'jump', target: 2 },
      { kind: 'jump', target: 0 },
      { kind: 'return', value: 3, releasing: [] },
    ];
    expect(liveIn(loop, { 0: [2] }, {})).toEqual([[2], [2], [2], []]);
  });
});
