/**
 * The assignment verifier (assignment.ts) over code written by hand: a read needs a path that wrote
 * its register, plain registers included, which ownership no longer follows; the corpus sweep holds
 * every lowered program to it through validation.
 */

import { describe, expect, it } from 'vitest';
import type { Instruction } from '../instructions/instruction.ts';
import { assignmentIssues } from './assignment.ts';
import { handWrittenEntry } from './ownership.test-kit.ts';

/** Writes plain register 3 at 0 and reads it in a tuple at 1: valid code to break. */
const valid: readonly Instruction[] = [
  { kind: 'constant', dst: 3, constant: 0 },
  { kind: 'tuple', dst: 2, elements: [3] },
  { kind: 'return', value: 2, releasing: [] },
];

describe('the assignment verifier', () => {
  it('passes a plain register read after its write, and refuses it once the write is gone', () => {
    expect(assignmentIssues(handWrittenEntry(valid))).toEqual([]);
    const mutant = valid.with(0, { kind: 'jump', target: 1 });
    expect(assignmentIssues(handWrittenEntry(mutant))).toEqual([
      'at 1 (tuple): reads register 3, written on no path.',
    ]);
  });

  it('passes a read one path wrote, where a test tells the paths apart', () => {
    const code = handWrittenEntry([
      { kind: 'branch', condition: 0, whenTrue: 1, whenFalse: 2 },
      { kind: 'constant', dst: 3, constant: 0 },
      { kind: 'branch', condition: 0, whenTrue: 3, whenFalse: 4 },
      { kind: 'tuple', dst: 2, elements: [3] },
      { kind: 'constant', dst: 2, constant: 1 },
      { kind: 'return', value: 2, releasing: [] },
    ]);
    expect(assignmentIssues(code)).toEqual([]);
  });

  it('writes a conditional write only on its jump', () => {
    const code = handWrittenEntry([
      { kind: 'contextConstant', dst: 3, name: 'seen', target: 3 },
      { kind: 'tuple', dst: 2, elements: [3] },
      { kind: 'return', value: 2, releasing: [] },
      { kind: 'tuple', dst: 2, elements: [3] },
      { kind: 'return', value: 2, releasing: [] },
    ]);
    expect(assignmentIssues(code)).toEqual(['at 1 (tuple): reads register 3, written on no path.']);
  });

  it('reads parameters as given, and lets go of a register never written', () => {
    const code = handWrittenEntry([
      { kind: 'branch', condition: 0, whenTrue: 1, whenFalse: 1 },
      { kind: 'letGo', registers: [1] },
      { kind: 'constant', dst: 2, constant: 0 },
      { kind: 'return', value: 2, releasing: [1] },
    ]);
    expect(assignmentIssues(code)).toEqual([]);
  });
});
